"""
Second-pass precision refinement for the 54 wardrobe PNGs that showed a human/mannequin,
hanger, cropped top edge, or white-on-white alpha hole in the first pass.

Key improvements:
1. Pure unworn top-down flat-lay / standalone pedestal prompts (zero "mannequin" keyword).
2. Contrasting solid studio backdrop (dark slate for white/ivory/silver items; light grey for dark/vivid items)
   so BiRefNet_lite segments 100% solid interiors with zero holes on white sneakers, white shirts, and leather bags.
3. Border-sampled background color edge decontamination + tight 24px RGBA crop.
"""

from __future__ import annotations

import gc
import time
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageFilter
from torchvision import transforms

ROOT = Path(__file__).resolve().parent.parent
WARDROBE_DIR = ROOT / "public" / "wardrobe"

# (kind, bg_tone, clean_unworn_description, extra_neg)
# kind in {"flat_garment", "shoe_alone", "flat_jewelry", "standalone_acc"}
# bg_tone in {"light_grey", "dark_slate"}
REFINE_ITEMS: Dict[str, Tuple[str, str, str, str]] = {
    # Sheet 1
    "black-and-ivory-contrast-trim-cardigan-top.png": (
        "flat_garment",
        "light_grey",
        "jet-black fine-knit long-sleeve button-front cardigan sweater with crisp white contrast trim edging along the neckline, center button placket, cuffs, and pockets, predominantly black knit body",
        "white sweater body, mannequin, dummy, torso stand",
    ),
    "black-and-white-wrap-midi-dress.png": (
        "flat_garment",
        "light_grey",
        "sleek high-contrast half-black half-white colorblock long-sleeve V-neck wrap midi dress with waist tie belt",
        "bathrobe, woman, person",
    ),
    "black-bit-buckle-dress-loafers.png": (
        "shoe_alone",
        "light_grey",
        "polished onyx-black calfskin leather dress loafers with silver metal horsebit buckle hardware across the vamp",
        "legs, ankles, trousers, feet",
    ),
    "black-leather-dress-oxfords.png": (
        "shoe_alone",
        "light_grey",
        "polished black full-grain calfskin cap-toe lace-up formal Oxford dress shoes with closed laces",
        "legs, ankles, trousers, feet",
    ),
    "black-oversized-knit-duster-cardigan.png": (
        "flat_garment",
        "light_grey",
        "long knee-length midnight-black chunky rib-knit open-front oversized duster cardigan sweater coat with patch pockets",
        "woman, person, legs, boots",
    ),
    "black-velvet-mini-backpack.png": (
        "standalone_acc",
        "light_grey",
        "deep jet-black quilted plush velvet mini fashion backpack with silver zipper and black straps, dark matte black velvet fabric",
        "silver bag, grey bag, metallic bag, schoolbag",
    ),

    # Sheet 2
    "brushed-gold-cuff-bracelet.png": (
        "flat_jewelry",
        "dark_slate",
        "minimalist wide brushed 18k yellow gold open C-shaped cuff bangle bracelet resting alone",
        "wrist, arm, hand, skin, fingers",
    ),
    "burgundy-merino-quarter-zip-pullover.png": (
        "flat_garment",
        "light_grey",
        "deep merlot burgundy fine merino wool long-sleeve quarter-zip mock-neck pullover sweater with silver half-zipper at collar",
        "man, face, head, person",
    ),
    "burgundy-soft-scoop-tee.png": (
        "flat_garment",
        "light_grey",
        "solid deep burgundy smooth cotton-modal short-sleeve wide scoop-neck t-shirt, plain blank fabric",
        "mannequin, arms, pants, text",
    ),
    "burgundy-velvet-smoking-loafers.png": (
        "shoe_alone",
        "light_grey",
        "deep plum burgundy plush velvet formal smoking loafers slippers with black grosgrain trim and low dress heel",
        "legs, ankles, pants, feet",
    ),
    "camel-unstructured-hopsack-blazer.png": (
        "flat_garment",
        "light_grey",
        "complete warm camel tan wool hopsack single-breasted two-button tailored blazer jacket, entire jacket from collar to bottom hem and both sleeves fully visible",
        "zoomed in closeup, cropped sleeves, shirt underneath",
    ),
    "camel-wide-trousers.png": (
        "flat_garment",
        "light_grey",
        "warm camel tan high-waisted wide-leg tailored twill dress trousers, full pants waistband to hem",
        "waist, hands, shoes, person",
    ),
    "canary-yellow-high-visibility-rain-parka.png": (
        "flat_garment",
        "dark_slate",
        "bright canary gold-yellow waterproof coated cotton hooded rain parka jacket with snap storm flap and flap pockets",
        "woman, face, legs, boots",
    ),
    "charcoal-celestial-graphic-crewneck.png": (
        "flat_garment",
        "light_grey",
        "washed dark charcoal cotton fleece long-sleeve crewneck sweatshirt featuring a clean silver crescent moon and stars celestial illustration centered on chest",
        "woman, hair, face, person, text",
    ),
    "charcoal-cushioned-block-heel-loafers.png": (
        "shoe_alone",
        "light_grey",
        "charcoal-slate matte leather closed-toe penny loafers with chunky 1.5-inch block heel",
        "legs, skin, ankles, feet",
    ),

    # Sheet 3
    "charcoal-wool-dress-trousers.png": (
        "flat_garment",
        "light_grey",
        "full-length deep charcoal grey worsted wool flat-front tailored dress trousers from waistband to ankle cuffs fully visible",
        "closeup of fly, zoomed crop, belt",
    ),
    "cobalt-blue-rib-knit-midi-dress.png": (
        "flat_garment",
        "light_grey",
        "vivid cobalt royal-blue vertical rib-knit fitted V-neck long-sleeve midi dress with waist tie belt",
        "woman, handbag, shoes, face",
    ),
    "cognac-leather-laptop-briefcase.png": (
        "standalone_acc",
        "dark_slate",
        "structured burnished cognac-brown full-grain leather executive laptop briefcase bag with solid leather body, twin leather top handles, and brass zipper",
        "empty straps, harness, backpack, black bag",
    ),
    "cream-linen-blouse.png": (
        "flat_garment",
        "dark_slate",
        "warm natural cream 100% linen collared V-neck long-sleeve button-up relaxed blouse",
        "mannequin bust, neck form, black stand",
    ),
    "cream-linen-button-down.png": (
        "flat_garment",
        "dark_slate",
        "complete unfolded warm cream linen-cotton long-sleeve button-down shirt with both long sleeves and full hem visible",
        "folded shirt package, closeup collar",
    ),
    "crimson-tactile-boucle-knit-top.png": (
        "flat_garment",
        "light_grey",
        "vivid crimson red textured nubby cotton bouclé short-sleeve crew-neck knit sweater top",
        "woman, face, head, skirt",
    ),

    # Sheet 4
    "crisp-white-oxford-shirt.png": (
        "flat_garment",
        "dark_slate",
        "complete unfolded crisp pure white Egyptian cotton long-sleeve button-down Oxford dress shirt laid flat with both sleeves extended and full shirt visible",
        "folded square shirt, retail packaging",
    ),
    "dark-indigo-pull-on-denim.png": (
        "flat_garment",
        "light_grey",
        "deep dark indigo clean-wash straight-leg pull-on stretch denim jeans, full jeans waistband to hem",
        "legs, shoes, hands, person",
    ),
    "deep-burgundy-patent-mary-jane-flats.png": (
        "shoe_alone",
        "light_grey",
        "rich berry burgundy high-gloss patent leather closed-toe Mary Jane flat shoes with thin buckled instep strap",
        "legs, ankles, skin, feet",
    ),
    "detected-cotton-tee.png": (
        "flat_garment",
        "light_grey",
        "solid heather steel-blue combed cotton short-sleeve crew-neck t-shirt",
        "wooden hanger, clothes hanger, hook",
    ),
    "emerald-satin-wrap-top.png": (
        "flat_garment",
        "light_grey",
        "deep rich emerald-teal luminous silk-satin long-sleeve crossover V-neck wrap blouse top with side ribbon tie",
        "woman, face, hair, person",
    ),
    "forest-olive-cotton-chore-blazer.png": (
        "flat_garment",
        "light_grey",
        "forest olive green washed cotton twill unstructured three-button workwear chore jacket blazer with three patch pockets",
        "stand pole, mannequin rod, hanger",
    ),
    "gold-chain-choker.png": (
        "flat_jewelry",
        "dark_slate",
        "complete closed circular 18k yellow gold curb-link chain choker necklace arranged in a full circle with clasp visible at top, entire ring inside frame with wide border",
        "cropped edge, neck, person",
    ),
    "gold-hoop-earrings-and-snoopy-pin.png": (
        "flat_jewelry",
        "dark_slate",
        "pair of polished 18k yellow gold medium hoop earrings placed next to one small cute white-and-black Snoopy beagle enamel pin, loose jewelry pieces only",
        "jewelry box, velvet case, text, words, letters, brand label",
    ),

    # Sheet 5
    "gold-hoop-earrings.png": (
        "flat_jewelry",
        "dark_slate",
        "pair of classic polished 18k yellow gold tubular medium hoop earrings side by side",
        "ear, earlobe, skin, hair, face",
    ),
    "high-contrast-black-trench-coat.png": (
        "flat_garment",
        "light_grey",
        "midnight-black smooth cotton gabardine double-breasted belted classic knee-length trench coat with storm flaps and buckled waist belt",
        "wooden stand, mannequin pole, white shirt",
    ),
    "ivory-relaxed-linen-pants.png": (
        "flat_garment",
        "dark_slate",
        "solid warm bright ivory soft-washed flax linen relaxed wide-leg drawstring trousers, full pants waistband to hem",
        "legs, sandals, feet, waist, person",
    ),
    "jet-black-slip-on-cushioned-sneakers.png": (
        "shoe_alone",
        "light_grey",
        "all-jet-black stretch knit upper laceless slip-on cushioned walking sneakers with contrasting crisp white thick cushioned sole, 100% black upper shoe",
        "white upper, white vamp, shoelaces",
    ),
    "lavender-cable-knit-sweater.png": (
        "flat_garment",
        "dark_slate",
        "soft pastel lavender braided cable-knit crew-neck long-sleeve cotton pullover sweater",
        "woman, face, jeans, person",
    ),
    "lilac-crushed-velvet-camisole-tee.png": (
        "flat_garment",
        "dark_slate",
        "pastel lilac plush shimmering crushed-velvet scoop-neck cap-sleeve baby tee camisole top",
        "wire hanger, metal hook, clothes hanger",
    ),

    # Sheet 6
    "navy-crew-tee.png": (
        "flat_garment",
        "light_grey",
        "solid deep navy-blue combed cotton classic short-sleeve crew-neck t-shirt",
        "woman, man, person, face, arms",
    ),
    "navy-micro-check-dress-shirt.png": (
        "flat_garment",
        "light_grey",
        "complete unfolded deep navy-blue subtle micro-check cotton poplin long-sleeve button-up dress shirt, rich dark navy check fabric from collar to hem",
        "white shirt, floating collar, folded shirt",
    ),
    "navy-pima-crew-tee.png": (
        "flat_garment",
        "light_grey",
        "solid deep navy smooth luxury Pima cotton short-sleeve crew-neck t-shirt",
        "man, woman, person, face, arms",
    ),
    "navy-relaxed-crew-tee.png": (
        "flat_garment",
        "light_grey",
        "relaxed boxy-fit deep navy soft cotton short-sleeve crew-neck t-shirt",
        "man, jeans, shoes, person",
    ),
    "navy-structured-knit-blazer.png": (
        "flat_garment",
        "light_grey",
        "executive deep navy structured piqué-knit single-breasted two-button tailored blazer jacket with notch lapels",
        "man, white shirt, trousers, face",
    ),

    # Sheet 7
    "onyx-patent-low-block-heel-loafers.png": (
        "shoe_alone",
        "light_grey",
        "glossy onyx-black patent leather closed-toe penny loafers with low 1-inch block heel",
        "leg, ankle, foot, skin",
    ),
    "plain-chain-choker.png": (
        "flat_jewelry",
        "dark_slate",
        "complete closed circular polished 925 sterling silver curb-link chain choker necklace laid flat in a full circle inside frame",
        "neck, chin, lips, skin, person, cropped edge",
    ),
    "pleated-charcoal-midi-skirt.png": (
        "flat_garment",
        "light_grey",
        "charcoal-grey fine accordion-pleated chiffon A-line midi skirt with smooth dark waistband",
        "legs, shoes, arms, waist, person",
    ),
    "plum-satin-pull-on-midi-skirt.png": (
        "flat_garment",
        "light_grey",
        "deep goth plum-purple bias-cut fluid silk-satin pull-on A-line midi skirt with elastic waistband, skirt only",
        "dress straps, bodice, woman, legs, heels",
    ),
    "purple-accent-chain-choker.png": (
        "flat_jewelry",
        "dark_slate",
        "complete closed circular sterling-silver chain choker necklace with five faceted amethyst-purple crystal drop charms along the bottom, entire full circle visible inside frame",
        "cropped top, neck, skin, person",
    ),
    "ribbed-charcoal-knit-beanie.png": (
        "standalone_acc",
        "light_grey",
        "standalone unworn cuffed vertical-ribbed dark charcoal wool-cashmere knit winter beanie hat laid flat",
        "woman, head, face, hair, person",
    ),
    "ruby-magenta-belted-tailored-jumpsuit.png": (
        "flat_garment",
        "light_grey",
        "bold ruby-magenta tailored structured crepe long-sleeve collared wide-leg jumpsuit with matching waist belt and gold buckle",
        "woman, face, hair, heels, person",
    ),
    "sandstone-drawstring-linen-trousers.png": (
        "flat_garment",
        "dark_slate",
        "warm sandstone-beige relaxed washed flax linen straight-leg trousers with tied linen waist drawstring, full trousers waistband to hem",
        "legs, sandals, feet, hands, person",
    ),

    # Sheet 8
    "silver-moon-pendant-and-choker.png": (
        "flat_jewelry",
        "dark_slate",
        "complete circular black velvet ribbon choker necklace with a polished sterling-silver crescent moon charm pendant at bottom center, laid flat in a full circle",
        "neck, chin, lips, skin, ear, person",
    ),
    "snoopy-embroidered-collegiate-cardigan.png": (
        "flat_garment",
        "light_grey",
        "deep navy-blue V-neck button-front collegiate cotton knit cardigan sweater with cream sleeve stripes and a neat white-and-black Snoopy beagle patch embroidered on left chest, zero text",
        "words, letters, writing, person",
    ),
    "snoopy-graphic-studio-tee.png": (
        "flat_garment",
        "dark_slate",
        "vintage warm cream cotton short-sleeve crew-neck t-shirt featuring a clean black-and-white Snoopy beagle cartoon illustration centered on the chest with zero text and zero lettering",
        "letters, words, typography, slogan, alphabet, person",
    ),
    "soft-cashmere-wrap-scarf.png": (
        "standalone_acc",
        "light_grey",
        "unworn folded deep emerald-teal 100% brushed cashmere fringed wrap scarf laid flat showing soft woven texture and tasseled fringe ends",
        "woman, face, neck, shoulders, person",
    ),
    "spiked-choker.png": (
        "flat_jewelry",
        "light_grey",
        "complete circular matte black leather punk choker collar studded with polished silver metal cone spikes and buckle, standalone collar resting flat in full frame",
        "neck, chin, lips, skin, face, person",
    ),
    "stark-white-tailored-pull-on-palazzo-pants.png": (
        "flat_garment",
        "dark_slate",
        "stark crisp white heavy crepe high-waisted wide-leg tailored pull-on palazzo trousers, full pants waistband to hem",
        "woman, hands, heels, waist, person",
    ),

    # Sheet 9
    "teal-gabardine-trench.png": (
        "flat_garment",
        "light_grey",
        "deep ocean-teal cotton gabardine double-breasted belted classic trench coat with lapels, storm flaps, and buckled waist tie",
        "woman, face, hair, white collar shirt, person",
    ),
    "terracotta-garment-dyed-pocket-tee.png": (
        "flat_garment",
        "light_grey",
        "earthy muted terracotta rust-clay slub cotton short-sleeve crew-neck t-shirt with stitched chest patch pocket",
        "man, face, jeans, arms, person",
    ),
    "white-leather-sneakers.png": (
        "shoe_alone",
        "dark_slate",
        "crisp pure white smooth full-grain leather minimalist low-top court sneakers with white laces and white rubber cup sole",
        "transparent, mesh, logos, legs, feet",
    ),
}


def build_prompt(kind: str, bg_tone: str, desc: str, extra_neg: str) -> Tuple[str, str]:
    bg_phrase = (
        "solid dark slate-charcoal matte studio background"
        if bg_tone == "dark_slate"
        else "solid pale neutral grey matte studio background"
    )
    base_neg = (
        "human, person, woman, man, model, face, head, hair, neck, chin, lips, ear, arm, wrist, hand, "
        "leg, ankle, foot, feet, skin, body, mannequin, dress form, clothes hanger, wooden hanger, wire hanger, "
        "stand pole, text, words, letters, watermark, Nike, Puma, Adidas, logo, blurry, cropped out of frame"
    )
    neg = f"{extra_neg}, {base_neg}"

    if kind == "flat_garment":
        pos = (
            f"top-down overhead flat-lay e-commerce product photograph of one unworn {desc} "
            f"neatly laid flat on a {bg_phrase}, standalone clothing item only, nobody wearing it, "
            "entire full garment visible with generous margin"
        )
    elif kind == "shoe_alone":
        pos = (
            f"three-quarter side studio product photograph of an unworn pair of {desc} "
            f"resting alone on a {bg_phrase}, standalone footwear product only, nobody wearing them, "
            "no legs, entire shoes in frame"
        )
    elif kind == "flat_jewelry":
        pos = (
            f"top-down overhead macro jewelry product photograph of {desc} "
            f"laid flat on a {bg_phrase}, standalone jewelry piece only, nobody wearing it, "
            "entire piece centered inside frame with wide margin"
        )
    else:
        pos = (
            f"front studio product photograph of one unworn {desc} "
            f"centered on a {bg_phrase}, standalone accessory item only, nobody wearing it, "
            "entire item inside frame"
        )
    return pos, neg


def close_interior_holes(mask_bool: np.ndarray) -> np.ndarray:
    """Fill small/accidental interior background holes not connected to the image border."""
    h, w = mask_bool.shape
    # BFS flood-fill exterior background starting from all 4 edges
    visited = np.zeros((h, w), dtype=bool)
    from collections import deque
    q = deque()
    for x in range(w):
        if not mask_bool[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if not mask_bool[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if not mask_bool[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if not mask_bool[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and not mask_bool[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))
    # Anything not visited from exterior border is interior -> foreground!
    return ~visited


def extract_clean_cutout(
    rgb_img: Image.Image,
    alpha_np: np.ndarray,
    fill_holes: bool,
    pad: int = 24,
    max_side: int = 720,
) -> Image.Image:
    rgb = np.array(rgb_img.convert("RGB"), dtype=np.float32)
    border = np.concatenate([rgb[0, :], rgb[-1, :], rgb[:, 0], rgb[:, -1]], axis=0)
    bg_rgb = np.median(border, axis=0)

    a = np.clip(alpha_np, 0.0, 1.0)
    if fill_holes:
        solid = close_interior_holes(a > 0.25)
        # Preserve smooth anti-aliased outer boundary while filling interior holes
        a = np.where(solid & (a < 0.85), np.maximum(a, 0.98), a)

    a_clean = np.where(a < 0.07, 0.0, a)
    a_clean = np.where(a_clean > 0.95, 1.0, a_clean)

    # Decontaminate semi-transparent edge pixels against actual border background color
    edge = (a_clean > 0.07) & (a_clean < 0.94)
    if np.any(edge):
        a_exp = a_clean[..., None]
        unbg = (rgb - (1.0 - a_exp) * bg_rgb[None, None, :]) / np.maximum(a_exp, 0.25)
        rgb = np.where(edge[..., None], np.clip(unbg, 0.0, 255.0), rgb)

    rgba = np.zeros((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(a_clean * 255.0, 0, 255).astype(np.uint8)
    rgba[rgba[..., 3] == 0, :3] = 0

    ys, xs = np.where(rgba[..., 3] > 20)
    if len(xs) > 0 and len(ys) > 0:
        cropped = Image.fromarray(rgba, mode="RGBA").crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    else:
        cropped = Image.fromarray(rgba, mode="RGBA")

    inner_max = max_side - 2 * pad
    if max(cropped.width, cropped.height) > inner_max:
        cropped.thumbnail((inner_max, inner_max), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (cropped.width + 2 * pad, cropped.height + 2 * pad), (0, 0, 0, 0))
    canvas.paste(cropped, (pad, pad), cropped)
    return canvas


def main() -> None:
    import sys
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    items = [
        (fn, spec)
        for fn, spec in sorted(REFINE_ITEMS.items())
        if (only is None or fn in only or fn.replace(".png", "") in only)
    ]
    print(f"Refining {len(items)} wardrobe assets...")
    if not items:
        return

    t0 = time.time()
    from diffusers import DPMSolverSinglestepScheduler, StableDiffusionXLPipeline

    pipe = StableDiffusionXLPipeline.from_pretrained(
        "SG161222/RealVisXL_V5.0_Lightning",
        torch_dtype=torch.float16,
        variant="fp16",
        local_files_only=True,
    ).to("cuda")
    pipe.scheduler = DPMSolverSinglestepScheduler.from_config(
        pipe.scheduler.config,
        use_karras_sigmas=True,
    )
    pipe.set_progress_bar_config(disable=True)

    raw_imgs: Dict[str, Image.Image] = {}
    batch_size = 4
    for i in range(0, len(items), batch_size):
        chunk = items[i : i + batch_size]
        pos_list, neg_list, gens = [], [], []
        for fn, (kind, bg_tone, desc, extra_neg) in chunk:
            pos, neg = build_prompt(kind, bg_tone, desc, extra_neg)
            pos_list.append(pos)
            neg_list.append(neg)
            seed = 20260808 + (sum(ord(c) * (k + 3) for k, c in enumerate(fn)) % 100000)
            gens.append(torch.Generator(device="cuda").manual_seed(seed))

        with torch.inference_mode():
            out = pipe(
                prompt=pos_list,
                negative_prompt=neg_list,
                width=768,
                height=768,
                num_inference_steps=6,
                guidance_scale=2.0,
                generator=gens,
            ).images
        for (fn, _), im in zip(chunk, out):
            raw_imgs[fn] = im
        done = min(i + batch_size, len(items))
        if done % 16 == 0 or done == len(items):
            print(f"  Generated {done}/{len(items)} refined studio photos ({time.time() - t0:.1f}s)")

    del pipe
    gc.collect()
    torch.cuda.empty_cache()

    from transformers import AutoModelForImageSegmentation
    birefnet = AutoModelForImageSegmentation.from_pretrained(
        "ZhengPeng7/BiRefNet_lite",
        trust_remote_code=True,
        local_files_only=True,
    ).to("cuda").eval()

    tfm = transforms.Compose([
        transforms.Resize((1024, 1024)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    for idx, (fn, (kind, _, _, _)) in enumerate(items, 1):
        rgb_im = raw_imgs[fn]
        inp = tfm(rgb_im).unsqueeze(0).to("cuda")
        with torch.inference_mode():
            preds = birefnet(inp)[-1].sigmoid()
            mask = F.interpolate(
                preds,
                size=(rgb_im.height, rgb_im.width),
                mode="bilinear",
                align_corners=False,
            )[0, 0].cpu().numpy()

        # Fill interior holes for solid garments/shoes (keep open loops transparent on chokers/hoops/bags!)
        fill_holes = kind in {"flat_garment", "shoe_alone"} and "sandal" not in fn and "mary-jane" not in fn and "strap" not in fn
        cutout = extract_clean_cutout(rgb_im, mask, fill_holes=fill_holes, pad=24, max_side=720)
        cutout.save(WARDROBE_DIR / fn, format="PNG", optimize=True)

    print(f"Finished refining {len(items)} cutouts in {time.time() - t0:.1f}s!")


if __name__ == "__main__":
    main()
