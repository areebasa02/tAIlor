"""Commercial-Safe Unified Virtual Try-On Engine for tAIlor (FireRed-Image-Edit-1.1, Apache 2.0).

Architecture (Windows 11 + RTX 5090 Laptop 24 GB VRAM, co-resident with 4-bit Qwen2.5-3B + Qwen2.5-VL-3B):
  - Path A (Preset-Pose Studio Try-On):
      * Pre-rendered canonical studio pose templates in `public/studio_poses/*.png` (0ms Stage 1, zero anatomy bugs).
  - Path B (Direct User Photo Try-On):
      * Uses the user's uploaded full-body photo directly (EXIF-normalized, aligned to strict 32px multiples).
  - Multi-Garment & Open-Front Outerwear Conditioning:
      * `ZhengPeng7/BiRefNet_lite` (MIT, fp16, CPU-parked between calls) cuts out each garment onto neutral `#F2F2F2`.
      * Deterministic 2D OOTD Reference Collage (`896x896`) + Layer-Aware Roll-Call Prompting handles
        Top + Bottom (or Full Body Dress/Jumpsuit) + Open-Front Outerwear + Shoes in a single diffusion pass.
  - Editing DiT:
      * `FireRedTeam/FireRed-Image-Edit-1.1` (Apache 2.0, 4-bit NF4 via BitsAndBytesConfig + stage-level CPU offload)
      * `FireRedTeam/FireRed-Image-Edit-1.1-ComfyUI` (`FireRed-Image-Edit-1.1-Lightning-8steps-v1.2.safetensors`, Apache 2.0)
      * Peak VRAM ~12.5 GB, ~42s warm (6 steps) on RTX 5090 Laptop.
"""

from __future__ import annotations

import base64
from collections import OrderedDict
import gc
import hashlib
import io
import json
import math
import os
import random
import threading
import time
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

import cv2
import numpy as np
import torch
import torch.nn as nn
from PIL import Image, ImageOps

from fastfit_vton import AI_DISCLOSURE_BADGE

if torch.cuda.is_available():
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True

ROOT_DIR = Path(__file__).resolve().parent
STUDIO_POSES_DIR = ROOT_DIR / "public" / "studio_poses"
MANNEQUINS_DIR = ROOT_DIR / "public" / "mannequins"
TRYON_CACHE_DIR = ROOT_DIR / "data" / "tryon_cache"
CUTOUT_CACHE_DIR = TRYON_CACHE_DIR / "cutouts"
RESULT_CACHE_DIR = TRYON_CACHE_DIR / "results"

TRYON_EDIT_MODEL = os.environ.get("TRYON_EDIT_MODEL", "FireRedTeam/FireRed-Image-Edit-1.1")
TRYON_LIGHTNING_REPO = os.environ.get("TRYON_LIGHTNING_REPO", "FireRedTeam/FireRed-Image-Edit-1.1-ComfyUI")
TRYON_LIGHTNING_WEIGHT = os.environ.get(
    "TRYON_LIGHTNING_WEIGHT",
    "FireRed-Image-Edit-1.1-Lightning-8steps-v1.2.safetensors",
)
TRYON_BIREFNET_MODEL = os.environ.get("TRYON_BIREFNET_MODEL", "ZhengPeng7/BiRefNet_lite")
TRYON_STEPS = max(4, min(12, int(os.environ.get("TRYON_STEPS", "8"))))
TRYON_FAST_STEPS = max(3, min(6, int(os.environ.get("TRYON_FAST_STEPS", "4"))))
TRYON_TARGET_PIXELS = int(os.environ.get("TRYON_TARGET_PIXELS", str(768 * 1024)))
TRYON_FAST_TARGET_PIXELS = int(os.environ.get("TRYON_FAST_TARGET_PIXELS", str(512 * 672)))
TRYON_COLLAGE_SIZE = int(os.environ.get("TRYON_COLLAGE_SIZE", "768"))
TRYON_FAST_COLLAGE_SIZE = int(os.environ.get("TRYON_FAST_COLLAGE_SIZE", "512"))
TRYON_RESULT_CACHE_ENABLED = os.environ.get("TRYON_RESULT_CACHE", "true").lower() in {"1", "true", "yes"}
TRYON_CUTOUT_CACHE_ENABLED = os.environ.get("TRYON_CUTOUT_CACHE", "true").lower() in {"1", "true", "yes"}

_firered_pipe: Any = None
_birefnet_model: Any = None
_load_lock = threading.Lock()
_cache_lock = threading.Lock()
_cutout_mem_cache: OrderedDict[str, Image.Image] = OrderedDict()
_result_mem_cache: OrderedDict[str, dict[str, Any]] = OrderedDict()
_MAX_CUTOUT_MEM_CACHE = 96
_MAX_RESULT_MEM_CACHE = 32
_CACHE_SCHEMA_VERSION = "v3-6item-weighted"

# Map UI body-shape labels / preset IDs (including build-prefixed IDs) to static mannequin body slugs
_MANNEQUIN_BODY_ALIASES: dict[str, str] = {
    # Feminine builds
    "feminine_petite": "feminine_petite",
    "feminine_standard": "feminine_standard",
    "feminine_curvy": "feminine_curvy",
    "feminine_tall": "feminine_tall",
    # Masculine builds
    "masculine_compact": "masculine_compact",
    "masculine_petite": "masculine_compact",
    "masculine_standard": "masculine_standard",
    "masculine_athletic": "masculine_athletic",
    "masculine_broad": "masculine_broad",
    "masculine_plus": "masculine_broad",
    "masculine_tall": "masculine_athletic",
    # Neutral / Androgynous builds
    "neutral_compact": "neutral_compact",
    "neutral_petite": "neutral_compact",
    "neutral_standard": "neutral_standard",
    "neutral_balanced": "neutral_standard",
    "neutral_full": "neutral_full",
    "neutral_plus": "neutral_full",
    "neutral_curvy": "neutral_full",
    "neutral_tall": "neutral_tall",
    # Legacy unprefixed aliases (default to feminine or natural build match)
    "petite": "feminine_petite",
    "compact": "neutral_compact",
    "standard": "feminine_standard",
    "average": "feminine_standard",
    "regular": "feminine_standard",
    "balanced": "neutral_standard",
    "curvy": "feminine_curvy",
    "full": "neutral_full",
    "plus": "feminine_curvy",
    "tall": "feminine_tall",
    "tall / broad": "masculine_broad",
    "tall/broad": "masculine_broad",
    "broad": "masculine_broad",
    "athletic": "masculine_athletic",
}

# Map UI pose labels / preset IDs to static mannequin pose slugs
_MANNEQUIN_POSE_ALIASES: dict[str, str] = {
    "standing": "standing",
    "classic": "standing",
    "classic studio": "standing",
    "classic neutral": "standing",
    "neutral": "standing",
    "hands_on_hips": "hands_on_hips",
    "hands on hips": "hands_on_hips",
    "on hips": "hands_on_hips",
    "relaxed": "relaxed",
    "contrapposto": "relaxed",
    "editorial": "relaxed",
    "streetwear": "relaxed",
    "casual": "relaxed",
    "sitting": "sitting",
    "seated": "sitting",
    "chair": "sitting",
    "wheelchair": "sitting",
}

# Legacy fallback aliases for public/studio_poses/*.png if mannequins folder is missing
_POSE_TEMPLATE_ALIASES: dict[str, str] = {
    "classic": "classic",
    "classic neutral": "classic",
    "neutral": "classic",
    "standing": "classic",
    "contrapposto": "contrapposto",
    "editorial": "contrapposto",
    "editorial contrapposto": "contrapposto",
    "relaxed": "contrapposto",
    "hands_on_hips": "hands_on_hips",
    "hands on hips": "hands_on_hips",
    "on hips": "hands_on_hips",
    "runway": "runway",
    "runway walk": "runway",
    "streetwear": "streetwear",
    "casual": "streetwear",
    "streetwear casual": "streetwear",
    "power": "power",
    "power stance": "power",
    "wave": "wave",
    "friendly wave": "wave",
}

_BACKDROP_DESCRIPTIONS: dict[str, str] = {
    "cyclorama": "clean evenly lit light gray studio cyclorama background",
    "warm_editorial": "warm neutral stone studio backdrop with soft editorial lighting",
    "golden_hour": "soft warm golden-hour studio lighting against a light neutral backdrop",
    "cool_daylight": "crisp cool daylight studio backdrop",
    "midnight": "sleek dark charcoal-navy studio backdrop with soft rim lighting",
}


def is_tryon_loaded() -> bool:
    return _firered_pipe is not None


def get_tryon_model_summary() -> str:
    short = TRYON_EDIT_MODEL.split("/")[-1]
    return f"{short} (Fused Lightning NF4 GPU-Pinned) + Cached BiRefNet_lite"


def render_openpose_from_keypoints(
    keypoints: Mapping[str, Sequence[float]] | None = None,
    *,
    width: int = 768,
    height: int = 1024,
    include_face_features: bool = False,
    is_back_view: bool = False,
    hand_foot_preset: str = "neutral",
) -> Image.Image:
    """Lightweight compatibility stub (FireRed-1.1 does not require OpenPose ControlNet)."""
    return Image.new("RGB", (width, height), (0, 0, 0))


def _align_size_32(w: int, h: int, target_pixels: int = TRYON_TARGET_PIXELS) -> tuple[int, int]:
    """Scale preserving aspect ratio to ~target_pixels with strict 32px multiples (prevents pixel shift)."""
    scale = math.sqrt(target_pixels / max(1, w * h))
    new_w = max(512, int(round((w * scale) / 32.0)) * 32)
    new_h = max(512, int(round((h * scale) / 32.0)) * 32)
    return new_w, new_h


def _encode_preview_jpg(img: Image.Image, max_side: int = 384) -> str:
    thumb = img.convert("RGB").copy()
    thumb.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    thumb.save(buf, format="JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _resolve_mannequin_template(
    body_preset: str | None,
    pose_label: str | None,
) -> tuple[Image.Image, str, bool]:
    raw_body = (body_preset or "feminine_standard").strip().lower().replace("-", "_").replace(" ", "_")
    body_slug = _MANNEQUIN_BODY_ALIASES.get(raw_body)
    if body_slug is None:
        for key in sorted(_MANNEQUIN_BODY_ALIASES.keys(), key=len, reverse=True):
            if key in raw_body:
                body_slug = _MANNEQUIN_BODY_ALIASES[key]
                break
    body_slug = body_slug or "feminine_standard"

    raw_pose = (pose_label or "standing").strip().lower()
    pose_slug = _MANNEQUIN_POSE_ALIASES.get(raw_pose)
    if pose_slug is None:
        for key, mapped in _MANNEQUIN_POSE_ALIASES.items():
            if key in raw_pose:
                pose_slug = mapped
                break
    pose_slug = pose_slug or "standing"

    legacy_shape = body_slug.split("_", 1)[1] if "_" in body_slug else body_slug

    for candidate in (
        MANNEQUINS_DIR / f"{body_slug}_{pose_slug}.png",
        MANNEQUINS_DIR / f"{legacy_shape}_{pose_slug}.png",
        MANNEQUINS_DIR / f"feminine_standard_{pose_slug}.png",
        MANNEQUINS_DIR / f"standard_{pose_slug}.png",
        MANNEQUINS_DIR / "standard_standing.png",
    ):
        if candidate.exists():
            return Image.open(candidate).convert("RGB"), f"{body_slug}_{pose_slug}", True

    img, fallback_slug = _resolve_studio_pose_template(pose_label)
    return img, fallback_slug, False


def _resolve_studio_pose_template(pose_label: str | None) -> tuple[Image.Image, str]:
    raw = (pose_label or "classic").strip().lower()
    slug = _POSE_TEMPLATE_ALIASES.get(raw)
    if slug is None:
        for key, mapped in _POSE_TEMPLATE_ALIASES.items():
            if key in raw:
                slug = mapped
                break
    slug = slug or "classic"
    candidate = STUDIO_POSES_DIR / f"{slug}.png"
    if not candidate.exists():
        candidate = STUDIO_POSES_DIR / "classic.png"
    if not candidate.exists():
        raise RuntimeError(
            f"Pre-rendered studio pose template missing at {candidate}. "
            "Run the studio pose generator or upload a user photo."
        )
    return Image.open(candidate).convert("RGB"), slug


def _load_birefnet(hf_token: str | None = None) -> Any:
    global _birefnet_model
    if _birefnet_model is not None:
        return _birefnet_model
    from transformers import AutoModelForImageSegmentation

    kwargs: dict[str, Any] = {"trust_remote_code": True}
    if hf_token:
        kwargs["token"] = hf_token
    print(f"[TryOn-v2] Loading {TRYON_BIREFNET_MODEL} (MIT, fp16)...", flush=True)
    _birefnet_model = (
        AutoModelForImageSegmentation.from_pretrained(TRYON_BIREFNET_MODEL, **kwargs)
        .eval()
        .to(torch.float16)
    )
    return _birefnet_model


def _quantize_module_nf4(module: nn.Module, skip_prefix: str = "") -> None:
    """In-place 4-bit NF4 quantization (with double-quant) after fusing Lightning LoRA in BF16."""
    import bitsandbytes as bnb

    for name, child in list(module.named_children()):
        full = f"{skip_prefix}.{name}" if skip_prefix else name
        if "transformer_blocks.0.img_mod" in full:
            continue
        if isinstance(child, nn.Linear):
            new_linear = bnb.nn.Linear4bit(
                child.in_features,
                child.out_features,
                bias=child.bias is not None,
                compute_dtype=torch.bfloat16,
                compress_statistics=True,
                quant_type="nf4",
            )
            new_linear.weight = bnb.nn.Params4bit(
                child.weight.data.to(torch.bfloat16),
                requires_grad=False,
                compress_statistics=True,
                quant_type="nf4",
            )
            if child.bias is not None:
                new_linear.bias = nn.Parameter(
                    child.bias.data.to(torch.bfloat16), requires_grad=False
                )
            setattr(module, name, new_linear)
        else:
            _quantize_module_nf4(child, full)


def _load_firered_pipeline(hf_token: str | None = None) -> Any:
    global _firered_pipe
    if _firered_pipe is not None:
        return _firered_pipe

    from diffusers import (
        FlowMatchEulerDiscreteScheduler,
        QwenImageEditPlusPipeline,
    )
    from diffusers.quantizers import PipelineQuantizationConfig
    from transformers import BitsAndBytesConfig as TFBitsAndBytesConfig

    t0 = time.perf_counter()
    print(f"[TryOn-v2] Loading {TRYON_EDIT_MODEL} (Fused Lightning + GPU-Pinned NF4)...", flush=True)
    te_quant = TFBitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_compute_dtype=torch.bfloat16,
        bnb_4bit_use_double_quant=True,
    )
    hf_kwargs: dict[str, Any] = {"token": hf_token} if hf_token else {}
    pipe = QwenImageEditPlusPipeline.from_pretrained(
        TRYON_EDIT_MODEL,
        quantization_config=PipelineQuantizationConfig(quant_mapping={"text_encoder": te_quant}),
        dtype=torch.bfloat16,
        **hf_kwargs,
    )
    pipe.scheduler = FlowMatchEulerDiscreteScheduler.from_config(
        pipe.scheduler.config,
        time_shift_type="exponential",
        base_shift=math.log(3),
        use_dynamic_shifting=True,
    )
    if TRYON_LIGHTNING_REPO and TRYON_LIGHTNING_WEIGHT:
        print(f"[TryOn-v2] Loading & fusing Lightning LoRA ({TRYON_LIGHTNING_WEIGHT})...", flush=True)
        pipe.load_lora_weights(
            TRYON_LIGHTNING_REPO,
            weight_name=TRYON_LIGHTNING_WEIGHT,
            adapter_name="lightning",
            **hf_kwargs,
        )
        pipe.set_adapters(["lightning"], adapter_weights=[1.0])
        pipe.fuse_lora(lora_scale=1.0)
        pipe.unload_lora_weights()

    print("[TryOn-v2] Quantizing fused transformer to 4-bit NF4 & pinning in VRAM...", flush=True)
    _quantize_module_nf4(pipe.transformer)
    if hasattr(pipe.vae, "enable_tiling"):
        pipe.vae.enable_tiling()
    if hasattr(pipe.vae, "enable_slicing"):
        pipe.vae.enable_slicing()
    if torch.cuda.is_available():
        pipe.transformer.to("cuda")
        pipe.vae.to("cuda")
        gc.collect()
        torch.cuda.empty_cache()
        alloc_gb = torch.cuda.memory_allocated() / (1024**3)
        print(f"[TryOn-v2] Pinned in VRAM ({alloc_gb:.2f} GB allocated, VAE tiling enabled).", flush=True)

    _firered_pipe = pipe
    print(f"[TryOn-v2] Ready in {time.perf_counter() - t0:.1f}s ({get_tryon_model_summary()})", flush=True)
    return _firered_pipe


def warmup_tryon_pipelines(
    hf_token: str | None = None,
    coresident_gpu: bool = True,
) -> None:
    """Pre-warm BiRefNet_lite and FireRed-Image-Edit-1.1 (NF4 + stage CPU offload)."""
    del coresident_gpu
    with _load_lock:
        _load_birefnet(hf_token=hf_token)
        _load_firered_pipeline(hf_token=hf_token)


def _hash_pil_image(img: Image.Image) -> str:
    """Fast deterministic content hash for a PIL image (downsampled + dimensions)."""
    thumb = img.convert("RGBA").resize((128, 128), Image.Resampling.BILINEAR)
    h = hashlib.sha256()
    h.update(f"{img.width}x{img.height}:{img.mode}".encode("ascii"))
    h.update(thumb.tobytes())
    return h.hexdigest()


@torch.inference_mode()
def _cutout_garment_birefnet(
    img: Image.Image,
    hf_token: str | None = None,
    bg_rgb: tuple[int, int, int] = (242, 242, 242),
) -> Image.Image:
    cache_key: str | None = None
    if TRYON_CUTOUT_CACHE_ENABLED:
        cache_key = f"{_hash_pil_image(img)}_{bg_rgb[0]}_{bg_rgb[1]}_{bg_rgb[2]}"
        with _cache_lock:
            cached = _cutout_mem_cache.get(cache_key)
            if cached is not None:
                _cutout_mem_cache.move_to_end(cache_key)
                return cached.copy()
        disk_path = CUTOUT_CACHE_DIR / f"{cache_key}.png"
        if disk_path.exists():
            try:
                loaded = Image.open(disk_path).convert("RGB")
                with _cache_lock:
                    _cutout_mem_cache[cache_key] = loaded.copy()
                    if len(_cutout_mem_cache) > _MAX_CUTOUT_MEM_CACHE:
                        _cutout_mem_cache.popitem(last=False)
                return loaded
            except Exception:  # noqa: BLE001
                pass

    device = "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cuda":
        torch.cuda.empty_cache()
    model = _load_birefnet(hf_token=hf_token)
    model.to(device)
    try:
        size = 768
        arr = np.array(img.convert("RGB").resize((size, size), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
        mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
        std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
        tensor = torch.from_numpy(((arr - mean) / std).transpose(2, 0, 1)).unsqueeze(0)
        tensor = tensor.to(device, dtype=torch.float16 if device == "cuda" else torch.float32)
        preds = model(tensor)[-1].sigmoid().float().cpu().squeeze().numpy()
    finally:
        if device == "cuda":
            model.to("cpu")
            torch.cuda.empty_cache()

    alpha = cv2.resize(preds, img.size, interpolation=cv2.INTER_LINEAR)
    fg = np.array(img.convert("RGB"), dtype=np.float32)
    bg = np.full_like(fg, bg_rgb, dtype=np.float32)
    comp = (fg * alpha[..., None] + bg * (1.0 - alpha[..., None])).clip(0, 255).astype(np.uint8)
    ys, xs = np.where(alpha > 0.15)
    if len(xs) > 10 and len(ys) > 10:
        pad = 16
        x0, x1 = max(0, int(xs.min()) - pad), min(comp.shape[1], int(xs.max()) + pad)
        y0, y1 = max(0, int(ys.min()) - pad), min(comp.shape[0], int(ys.max()) + pad)
        comp = comp[y0:y1, x0:x1]
    result = Image.fromarray(comp)

    if cache_key is not None:
        with _cache_lock:
            _cutout_mem_cache[cache_key] = result.copy()
            if len(_cutout_mem_cache) > _MAX_CUTOUT_MEM_CACHE:
                _cutout_mem_cache.popitem(last=False)
        try:
            CUTOUT_CACHE_DIR.mkdir(parents=True, exist_ok=True)
            result.save(CUTOUT_CACHE_DIR / f"{cache_key}.png", format="PNG")
        except Exception:  # noqa: BLE001
            pass

    return result


def _normalize_slot(raw_type: str, desc: str) -> str:
    t = (raw_type or "").strip().lower()
    d = (desc or "").strip().lower()
    # Respect explicit user/wardrobe category first so zip-front shirts or blouses
    # never get hijacked into outerwear by keyword heuristics.
    if t in {"top", "tops", "shirt", "blouse", "tee", "sweater"}:
        return "top"
    if t in {"outerwear", "outer", "jacket", "coat", "blazer"}:
        return "outerwear"
    if t in {"bottom", "bottoms", "pants", "trousers", "jeans", "skirt", "shorts"}:
        return "bottom"
    if t in {"full body", "full_body", "full-body", "dress", "dresses", "jumpsuit", "overall"}:
        return "full_body"
    if t in {"shoe", "shoes", "footwear", "boots", "sneakers"}:
        return "shoes"
    if t in {"accessory", "accessories", "bag", "jewelry"}:
        return "accessory"

    if any(k in t for k in ("full", "dress", "overall", "jumpsuit")) or any(
        k in d for k in ("dress", "gown", "jumpsuit", "romper", "boilersuit", "coverall", "overall")
    ):
        return "full_body"
    if any(k in t for k in ("outer", "jacket", "coat", "blazer")) or any(
        k in d for k in ("trench", "coat", "jacket", "blazer", "hoodie", "cardigan", "parka")
    ):
        return "outerwear"
    if any(k in t for k in ("bottom", "pant", "trouser", "jean", "skirt", "short")) or any(
        k in d for k in ("trouser", "pant", "jean", "chino", "skirt", "denim", "short")
    ):
        return "bottom"
    if any(k in t for k in ("shoe", "boot", "sneaker", "loafer", "heel", "flat")) or any(
        k in d for k in ("shoe", "boot", "sneaker", "loafer", "oxford", "mary jane", "heel", "sandal")
    ):
        return "shoes"
    if any(k in t for k in ("accessor", "bag", "tote", "belt", "watch", "earring", "necklace", "bracelet", "choker", "backpack", "briefcase", "scarf")) or any(
        k in d for k in (
            "choker", "necklace", "pendant", "earring", "bracelet", "cuff", "ring", "signet",
            "sunglass", "glasses", "beanie", "scarf", "backpack", "briefcase", "tote", "crossbody",
            "purse", "clutch", "belt", "watch", "pocket square", "pin", "brooch", "hat", "beret",
        )
    ):
        return "accessory"
    return "top"


def _prepare_collage_cutout(
    g_img: Image.Image,
    hf_token: str | None = None,
    bg_rgb: tuple[int, int, int] = (242, 242, 242),
) -> Image.Image:
    """Use an existing transparent cutout directly (preserving user edits); run BiRefNet only for opaque photos."""
    if g_img.mode == "RGBA":
        arr = np.asarray(g_img, dtype=np.uint8)
        alpha = arr[:, :, 3]
        transparent_ratio = float(np.mean(alpha < 24))
        if transparent_ratio >= 0.12 and np.any(alpha > 24):
            a_f = (alpha.astype(np.float32) / 255.0)[:, :, None]
            bg = np.array(bg_rgb, dtype=np.float32)[None, None, :]
            comp = np.clip(arr[:, :, :3].astype(np.float32) * a_f + bg * (1.0 - a_f), 0, 255).astype(np.uint8)
            ys, xs = np.where(alpha > 24)
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            pad = max(8, int(max(y1 - y0, x1 - x0) * 0.04))
            y0, y1 = max(0, y0 - pad), min(arr.shape[0], y1 + pad)
            x0, x1 = max(0, x0 - pad), min(arr.shape[1], x1 + pad)
            return Image.fromarray(comp[y0:y1, x0:x1], mode="RGB")
    return _cutout_garment_birefnet(g_img.convert("RGB"), hf_token=hf_token, bg_rgb=bg_rgb)


def _build_ootd_collage(
    garment_imgs: Sequence[Image.Image],
    hf_token: str | None = None,
    canvas_size: int = TRYON_COLLAGE_SIZE,
) -> Image.Image:
    """Arrange 1–6 garment cutouts into a clean weighted 2-row OOTD reference board."""
    bg_color = (242, 242, 242)
    canvas = Image.new("RGB", (canvas_size, canvas_size), bg_color)
    items = list(garment_imgs[:6])
    n = len(items)
    if n == 0:
        return canvas

    # Weighted cell boxes (x0, y0, cell_w, cell_h) giving primary garments larger area
    boxes: list[tuple[int, int, int, int]] = []
    if n == 1:
        boxes = [(0, 0, canvas_size, canvas_size)]
    elif n == 2:
        cw = canvas_size // 2
        boxes = [(0, 0, cw, canvas_size), (cw, 0, canvas_size - cw, canvas_size)]
    elif n == 3:
        top_h = int(canvas_size * 0.54)
        bot_h = canvas_size - top_h
        cw = canvas_size // 2
        boxes = [
            (0, 0, cw, top_h),
            (cw, 0, canvas_size - cw, top_h),
            (canvas_size // 4, top_h, canvas_size // 2, bot_h),
        ]
    elif n == 4:
        cw = canvas_size // 2
        ch = canvas_size // 2
        boxes = [
            (0, 0, cw, ch),
            (cw, 0, canvas_size - cw, ch),
            (0, ch, cw, canvas_size - ch),
            (cw, ch, canvas_size - cw, canvas_size - ch),
        ]
    elif n == 5:
        # 2 large cells on top (primary garments) + 3 crisp cells on bottom (bottom/shoes/accessories)
        top_h = int(canvas_size * 0.56)
        bot_h = canvas_size - top_h
        cw_top = canvas_size // 2
        cw_bot = canvas_size // 3
        boxes = [
            (0, 0, cw_top, top_h),
            (cw_top, 0, canvas_size - cw_top, top_h),
            (0, top_h, cw_bot, bot_h),
            (cw_bot, top_h, cw_bot, bot_h),
            (cw_bot * 2, top_h, canvas_size - cw_bot * 2, bot_h),
        ]
    else:
        # 6 items: 3 on top (54%) + 3 on bottom (46%)
        top_h = int(canvas_size * 0.54)
        bot_h = canvas_size - top_h
        cw = canvas_size // 3
        boxes = [
            (0, 0, cw, top_h),
            (cw, 0, cw, top_h),
            (cw * 2, 0, canvas_size - cw * 2, top_h),
            (0, top_h, cw, bot_h),
            (cw, top_h, cw, bot_h),
            (cw * 2, top_h, canvas_size - cw * 2, bot_h),
        ]

    margin = 16 if n >= 5 else 20
    for idx, g_img in enumerate(items):
        cut = _prepare_collage_cutout(g_img, hf_token=hf_token, bg_rgb=bg_color)
        x0, y0, cell_w, cell_h = boxes[idx]
        max_w = max(32, cell_w - 2 * margin)
        max_h = max(32, cell_h - 2 * margin)
        cut.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
        ox = x0 + (cell_w - cut.width) // 2
        oy = y0 + (cell_h - cut.height) // 2
        canvas.paste(cut, (ox, oy))
    return canvas


def _accessory_placement_clause(idx: int, desc: str) -> str:
    d = desc.lower()
    if "choker" in d:
        return f"({idx}) the {desc} worn snugly and visibly around the neck"
    if any(k in d for k in ("necklace", "pendant", "chain")):
        return f"({idx}) the {desc} worn visibly around the neck"
    if any(k in d for k in ("earring", "hoop", "stud")):
        return f"({idx}) the {desc} worn cleanly on the ears"
    if any(k in d for k in ("watch", "bracelet", "cuff", "bangle")):
        return f"({idx}) the {desc} worn visibly on the wrist"
    if any(k in d for k in ("ring", "signet")):
        return f"({idx}) the {desc} worn on the finger"
    if any(k in d for k in ("backpack",)):
        return f"({idx}) the {desc} worn over the shoulder or carried naturally"
    if any(k in d for k in ("crossbody", "tote", "bag", "briefcase", "purse", "clutch")):
        return f"({idx}) the {desc} carried naturally at the side or over the shoulder"
    if any(k in d for k in ("sunglass", "glasses")):
        return f"({idx}) the {desc} worn on the face"
    if any(k in d for k in ("beanie", "hat", "cap", "beret")):
        return f"({idx}) the {desc} worn on the head"
    if any(k in d for k in ("scarf", "wrap")):
        return f"({idx}) the {desc} draped naturally around the neck"
    if "belt" in d:
        return f"({idx}) the {desc} fastened neatly around the waist"
    if any(k in d for k in ("pocket square", "pin", "brooch")):
        return f"({idx}) the {desc} placed neatly on the chest lapel"
    return f"({idx}) the {desc} worn cleanly as a styling accessory"


def _build_roll_call_prompt(
    ordered_items: list[dict[str, Any]],
    *,
    is_user_photo: bool,
    is_mannequin: bool = False,
    mannequin_slug: str = "",
    is_sitting: bool = False,
    fit_style: str | None,
    backdrop_preset: str | None,
) -> str:
    has_outerwear = any(it["slot"] == "outerwear" for it in ordered_items)
    has_inner = any(it["slot"] in {"top", "full_body"} for it in ordered_items)

    if is_user_photo:
        anchor = (
            "Preserve the exact person, face, glasses if worn, hairstyle, skin tone, exact natural body shape and proportions, "
            "standing or seated pose, exact original hands with natural unchanged finger lengths and wrists, any held phone or object, "
            "any chair or wheelchair if present, and original background from Picture 1. "
            "Completely remove all of their original clothing and shoes, and dress them in the complete outfit shown in Picture 2: "
        )
    elif is_mannequin:
        build_desc = (
            "masculine build, broad shoulders, body shape, and stature"
            if "masculine" in mannequin_slug
            else "gender-neutral androgynous build, body shape, and stature"
            if "neutral" in mannequin_slug
            else "feminine build, body shape, and stature"
        )
        if is_sitting:
            anchor = (
                f"Preserve the exact featureless matte studio mannequin, {build_desc}, seated pose on the studio stool, "
                "hands, feet, and clean light gray studio background from Picture 1. "
                "Completely replace the mannequin's plain base tank top and leggings with the complete outfit shown in Picture 2: "
            )
        else:
            anchor = (
                f"Preserve the exact featureless matte studio mannequin, {build_desc}, pose, "
                "hands, feet, and clean light gray studio background from Picture 1. "
                "Completely replace the mannequin's plain base tank top and leggings with the complete outfit shown in Picture 2: "
            )
    else:
        bg_desc = _BACKDROP_DESCRIPTIONS.get(
            (backdrop_preset or "cyclorama").strip().lower(),
            _BACKDROP_DESCRIPTIONS["cyclorama"],
        )
        anchor = (
            f"Preserve the exact studio model, face, hairstyle, body proportions, pose, hands, and {bg_desc} from Picture 1. "
            "Completely replace the model's base tank top and leggings with the complete outfit shown in Picture 2: "
        )

    clauses: list[str] = []
    inner_idx: int | None = None
    outer_idx: int | None = None

    for idx, it in enumerate(ordered_items, 1):
        slot = it["slot"]
        desc = it["desc"]
        if slot == "full_body":
            inner_idx = idx
            clauses.append(f"({idx}) the {desc} worn as the main full-length garment")
        elif slot == "top":
            inner_idx = idx
            d_lower = desc.lower()
            if any(k in d_lower for k in ("sweater", "knit", "pullover", "henley", "mock-neck", "turtleneck")):
                drape_cue = "soft-draping knit top with natural waist-length hem"
            elif any(k in d_lower for k in ("tee", "t-shirt", "tank", "camisole", "scoop")):
                drape_cue = "lightweight single-layer tee with soft casual drape"
            else:
                drape_cue = "lightweight thin-fabric blouse/shirt with soft fluid drape, flat folded shirt collar, and regular waist-length shirt hem"
            if has_outerwear:
                clauses.append(f"({idx}) the {desc} worn neatly as the inner {drape_cue}")
            else:
                clauses.append(f"({idx}) the {desc} worn directly as a single-layer {drape_cue}")
        elif slot == "outerwear":
            outer_idx = idx
            if has_inner and inner_idx is not None:
                clauses.append(
                    f"({idx}) the {desc} worn neatly on both shoulders, open and unbuttoned layered over ({inner_idx}) "
                    f"so the front of ({inner_idx}) stays clearly visible"
                )
            else:
                clauses.append(f"({idx}) the {desc} worn neatly on both shoulders")
        elif slot == "bottom":
            clauses.append(f"({idx}) the {desc}")
        elif slot == "shoes":
            clauses.append(f"({idx}) the {desc} on both feet")
        elif slot == "accessory":
            clauses.append(_accessory_placement_clause(idx, desc))
        else:
            clauses.append(f"({idx}) the {desc}")

    layer_note = ""
    if inner_idx is not None and outer_idx is not None:
        layer_note = f" Layering order: ({inner_idx}) under ({outer_idx})."

    fit_note = ""
    fs = (fit_style or "").strip().lower()
    if fs == "fitted":
        fit_note = " Tailored, slightly fitted silhouette."
    elif fs == "relaxed":
        fit_note = " Comfortable, slightly relaxed drape."

    closing = (
        " Natural realistic fit draped cleanly on the mannequin's exact body shape, photorealistic fabric folds and shadows, clean studio fashion photography."
        if is_mannequin
        else " Natural realistic fit matching the person's exact body shape and posture, photorealistic fabric folds and shadows, anatomically accurate hands with natural unchanged finger proportions matching Picture 1, crisp face, clean natural photography."
    )

    return anchor + ", ".join(clauses) + "." + layer_note + fit_note + closing


def _compute_result_cache_key(
    *,
    person_img: Image.Image,
    active_items: list[dict[str, Any]],
    pose_used: str,
    fit_style: str | None,
    backdrop_preset: str | None,
    quality_mode: str,
    seed: int | None,
) -> str:
    payload = {
        "v": _CACHE_SCHEMA_VERSION,
        "person": _hash_pil_image(person_img),
        "pose": pose_used,
        "fit": (fit_style or "standard").strip().lower(),
        "backdrop": (backdrop_preset or "cyclorama").strip().lower(),
        "quality": quality_mode,
        "seed": int(seed) if seed is not None else "default",
        "items": [
            {
                "slot": it["slot"],
                "desc": it["desc"],
                "img": _hash_pil_image(it["image"]),
            }
            for it in active_items
        ],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _lookup_result_cache(cache_key: str) -> Image.Image | None:
    with _cache_lock:
        entry = _result_mem_cache.get(cache_key)
        if entry is not None:
            _result_mem_cache.move_to_end(cache_key)
            return entry["image"].copy()
    disk_path = RESULT_CACHE_DIR / f"{cache_key}.jpg"
    if disk_path.exists():
        try:
            loaded = Image.open(disk_path).convert("RGB")
            with _cache_lock:
                _result_mem_cache[cache_key] = {"image": loaded.copy()}
                if len(_result_mem_cache) > _MAX_RESULT_MEM_CACHE:
                    _result_mem_cache.popitem(last=False)
            return loaded
        except Exception:  # noqa: BLE001
            return None
    return None


def _store_result_cache(cache_key: str, img: Image.Image) -> None:
    with _cache_lock:
        _result_mem_cache[cache_key] = {"image": img.copy()}
        if len(_result_mem_cache) > _MAX_RESULT_MEM_CACHE:
            _result_mem_cache.popitem(last=False)
    try:
        RESULT_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        img.convert("RGB").save(RESULT_CACHE_DIR / f"{cache_key}.jpg", format="JPEG", quality=94)
    except Exception:  # noqa: BLE001
        pass


def generate_sdxl_tryon(
    *,
    openpose_img: Image.Image | None = None,
    garments: Sequence[Any],
    load_rgba_fn: Callable[[Any], tuple[np.ndarray, np.ndarray] | None],
    depth_img: Image.Image | None = None,
    keypoints: Mapping[str, Sequence[float]] | None = None,
    body_sliders: Mapping[str, float] | None = None,
    subject_mode: str | None = None,
    hand_foot_preset: str | None = None,
    camera_preset: str | None = None,
    backdrop_preset: str | None = None,
    pose_label: str | None = None,
    body_preset: str | None = None,
    fit_style: str | None = None,
    material_id: str | None = None,
    include_my_face: bool = False,
    face_img: Image.Image | None = None,
    user_photo_img: Image.Image | None = None,
    photo_mode: str | None = None,
    quality_mode: str | None = None,
    seed: int | None = None,
    bypass_pose_cache: bool = False,
    hf_token: str | None = None,
    progress_cb: Callable[..., None] | None = None,
) -> dict[str, Any]:
    """Optimized local RTX 5090 Try-On generator using Fused Lightning FireRed-Image-Edit-1.1."""
    del openpose_img, depth_img, keypoints, body_sliders, subject_mode, hand_foot_preset
    del camera_preset, material_id, include_my_face, face_img

    norm_quality = "fast" if (quality_mode or "").strip().lower() == "fast" else "quality"
    target_pixels = TRYON_FAST_TARGET_PIXELS if norm_quality == "fast" else TRYON_TARGET_PIXELS
    steps = TRYON_FAST_STEPS if norm_quality == "fast" else TRYON_STEPS

    def _emit(phase: str, label: str, percent: int, step: int = 0, total: int = 0) -> None:
        if progress_cb is not None:
            progress_cb(phase, label, percent, step, total)

    t_stage1 = time.perf_counter()
    norm_photo_mode = (photo_mode or "none").strip().lower()
    is_user_photo = user_photo_img is not None and norm_photo_mode in {"direct_photo", "repose_picture"}
    is_mannequin = False

    if is_user_photo:
        _emit("subject", "Preparing your photo…", 10)
        base_person = ImageOps.exif_transpose(user_photo_img).convert("RGB")
        pose_used = "direct_photo"
    else:
        _emit("subject", "Preparing studio mannequin…", 10)
        base_person, pose_used, is_mannequin = _resolve_mannequin_template(body_preset, pose_label)

    w, h = _align_size_32(*base_person.size, target_pixels=target_pixels)
    person_aligned = base_person.resize((w, h), Image.Resampling.LANCZOS)
    stage1_ms = int((time.perf_counter() - t_stage1) * 1000)

    # Resolve garment images in semantic layering order: top/full_body -> outerwear -> bottom -> shoes -> accessory
    slot_priority = {"full_body": 0, "top": 1, "outerwear": 2, "bottom": 3, "shoes": 4, "accessory": 5}
    resolved_items: list[dict[str, Any]] = []
    for g in garments:
        desc = str(getattr(g, "description", "") or "").strip()
        color_name = str(getattr(g, "color_name", "") or "").strip()
        material = str(getattr(g, "material", "") or "").strip()
        g_type = str(getattr(g, "type", "") or "").strip()
        slot = _normalize_slot(g_type, desc)

        rgba = load_rgba_fn(g)
        if rgba is None:
            continue
        rgb_f, alpha_f = rgba
        rgb_u8 = (np.clip(rgb_f, 0.0, 1.0) * 255.0).astype(np.uint8)
        alpha_u8 = (np.clip(alpha_f, 0.0, 1.0) * 255.0).astype(np.uint8)
        if alpha_u8.ndim == 3:
            alpha_u8 = alpha_u8[:, :, 0]
        pil_img = Image.fromarray(np.dstack([rgb_u8, alpha_u8]), mode="RGBA")

        label_parts = [p for p in (color_name, desc) if p and p.lower() not in desc.lower()] if color_name else [desc]
        full_desc = " ".join(label_parts).strip() or desc or g_type
        if material and material.lower() not in full_desc.lower() and len(material) <= 28:
            full_desc = f"{full_desc} ({material})"

        resolved_items.append({"slot": slot, "desc": full_desc, "image": pil_img, "prio": slot_priority.get(slot, 5)})

    if not resolved_items:
        raise RuntimeError("No valid garment images could be resolved for try-on.")

    resolved_items.sort(key=lambda x: x["prio"])
    # Support up to 6 items in the weighted 2-row OOTD collage (clothing + shoes + up to 2 accessories)
    active_items = resolved_items[:6]

    # Check repeat-outfit result cache (skipped if user explicitly asked for a fresh variation)
    result_cache_key: str | None = None
    if TRYON_RESULT_CACHE_ENABLED:
        result_cache_key = _compute_result_cache_key(
            person_img=person_aligned,
            active_items=active_items,
            pose_used=pose_used,
            fit_style=fit_style,
            backdrop_preset=backdrop_preset,
            quality_mode=norm_quality,
            seed=seed,
        )
        if not bypass_pose_cache:
            cached_img = _lookup_result_cache(result_cache_key)
            if cached_img is not None:
                _emit("finalizing", "Loaded instant cached preview!", 98)
                return {
                    "image": cached_img,
                    "model": get_tryon_model_summary(),
                    "runs": 1,
                    "passes": 1,
                    "stage1Cached": True,
                    "cached": True,
                    "qualityMode": norm_quality,
                    "stage1Ms": stage1_ms,
                    "stage2Ms": 0,
                    "faceRefined": False,
                    "photoMode": "direct_photo" if is_user_photo else f"studio_template:{pose_used}",
                    "dwposePreview": _encode_preview_jpg(person_aligned),
                    "depthPreview": _encode_preview_jpg(person_aligned),
                    "maskPreview": _encode_preview_jpg(person_aligned),
                    "aiDisclosure": "AI-Generated Preview · FireRed-1.1 (Cached)",
                }

    _emit("collage", "Getting your clothes ready…", 20)
    with _load_lock:
        pipe = _load_firered_pipeline(hf_token=hf_token)

    # Adaptive collage size: 512px in Fast Draft; 640px for 1-2 items, 768px for 3-4, 832px for 5-6 in High Quality
    if norm_quality == "fast":
        collage_size = TRYON_FAST_COLLAGE_SIZE
    elif len(active_items) <= 2:
        collage_size = min(TRYON_COLLAGE_SIZE, 640)
    elif len(active_items) >= 5:
        collage_size = max(TRYON_COLLAGE_SIZE, 832)
    else:
        collage_size = TRYON_COLLAGE_SIZE

    collage = _build_ootd_collage([it["image"] for it in active_items], hf_token=hf_token, canvas_size=collage_size)
    prompt = _build_roll_call_prompt(
        active_items,
        is_user_photo=is_user_photo,
        is_mannequin=is_mannequin,
        mannequin_slug=pose_used,
        is_sitting=pose_used.endswith("sitting"),
        fit_style=fit_style,
        backdrop_preset=backdrop_preset,
    )

    seed_val = int(seed) if seed is not None else 42

    def _step_cb(_pipe: Any, step_index: int, _timestep: Any, callback_kwargs: dict[str, Any]) -> dict[str, Any]:
        cur = step_index + 1
        pct = 28 + int(round((cur / max(1, steps)) * 66))
        mode_tag = "Fast Draft" if norm_quality == "fast" else "High Quality"
        _emit("denoising", f"Fitting your outfit ({mode_tag} · step {cur} of {steps})…", pct, cur, steps)
        return callback_kwargs

    _emit("denoising", f"Starting outfit preview (step 0 of {steps})…", 26, 0, steps)
    t_stage2 = time.perf_counter()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cuda":
        torch.cuda.empty_cache()
    gen = torch.Generator(device=device).manual_seed(seed_val)

    try:
        try:
            with torch.inference_mode():
                out_img: Image.Image = pipe(
                    image=[person_aligned, collage],
                    prompt=prompt,
                    width=w,
                    height=h,
                    num_inference_steps=steps,
                    true_cfg_scale=1.0,
                    generator=gen,
                    callback_on_step_end=_step_cb,
                ).images[0]
        except torch.cuda.OutOfMemoryError:
            if norm_quality == "fast":
                raise
            print(
                "[TryOn-v2] High-Quality VRAM spike hit CUDA OOM; flushing cache and retrying in Fast Draft mode...",
                flush=True,
            )
            gc.collect()
            torch.cuda.empty_cache()
            norm_quality = "fast"
            steps = TRYON_FAST_STEPS
            w, h = _align_size_32(*base_person.size, target_pixels=TRYON_FAST_TARGET_PIXELS)
            person_aligned = base_person.resize((w, h), Image.Resampling.LANCZOS)
            collage_fast = collage.resize(
                (TRYON_FAST_COLLAGE_SIZE, TRYON_FAST_COLLAGE_SIZE),
                Image.Resampling.LANCZOS,
            )
            collage = collage_fast
            result_cache_key = None
            _emit("denoising", f"Low GPU memory — completing in Fast Draft (step 0 of {steps})…", 28, 0, steps)
            gen_retry = torch.Generator(device=device).manual_seed(seed_val)
            with torch.inference_mode():
                out_img = pipe(
                    image=[person_aligned, collage],
                    prompt=prompt,
                    width=w,
                    height=h,
                    num_inference_steps=steps,
                    true_cfg_scale=1.0,
                    generator=gen_retry,
                    callback_on_step_end=_step_cb,
                ).images[0]
    finally:
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    stage2_ms = int((time.perf_counter() - t_stage2) * 1000)

    if result_cache_key is not None:
        _store_result_cache(result_cache_key, out_img)

    _emit("finalizing", "Finalizing try-on preview…", 96)
    return {
        "image": out_img,
        "model": get_tryon_model_summary(),
        "runs": 1,
        "passes": 1,
        "stage1Cached": True,
        "cached": False,
        "qualityMode": norm_quality,
        "stage1Ms": stage1_ms,
        "stage2Ms": stage2_ms,
        "faceRefined": False,
        "photoMode": "direct_photo" if is_user_photo else f"studio_template:{pose_used}",
        "dwposePreview": _encode_preview_jpg(person_aligned),
        "depthPreview": _encode_preview_jpg(collage),
        "maskPreview": _encode_preview_jpg(collage),
        "aiDisclosure": (
            f"AI-Generated Preview · FireRed-1.1 ({'Fast Draft' if norm_quality == 'fast' else 'High Quality'})"
        ),
    }
