import { useEffect, useState } from "react"
import {
  ChevronRight,
  Heart,
  Leaf,
  Palette,
  Plus,
  ScanFace,
  Scissors,
  Search,
  Shirt,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react"
import {
  ImageUploadWidget,
  SCAN_ISSUE_OPTIONS,
  WardrobeScanCorrectionModal,
  type ScanIssueId,
  type UploadState,
} from "../components/AIComponents"
import { AiHostNoticeBanner } from "../components/AiHostStatus"
import { BackgroundEditorModal } from "../components/BackgroundEditorModal"
import { BottomSheet } from "../components/BottomSheet"
import { autoRemoveBackground } from "../lib/backgroundRemover"
import ClosetColorPicker from "../components/ClosetColorPicker"
import ColorChartTab from "./ColorChartTab"
import ColorsTab from "./ColorsTab"
import { useApp } from "../context/AppContext"
import {
  itemMatchesAnySwatch,
  resolveSwatchesByIds,
} from "../lib/closetColorMatch"
import {
  CATEGORY_EMOJIS,
  CATEGORY_LABELS,
  WARDROBE_CATEGORIES,
  categoryToOutfitType,
  getGarmentEmoji,
  isFullBodyGarment,
} from "../lib/garmentCategories"
import {
  fileToBase64,
  scanWardrobePhoto,
  type MockSampleId,
  type WardrobeScanItem,
} from "../lib/wardrobeScan"
import {
  getClosetItemTags,
  getSensoryInfo,
  speakText,
  stopSpeaking,
} from "../services/accessibilityHelpers"
import type { Category, FavoriteOutfit, FavoriteOutfitItem, WardrobeItem } from "../types"
import { THEME_COLORS } from "../types/theme"

const CATEGORY_EMOJI: Record<string, string> = CATEGORY_EMOJIS

const CATS: (Category | "All")[] = ["All", ...WARDROBE_CATEGORIES]

type AddStep = "closed" | "photo" | "manual"
type SortMode = "most_worn" | "least_worn" | "name" | "newest"

export default function WardrobeTab() {
  const {
    wardrobe,
    addWardrobeItem,
    deleteWardrobeItem,
    toggleFavorite,
    markItemWorn,
    setWardrobeItemsStatus,
    user,
    showToast,
    favoriteOutfits,
    saveFavoriteOutfit,
    removeFavoriteOutfit,
    setActiveTryOnOutfit,
    setRequestedTab,
  } = useApp()
  const [section, setSection] = useState<
    "wardrobe" | "favorites" | "colors" | "color-chart"
  >("wardrobe")
  const [cat, setCat] = useState<Category | "All">("All")
  const [search, setSearch] = useState("")
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [sensoryOnly, setSensoryOnly] = useState(false)
  const [colorFilterIds, setColorFilterIds] = useState<string[]>([])
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [sortMode, setSortMode] = useState<SortMode>("newest")
  const [addStep, setAddStep] = useState<AddStep>("closed")
  const [selectedItem, setSelectedItem] = useState<WardrobeItem | null>(null)
  const [speakingItem, setSpeakingItem] = useState(false)

  // Favorite Outfit Builder state
  const [builderOpen, setBuilderOpen] = useState(false)
  const [favMode, setFavMode] = useState<"separates" | "full_body">("separates")
  const [favLabel, setFavLabel] = useState("")
  const [favTopId, setFavTopId] = useState<number | "">("")
  const [favBottomId, setFavBottomId] = useState<number | "">("")
  const [favFullBodyId, setFavFullBodyId] = useState<number | "">("")
  const [favShoesId, setFavShoesId] = useState<number | "">("")
  const [favOuterId, setFavOuterId] = useState<number | "">("")

  useEffect(() => () => stopSpeaking(), [])

  // Photo upload flow state (live backend scan + thumbnail capture)
  const [uploadState, setUploadState] = useState<UploadState>("empty")
  const [uploadProgress, setUploadProgress] = useState(0)
  const [scanError, setScanError] = useState("")
  const [scanSource, setScanSource] = useState("")
  const [scanProgressLabel, setScanProgressLabel] = useState(
    "AI scan in progress; waiting for garment details…",
  )
  const [scanNote, setScanNote] = useState("")
  const [pendingImageData, setPendingImageData] = useState<string | undefined>()
  const [rawUploadedImage, setRawUploadedImage] = useState<string | undefined>()
  const [cutoutEditorOpen, setCutoutEditorOpen] = useState(false)
  const [cutoutEditorMode, setCutoutEditorMode] = useState<"pre_scan" | "post_scan">("pre_scan")
  const [autoCropping, setAutoCropping] = useState(false)
  const [correctionStep, setCorrectionStep] = useState<
    "idle" | "ask_reason" | "modal"
  >("idle")
  const [wrongIssues, setWrongIssues] = useState<ScanIssueId[]>([])
  const [wrongNote, setWrongNote] = useState("")
  const [detectedItem, setDetectedItem] = useState<WardrobeScanItem>({
    name: "Teal Gabardine Trench",
    color: THEME_COLORS.darkTeal,
    colorName: "Deep Teal",
    category: "Outerwear",
    material: "Gabardine cotton blend",
    careInstructions: "Dry clean or gentle cold wash · hang dry",
    storageLocation: "Closet · Main Rack",
    sentimentalValue: "Medium",
    cost: "$89",
    confidence: 0.94,
  })

  const QUICK_SAMPLES: {
    id: MockSampleId
    name: string
    color: string
    colorName: string
    category: Category
    imageData: string
  }[] = [
    {
      id: "teal-trench",
      name: "Teal trench coat",
      color: THEME_COLORS.darkTeal,
      colorName: "Deep Teal",
      category: "Outerwear",
      imageData: "/wardrobe/teal-trench-coat.png",
    },
    {
      id: "magenta-blouse",
      name: "Magenta silk blouse",
      color: THEME_COLORS.pink,
      colorName: "Vivid Magenta",
      category: "Tops",
      imageData: "/wardrobe/magenta-silk-blouse.png",
    },
    {
      id: "gold-cardigan",
      name: "Gold knit cardigan",
      color: THEME_COLORS.gold,
      colorName: "Warm Gold",
      category: "Tops",
      imageData: "/wardrobe/gold-knit-cardigan.png",
    },
    {
      id: "burgundy-dress",
      name: "Burgundy velvet wrap dress",
      color: "#6A1A32",
      colorName: "Deep Burgundy",
      category: "Full Body",
      imageData: "/wardrobe/burgundy-velvet-wrap-dress.png",
    },
  ]

  // Manual entry form state
  const [manualName, setManualName] = useState("")
  const [manualCat, setManualCat] = useState<Category>("Tops")
  const [manualColorName, setManualColorName] = useState("")
  const [manualColorHex, setManualColorHex] = useState<string>(THEME_COLORS.pink)
  const [manualMaterial, setManualMaterial] = useState("")
  const [manualLocation, setManualLocation] = useState("")
  const [manualCare, setManualCare] = useState("")
  const [manualSentimental, setManualSentimental] =
    useState<"Low" | "Medium" | "High">("Medium")
  const [manualCost, setManualCost] = useState("")

  const colorFilterSwatches = resolveSwatchesByIds(colorFilterIds)

  const filtered = wardrobe
    .filter((item) => {
      const matchCat = cat === "All" || item.category === cat
      const matchSearch =
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.colorName.toLowerCase().includes(search.toLowerCase()) ||
        (item.material &&
          item.material.toLowerCase().includes(search.toLowerCase()))
      const matchFav = !favoritesOnly || item.favorite
      const matchSensory =
        !sensoryOnly || getSensoryInfo(item.name, item.material).isSoft
      const matchColor = itemMatchesAnySwatch(item, colorFilterSwatches)
      return matchCat && matchSearch && matchFav && matchSensory && matchColor
    })
    .sort((a, b) => {
      if (sortMode === "most_worn") return b.worn - a.worn
      if (sortMode === "least_worn") return a.worn - b.worn
      if (sortMode === "name") return a.name.localeCompare(b.name)
      return b.id - a.id
    })

  const resetCorrectionFlow = () => {
    setCorrectionStep("idle")
    setWrongIssues([])
    setWrongNote("")
  }

  const toggleWrongIssue = (id: ScanIssueId) => {
    setWrongIssues((prev) => {
      if (id === "all") {
        return prev.includes("all") ? [] : ["all"]
      }
      const withoutAll = prev.filter((item) => item !== "all")
      return withoutAll.includes(id)
        ? withoutAll.filter((item) => item !== id)
        : [...withoutAll, id]
    })
  }

  const applyScanResult = (
    item: WardrobeScanItem,
    source?: string,
    note?: string
  ) => {
    resetCorrectionFlow()
    setDetectedItem(item)
    setScanSource(source || "")
    setScanNote(note || "")
    setScanError("")
    setUploadState("success")
  }

  const runScanWithCroppedDataUrl = async (croppedDataUrl: string) => {
    resetCorrectionFlow()
    setScanError("")
    setScanNote("")
    setScanSource("")
    setPendingImageData(croppedDataUrl)
    setScanProgressLabel("Qwen2.5-VL scan in progress on your isolated garment…")
    setUploadState("analyzing")

    try {
      const commaIdx = croppedDataUrl.indexOf(",")
      const base64 = commaIdx >= 0 ? croppedDataUrl.slice(commaIdx + 1) : croppedDataUrl
      const mimeMatch = croppedDataUrl.match(/^data:([^;]+);/)
      const mimeType = mimeMatch?.[1] || "image/png"

      const result = await scanWardrobePhoto({
        image: base64,
        mimeType,
        useMock: false,
      })

      applyScanResult(result.item, result.source, result.note)
      if (result.note) {
        showToast("Demo scan", result.note, "info")
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Wardrobe scan failed unexpectedly."
      setScanError(message)
      setUploadState("error")
      showToast("Scan failed", message, "warning")
    }
  }

  const runScan = async (options: {
    mockSample?: MockSampleId
    file?: File
  }) => {
    resetCorrectionFlow()
    setScanError("")
    setScanNote("")
    setScanSource("")

    // When a user uploads a real photo, open the cutout editor FIRST so Qwen only scans the isolated garment!
    if (options.file) {
      setUploadState("uploading")
      setUploadProgress(0)
      try {
        const encoded = await fileToBase64(options.file, setUploadProgress)
        const rawDataUrl = `data:${encoded.mimeType};base64,${encoded.base64}`
        setRawUploadedImage(rawDataUrl)
        setPendingImageData(rawDataUrl)
        setCutoutEditorMode("pre_scan")
        setCutoutEditorOpen(true)
        setUploadState("empty")
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Could not read that photo."
        setScanError(message)
        setUploadState("error")
        showToast("Upload failed", message, "warning")
      }
      return
    }

    setScanProgressLabel("Loading the selected demo sample…")
    setUploadState("analyzing")
    setUploadProgress(0)

    try {
      const sampleImg = QUICK_SAMPLES.find(
        (s) => s.id === options.mockSample,
      )?.imageData
      setRawUploadedImage(sampleImg)
      setPendingImageData(sampleImg)

      const result = await scanWardrobePhoto({
        mockSample: options.mockSample,
        useMock: Boolean(options.mockSample),
      })

      applyScanResult(result.item, result.source, result.note)
      if (result.note) {
        showToast("Demo scan", result.note, "info")
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Wardrobe scan failed unexpectedly."
      setScanError(message)
      setUploadState("error")
      showToast("Scan failed", message, "warning")
    }
  }

  const saveScanItemToWardrobe = (
    itemToSave: WardrobeScanItem,
    sourceLabel?: string
  ) => {
    addWardrobeItem({
      name: itemToSave.name,
      category: itemToSave.category,
      color: itemToSave.color,
      colorName: itemToSave.colorName,
      worn: 0,
      favorite: false,
      material: itemToSave.material || "Detected by AI",
      storageLocation: itemToSave.storageLocation || "Closet · Main Rack",
      careInstructions: itemToSave.careInstructions || "Gentle wash",
      sentimentalValue: itemToSave.sentimentalValue || "Medium",
      cost: itemToSave.cost || "$40",
      status: "clean",
      imageData: pendingImageData,
    })
    showToast(
      "Added to wardrobe",
      `${itemToSave.name} saved from ${sourceLabel || scanSource || "AI scan"}.`,
      "success"
    )
    resetCorrectionFlow()
    setAddStep("closed")
    setUploadState("empty")
    setScanNote("")
    setScanSource("")
    setPendingImageData(undefined)
    setRawUploadedImage(undefined)
  }

  const handleSaveDetected = () => {
    saveScanItemToWardrobe(detectedItem)
  }

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualName.trim()) return

    addWardrobeItem({
      name: manualName.trim(),
      category: manualCat,
      color: manualColorHex,
      colorName: manualColorName.trim() || "Custom Color",
      worn: 0,
      favorite: false,
      material: manualMaterial.trim() || "Breathable fabric",
      storageLocation: manualLocation.trim() || "Closet Shelf",
      careInstructions: manualCare.trim() || "Gentle wash",
      sentimentalValue: manualSentimental,
      cost: manualCost.trim() ? `$${manualCost.replace("$", "")}` : "$40",
      status: "clean",
      imageData: pendingImageData,
    })

    setManualName("")
    setManualColorName("")
    setManualMaterial("")
    setManualLocation("")
    setManualCare("")
    setManualCost("")
    setAddStep("closed")
  }

  const topsPool = wardrobe.filter((w) => w.category === "Tops")
  const bottomsPool = wardrobe.filter((w) => w.category === "Bottoms")
  const fullBodyPool = wardrobe.filter((w) => w.category === "Full Body")
  const shoesPool = wardrobe.filter((w) => w.category === "Shoes")
  const outerPool = wardrobe.filter((w) => w.category === "Outerwear")

  const openBuilderWithDefaults = () => {
    setBuilderOpen((prev) => {
      const next = !prev
      if (next) {
        if (favTopId === "" && topsPool[0]) setFavTopId(topsPool[0].id)
        if (favBottomId === "" && bottomsPool[0]) setFavBottomId(bottomsPool[0].id)
        if (favFullBodyId === "" && fullBodyPool[0]) setFavFullBodyId(fullBodyPool[0].id)
        if (favShoesId === "" && shoesPool[0]) setFavShoesId(shoesPool[0].id)
      }
      return next
    })
  }

  const buildFavoriteFromForm = (): FavoriteOutfit | null => {
    const picked: WardrobeItem[] = []
    const outer = outerPool.find((i) => i.id === favOuterId)
    const shoes = shoesPool.find((i) => i.id === favShoesId)

    if (favMode === "full_body") {
      const fullBody = fullBodyPool.find((i) => i.id === favFullBodyId)
      if (fullBody) picked.push(fullBody)
      if (outer) picked.push(outer)
      if (shoes) picked.push(shoes)
      if (!fullBody) {
        showToast(
          "Pick a Dress or Full-Body piece",
          "Select a dress, jumpsuit, or full-body piece to build this outfit.",
          "warning",
        )
        return null
      }
    } else {
      const top = topsPool.find((i) => i.id === favTopId)
      const bottom = bottomsPool.find((i) => i.id === favBottomId)
      if (top) picked.push(top)
      if (outer) picked.push(outer)
      if (bottom) picked.push(bottom)
      if (shoes) picked.push(shoes)

      if (picked.length < 2) {
        showToast(
          "Pick at least 2 pieces",
          "Select at least two wardrobe pieces (such as a Top and Bottom) to build an outfit.",
          "warning",
        )
        return null
      }
    }

    const items: FavoriteOutfitItem[] = picked.map((w) => ({
      type: categoryToOutfitType(w.category),
      name: w.name,
      color: w.color,
      emoji: getGarmentEmoji(w.category, w.name),
      imageData: w.imageData,
      wardrobeItemId: w.id,
    }))

    const autoLabel =
      picked
        .slice(0, 2)
        .map((p) => p.name)
        .join(" & ") || "Custom Favorite Look"

    return {
      id: `fav-${Date.now()}`,
      label: favLabel.trim() || autoLabel,
      tagline:
        favMode === "full_body"
          ? `Full-body look · ${picked.length} closet piece${picked.length === 1 ? "" : "s"}`
          : `Built from ${picked.length} closet pieces`,
      colors: picked.slice(0, 3).map((p) => p.color),
      items,
      createdAt: new Date().toISOString(),
    }
  }

  const handleTryOnWardrobePiece = (piece: WardrobeItem) => {
    const cleanPool = wardrobe.filter((w) => (w.status || "clean") === "clean")
    const pool = cleanPool.length > 0 ? cleanPool : wardrobe
    const picked: WardrobeItem[] = []
    const defaultShoes = pool.find((w) => w.category === "Shoes")

    if (isFullBodyGarment(piece.category, piece.name)) {
      picked.push(piece)
      if (defaultShoes) picked.push(defaultShoes)
    } else if (piece.category === "Tops") {
      picked.push(piece)
      const b = pool.find((w) => w.category === "Bottoms")
      if (b) picked.push(b)
      if (defaultShoes) picked.push(defaultShoes)
    } else if (piece.category === "Bottoms") {
      const t = pool.find((w) => w.category === "Tops")
      if (t) picked.push(t)
      picked.push(piece)
      if (defaultShoes) picked.push(defaultShoes)
    } else if (piece.category === "Outerwear") {
      const t = pool.find((w) => w.category === "Tops")
      const b = pool.find((w) => w.category === "Bottoms")
      if (t) picked.push(t)
      picked.push(piece)
      if (b) picked.push(b)
      if (defaultShoes) picked.push(defaultShoes)
    } else if (piece.category === "Shoes") {
      const t = pool.find((w) => w.category === "Tops")
      const b = pool.find((w) => w.category === "Bottoms")
      if (t) picked.push(t)
      if (b) picked.push(b)
      picked.push(piece)
    } else {
      const t = pool.find((w) => w.category === "Tops")
      const b = pool.find((w) => w.category === "Bottoms")
      if (t) picked.push(t)
      if (b) picked.push(b)
      if (defaultShoes) picked.push(defaultShoes)
      picked.push(piece)
    }

    const items: FavoriteOutfitItem[] = picked.map((w) => ({
      type: categoryToOutfitType(w.category),
      name: w.name,
      color: w.color,
      emoji: getGarmentEmoji(w.category, w.name),
      imageData: w.imageData,
      wardrobeItemId: w.id,
    }))

    stopSpeaking()
    setSpeakingItem(false)
    setSelectedItem(null)
    setActiveTryOnOutfit({
      id: `piece-tryon-${piece.id}`,
      label: piece.name,
      tagline: `${CATEGORY_LABELS[piece.category]} · Virtual Try-On`,
      colors: picked.slice(0, 3).map((p) => p.color),
      items,
    })
    setRequestedTab("tryon")
  }

  const showListen = Boolean(
    user.accessibility.visionImpairment || user.accessibility.voiceNarration
  )

  return (
    <div className="pt-2 pb-4 space-y-3">
      {section !== "color-chart" && (
        /* Wardrobe Header */
        <div className="flex items-end justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {section === "wardrobe" && filtered.length !== wardrobe.length
                ? `Showing ${filtered.length} of ${wardrobe.length} pieces`
                : `${wardrobe.length} pieces`}{" "}
              · {favoriteOutfits.length} saved look
              {favoriteOutfits.length === 1 ? "" : "s"}
            </p>
            <h1 className="font-editorial text-[26px] font-bold text-foreground leading-tight mt-0.5">
              {user.name.split(" ")[0]}&apos;s Closet
            </h1>
          </div>

          <button
            type="button"
            onClick={() => {
              setSection("wardrobe")
              setAddStep("photo")
              setUploadState("empty")
              setScanError("")
              setScanNote("")
              setPendingImageData(undefined)
              resetCorrectionFlow()
            }}
            className="btn-shine btn-lumina-primary min-h-[38px] px-3.5 rounded-full flex items-center justify-center font-bold text-xs gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 hover:brightness-105 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
            <span>Add Piece</span>
          </button>
        </div>
      )}

      {section !== "color-chart" && (
        <>
          {/* Slim Sticky 3-Button Closet Section Bar */}
          <div className="sticky top-0 z-20 -mx-1 px-1 py-1.5 backdrop-blur-md bg-background/85">
            <div
              role="tablist"
              aria-label="Closet sections"
              className="grid grid-cols-3 gap-1 p-1 rounded-2xl border border-border bg-muted/80"
            >
              <button
                type="button"
                role="tab"
                aria-selected={section === "wardrobe"}
                onClick={() => setSection("wardrobe")}
                className={`min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 truncate ${
                  section === "wardrobe"
                    ? "bg-card text-foreground shadow-sm border border-border"
                    : "text-muted-foreground border border-transparent hover:text-foreground"
                }`}
              >
                <Shirt className="w-3.5 h-3.5 text-pink shrink-0" />
                <span>Pieces ({wardrobe.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={section === "favorites"}
                onClick={() => setSection("favorites")}
                className={`min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 truncate ${
                  section === "favorites"
                    ? "bg-card text-foreground shadow-sm border border-border"
                    : "text-muted-foreground border border-transparent hover:text-foreground"
                }`}
              >
                <Heart className="w-3.5 h-3.5 text-pink shrink-0" />
                <span>Looks ({favoriteOutfits.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={section === "colors"}
                onClick={() => setSection("colors")}
                className={`min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 truncate ${
                  section === "colors"
                    ? "bg-card text-foreground shadow-sm border border-border"
                    : "text-muted-foreground border border-transparent hover:text-foreground"
                }`}
              >
                <Palette className="w-3.5 h-3.5 text-turquoise shrink-0" />
                <span>Colors</span>
              </button>
            </div>
          </div>

          {(section === "wardrobe" || section === "colors") && (
            <button
              type="button"
              onClick={() => setSection("color-chart")}
              className="w-full rounded-2xl border border-border bg-card/90 p-3 text-left shadow-sm hover:border-turquoise/50 transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="w-10 h-10 rounded-xl shrink-0 border border-border overflow-hidden grid grid-cols-2 grid-rows-2"
                >
                  <span style={{ background: "#1B2A4A" }} />
                  <span style={{ background: "#C4704B" }} />
                  <span style={{ background: "#9CAF88" }} />
                  <span style={{ background: "#F4C7C3" }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-turquoise">
                    Suggestion
                  </span>
                  <span className="block text-sm font-bold text-foreground leading-tight mt-0.5">
                    Color chart reference
                  </span>
                  <span className="block text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    Browse named apparel blank swatches with HEX values.
                  </span>
                </span>
                <ChevronRight
                  className="w-4 h-4 text-muted-foreground group-hover:text-turquoise shrink-0"
                  strokeWidth={2}
                />
              </div>
            </button>
          )}
        </>
      )}

      {section === "color-chart" && (
        <ColorChartTab onBack={() => setSection("wardrobe")} />
      )}

      {section === "colors" && <ColorsTab />}

      {section === "favorites" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-foreground">
                Saved Favorite Outfits
              </h2>
              <p className="text-[11px] font-medium text-muted-foreground">
                Ready for 1-tap loading in Virtual Try-On Studio.
              </p>
            </div>
            <button
              type="button"
              onClick={openBuilderWithDefaults}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black bg-turquoise text-[#0D0F18] border-2 border-[#0D0F18]/20 hover:brightness-105 shadow-xs transition-all cursor-pointer shrink-0"
            >
              {builderOpen ? "Close Builder" : "+ Build New Favorite Outfit"}
            </button>
          </div>

          {builderOpen && (
            <div className="rounded-3xl p-4 space-y-3 border-2 border-turquoise bg-card shadow-lg animate-in fade-in duration-150">
              <div>
                <h3 className="text-sm font-black text-foreground">
                  Build Favorite Outfit
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Mix pieces from your closet to save and try on your 3D mannequin.
                </p>
              </div>

              <div>
                <label
                  htmlFor="fav-outfit-label"
                  className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1"
                >
                  Outfit Name (optional)
                </label>
                <input
                  id="fav-outfit-label"
                  value={favLabel}
                  onChange={(e) => setFavLabel(e.target.value)}
                  placeholder={
                    favMode === "full_body"
                      ? "e.g. Evening Velvet Wrap Dress"
                      : "e.g. Weekend Blue Denim Look"
                  }
                  className="w-full min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-turquoise"
                />
              </div>

              <div
                role="group"
                aria-label="Outfit layout type"
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted border border-border"
              >
                <button
                  type="button"
                  aria-pressed={favMode === "separates"}
                  onClick={() => setFavMode("separates")}
                  className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                    favMode === "separates"
                      ? "bg-card text-foreground border-2 border-turquoise shadow-2xs"
                      : "text-muted-foreground border-2 border-transparent hover:text-foreground"
                  }`}
                >
                  👕 Top + Bottom
                </button>
                <button
                  type="button"
                  aria-pressed={favMode === "full_body"}
                  onClick={() => {
                    setFavMode("full_body")
                    if (favFullBodyId === "" && fullBodyPool[0]) {
                      setFavFullBodyId(fullBodyPool[0].id)
                    }
                  }}
                  className={`min-h-[34px] rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                    favMode === "full_body"
                      ? "bg-card text-foreground border-2 border-pink shadow-2xs"
                      : "text-muted-foreground border-2 border-transparent hover:text-foreground"
                  }`}
                >
                  👗 Dress / Full Body
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {favMode === "full_body" ? (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="fav-fullbody-select"
                      className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1"
                    >
                      Dress / Full Body
                    </label>
                    <select
                      id="fav-fullbody-select"
                      value={favFullBodyId}
                      onChange={(e) =>
                        setFavFullBodyId(e.target.value ? Number(e.target.value) : "")
                      }
                      className="w-full min-h-[40px] rounded-xl px-2.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-turquoise"
                    >
                      <option value="">None</option>
                      {fullBodyPool.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.colorName})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="fav-top-select"
                        className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1"
                      >
                        Top
                      </label>
                      <select
                        id="fav-top-select"
                        value={favTopId}
                        onChange={(e) =>
                          setFavTopId(e.target.value ? Number(e.target.value) : "")
                        }
                        className="w-full min-h-[40px] rounded-xl px-2.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-turquoise"
                      >
                        <option value="">None</option>
                        {topsPool.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.colorName})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="fav-bottom-select"
                        className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1"
                      >
                        Bottom
                      </label>
                      <select
                        id="fav-bottom-select"
                        value={favBottomId}
                        onChange={(e) =>
                          setFavBottomId(e.target.value ? Number(e.target.value) : "")
                        }
                        className="w-full min-h-[40px] rounded-xl px-2.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-turquoise"
                      >
                        <option value="">None</option>
                        {bottomsPool.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.colorName})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="fav-outer-select"
                    className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1"
                  >
                    Outerwear (optional)
                  </label>
                  <select
                    id="fav-outer-select"
                    value={favOuterId}
                    onChange={(e) =>
                      setFavOuterId(e.target.value ? Number(e.target.value) : "")
                    }
                    className="w-full min-h-[40px] rounded-xl px-2.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-turquoise"
                  >
                    <option value="">None</option>
                    {outerPool.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.colorName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="fav-shoes-select"
                    className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1"
                  >
                    Shoes
                  </label>
                  <select
                    id="fav-shoes-select"
                    value={favShoesId}
                    onChange={(e) =>
                      setFavShoesId(e.target.value ? Number(e.target.value) : "")
                    }
                    className="w-full min-h-[40px] rounded-xl px-2.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-turquoise"
                  >
                    <option value="">None</option>
                    {shoesPool.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.colorName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const built = buildFavoriteFromForm()
                    if (!built) return
                    saveFavoriteOutfit(built)
                    setFavLabel("")
                    setBuilderOpen(false)
                  }}
                  className="min-h-[42px] py-2 rounded-xl text-xs font-black bg-pink text-white border-2 border-[#0D0F18]/20 hover:brightness-110 shadow-sm cursor-pointer"
                >
                  ♥ Save Favorite
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const built = buildFavoriteFromForm()
                    if (!built) return
                    saveFavoriteOutfit(built)
                    setFavLabel("")
                    setBuilderOpen(false)
                    setActiveTryOnOutfit(built)
                    setRequestedTab("tryon")
                  }}
                  className="min-h-[42px] py-2 rounded-xl text-xs font-black bg-turquoise text-[#0D0F18] border-2 border-[#0D0F18]/20 hover:brightness-105 shadow-sm cursor-pointer"
                >
                  🪞 Save & Try On
                </button>
              </div>
            </div>
          )}

          {favoriteOutfits.length === 0 ? (
            <div className="text-center py-8 rounded-3xl border-2 border-dashed border-border p-5 bg-card/60 space-y-2">
              <span aria-hidden="true" className="text-3xl">
                ❤️
              </span>
              <p className="text-sm font-black text-foreground">
                No favorite outfits yet
              </p>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                Build a custom look above, favorite a recommendation on the Today tab, or use the manual outfit builder inside Try-On.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={openBuilderWithDefaults}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-black bg-pink text-white border-2 border-[#0D0F18]/20 hover:brightness-110 cursor-pointer"
                >
                  + Build Favorite Outfit
                </button>
                <button
                  type="button"
                  onClick={() => setRequestedTab("tryon")}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold bg-muted text-foreground border-2 border-border hover:border-turquoise cursor-pointer"
                >
                  Open Try-On Studio →
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {favoriteOutfits.map((outfit) => (
                <div
                  key={outfit.id}
                  className="rounded-2xl p-3.5 space-y-2.5 border-2 border-border bg-card shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-black text-foreground leading-tight">
                        {outfit.label}
                      </h3>
                      <p className="text-xs font-medium text-muted-foreground mt-0.5">
                        {outfit.tagline}
                      </p>
                    </div>
                    <div className="flex gap-1.5 shrink-0 pt-0.5">
                      {outfit.colors.map((c, idx) => (
                        <div
                          key={idx}
                          aria-hidden="true"
                          className="w-5 h-5 rounded-md border-2 border-foreground/20"
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t-2 border-border">
                    {outfit.items.map((item) => (
                      <div
                        key={`${outfit.id}-${item.type}-${item.name}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-muted border border-border"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.imageData ? (
                            <img
                              src={item.imageData}
                              alt={item.name}
                              className="w-8 h-8 rounded-lg object-contain bg-card border border-border shrink-0"
                            />
                          ) : (
                            <div
                              aria-hidden="true"
                              className="w-8 h-8 rounded-lg flex items-center justify-center border border-border text-sm shrink-0"
                              style={{ background: `${item.color}22` }}
                            >
                              {item.emoji}
                            </div>
                          )}
                          <p className="text-xs font-bold text-foreground truncate">
                            {item.name}
                          </p>
                        </div>
                        <span className="text-[11px] uppercase tracking-wider font-extrabold text-muted-foreground shrink-0">
                          {item.type}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-[1fr_auto] gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTryOnOutfit(outfit)
                        setRequestedTab("tryon")
                      }}
                      className="min-h-[42px] py-2 px-3 rounded-xl text-xs font-black bg-pink text-white border-2 border-[#0D0F18]/20 hover:brightness-110 shadow-sm cursor-pointer"
                    >
                      🪞 Try On Look
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFavoriteOutfit(outfit.id)}
                      className="min-h-[42px] py-2 px-3 rounded-xl text-xs font-extrabold bg-muted text-foreground border-2 border-border hover:border-red cursor-pointer"
                    >
                      Remove ♥
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === "wardrobe" && (
        <>
          {/* Add Item — Photo flow with Live AI Recognition */}
      {addStep === "photo" && (
        <div className="rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xl border-2 border-border bg-card animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-foreground">
                Add by Photo
              </h2>
              <p className="text-xs text-muted-foreground">
                Qwen2.5-VL detects garment type, color &amp; fabric
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                resetCorrectionFlow()
                setAddStep("closed")
                setPendingImageData(undefined)
              }}
              aria-label="Close photo scanner"
              className="w-9 h-9 rounded-xl border-2 border-border bg-muted text-foreground font-bold flex items-center justify-center cursor-pointer"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          {/* Quick Demo Clothing Samples for Instant Testing */}
          <AiHostNoticeBanner
            featureName="AI Photo Scanner"
            offlineHint="Live garment photo scanning requires Qwen2.5-VL running on the host PC. Quick Test Samples still work offline."
          />

          {uploadState === "empty" && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-turquoise">
                Quick Test Samples:
              </span>
              <div className="grid grid-cols-2 min-[400px]:grid-cols-4 gap-2">
                {QUICK_SAMPLES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => void runScan({ mockSample: sample.id })}
                    className="p-2 rounded-xl border border-border bg-muted text-left transition-transform active:scale-95 hover:border-turquoise/40 cursor-pointer"
                  >
                    <img
                      src={sample.imageData}
                      alt={sample.name}
                      className="w-full h-12 object-contain rounded-lg bg-card border border-border mb-1.5"
                    />
                    <p className="text-xs font-semibold text-foreground leading-snug">
                      {sample.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {CATEGORY_LABELS[sample.category]}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <ImageUploadWidget
            state={uploadState}
            progress={uploadProgress}
            analyzingLabel={scanProgressLabel}
            errorMessage={scanError}
            result={
              uploadState === "success"
                ? {
                    name: detectedItem.name,
                    hex: detectedItem.color,
                    category: `${detectedItem.category} · ${detectedItem.colorName}`,
                    material: detectedItem.material,
                    source: scanSource || undefined,
                  }
                : undefined
            }
            onFileSelected={(file) => void runScan({ file })}
            onRetake={() => {
              resetCorrectionFlow()
              setScanError("")
              setScanNote("")
              setPendingImageData(undefined)
              setUploadState("empty")
              setUploadProgress(0)
            }}
            onManual={() => {
              resetCorrectionFlow()
              setAddStep("manual")
            }}
            onSave={handleSaveDetected}
            isCorrecting={correctionStep !== "idle"}
            onCorrect={() => {
              setCorrectionStep((prev) =>
                prev === "idle" ? "ask_reason" : "idle"
              )
            }}
          />

          {/* Auto-Cropped Cutout Preview + 1-Tap Cutout Editor */}
          {pendingImageData && uploadState === "success" && (
            <div className="lumina-card rounded-2xl p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-14 h-14 rounded-xl border border-border flex items-center justify-center p-1 shrink-0 overflow-hidden"
                  style={{
                    backgroundImage:
                      "linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.14) 75%)",
                    backgroundSize: "12px 12px",
                    backgroundPosition: "0 0, 0 6px, 6px -6px, -6px 0px",
                  }}
                >
                  <img
                    src={pendingImageData}
                    alt="Cropped garment preview"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground truncate">
                    {autoCropping ? "Removing background…" : "Background auto-cropped"}
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    Look off? Adjust sensitivity or brush-edit edges.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={autoCropping}
                onClick={() => {
                  setCutoutEditorMode("post_scan")
                  setCutoutEditorOpen(true)
                }}
                className="min-h-[36px] px-3 rounded-xl text-xs font-semibold border border-pink/40 bg-pink/10 text-pink hover:bg-pink/18 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Edit Cutout</span>
              </button>
            </div>
          )}

          {uploadState === "success" && correctionStep === "ask_reason" && (
            <div
              role="region"
              aria-label="Report what was wrong with the AI scan"
              className="rounded-2xl p-3.5 border-2 border-turquoise/50 bg-muted/70 space-y-3 animate-in fade-in duration-150"
            >
              <div>
                <h3 className="text-xs font-black text-foreground">
                  What was wrong with this scan?
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Pick everything the AI got wrong, then enter your correction.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SCAN_ISSUE_OPTIONS.map((opt) => {
                  const selected = wrongIssues.includes(opt.id)
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleWrongIssue(opt.id)}
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border-2 transition-all cursor-pointer ${
                        selected
                          ? "bg-pink text-white border-pink shadow-xs"
                          : "bg-card text-foreground border-border hover:border-turquoise"
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="scan-wrong-note"
                  className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block"
                >
                  Optional details
                </label>
                <input
                  id="scan-wrong-note"
                  type="text"
                  value={wrongNote}
                  onChange={(e) => setWrongNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      (wrongIssues.length > 0 || wrongNote.trim())
                    ) {
                      e.preventDefault()
                      setCorrectionStep("modal")
                    }
                  }}
                  placeholder="e.g. It's a navy cardigan, not black"
                  className="w-full min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold text-foreground bg-card border-2 border-border focus:border-turquoise outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={resetCorrectionFlow}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-card text-muted-foreground border-2 border-border hover:text-foreground cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={wrongIssues.length === 0 && !wrongNote.trim()}
                  onClick={() => setCorrectionStep("modal")}
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black bg-turquoise text-[#0D0F18] border-2 border-[#0D0F18]/20 hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  Enter Correction →
                </button>
              </div>
            </div>
          )}

          {scanNote && uploadState === "success" && (
            <p className="text-[11px] leading-relaxed text-gold font-medium">
              {scanNote}
            </p>
          )}

          {uploadState === "empty" && (
            <button
              type="button"
              onClick={() => setAddStep("manual")}
              className="w-full py-2 rounded-xl text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              Enter details manually instead →
            </button>
          )}
        </div>
      )}

      {/* Add Item — Manual Form */}
      {addStep === "manual" && (
        <form
          onSubmit={handleSaveManual}
          className="rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xl border-2 border-border bg-card animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Manual Wardrobe Entry
              </h2>
              <p className="text-[10px] text-muted-foreground">
                Log materials, care tags, and storage locations for personalized AI
                styling
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddStep("closed")}
              aria-label="Close Manual Wardrobe Entry form"
              className="text-xs text-muted-foreground hover:text-foreground p-1.5 rounded-lg cursor-pointer"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="wd-name"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Garment Name *
              </label>
              <input
                id="wd-name"
                required
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="e.g. Lavender Linen Shirt"
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              />
            </div>

            <div className="col-span-2">
              <label
                htmlFor="wd-cat"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Category *
              </label>
              <select
                id="wd-cat"
                value={manualCat}
                onChange={(e) => setManualCat(e.target.value as Category)}
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              >
                {WARDROBE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="wd-color-name"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Color Name
              </label>
              <input
                id="wd-color-name"
                value={manualColorName}
                onChange={(e) => setManualColorName(e.target.value)}
                placeholder="e.g. Soft Lavender"
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="wd-color-hex"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Color Swatch
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="wd-color-hex"
                  type="color"
                  aria-label="Pick garment color swatch"
                  value={manualColorHex}
                  onChange={(e) => setManualColorHex(e.target.value)}
                  className="w-9 h-8 rounded-lg cursor-pointer bg-transparent border border-border"
                />
                <span className="text-xs font-mono text-muted-foreground">
                  {manualColorHex}
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="wd-material"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Material &amp; Texture
              </label>
              <input
                id="wd-material"
                value={manualMaterial}
                onChange={(e) => setManualMaterial(e.target.value)}
                placeholder="e.g. 100% Linen, Tagless"
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="wd-location"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Storage Location
              </label>
              <input
                id="wd-location"
                value={manualLocation}
                onChange={(e) => setManualLocation(e.target.value)}
                placeholder="e.g. Top Shelf Closet A"
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="wd-care"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Care Instructions
              </label>
              <input
                id="wd-care"
                value={manualCare}
                onChange={(e) => setManualCare(e.target.value)}
                placeholder="e.g. Cold hand wash"
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="wd-sentimental"
                className="text-[10px] font-bold uppercase tracking-wider mb-1 block text-muted-foreground"
              >
                Sentimental Value
              </label>
              <select
                id="wd-sentimental"
                value={manualSentimental}
                onChange={(e) =>
                  setManualSentimental(
                    e.target.value as "Low" | "Medium" | "High"
                  )
                }
                className="w-full rounded-xl px-3 py-2 text-xs outline-none bg-muted text-foreground border border-border focus:border-pink transition-colors"
              >
                <option value="High">High (Cherished / Favorite)</option>
                <option value="Medium">Medium (Regular)</option>
                <option value="Low">Low (Basic / Everyday)</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-bold transition-all hover:brightness-110 active:scale-[0.98] bg-pink text-white shadow-md shadow-pink/20 cursor-pointer"
          >
            Save Item
          </button>
        </form>
      )}

      {/* Search and Sort Toolbar */}
      <div className="space-y-1.5">
        <div className="relative w-full">
          <label htmlFor="wardrobe-search" className="sr-only">
            Search clothes by name or color
          </label>
          <Search
            aria-hidden="true"
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <input
            id="wardrobe-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pieces, fabrics, or colors…"
            className="w-full min-h-[40px] rounded-xl pl-10 pr-8 py-2 text-xs font-medium outline-none transition-colors bg-card text-foreground border border-border focus:border-turquoise"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 rounded-full cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setColorPickerOpen((v) => !v)}
            aria-pressed={colorPickerOpen || colorFilterIds.length > 0}
            aria-expanded={colorPickerOpen}
            aria-controls="closet-color-picker-panel"
            title="Filter by color"
            className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all border cursor-pointer ${
              colorPickerOpen || colorFilterIds.length > 0
                ? "bg-turquoise text-[#0D0F18] border-turquoise shadow-xs"
                : "bg-card text-foreground border-turquoise/50 hover:border-turquoise"
            }`}
          >
            <Palette
              className={`w-3.5 h-3.5 ${
                colorPickerOpen || colorFilterIds.length > 0
                  ? ""
                  : "text-turquoise"
              }`}
            />
            <span>Color</span>
            {colorFilterIds.length > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0D0F18]/15 text-[10px] font-black tabular-nums inline-flex items-center justify-center">
                {colorFilterIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setFavoritesOnly(!favoritesOnly)}
            aria-pressed={favoritesOnly}
            className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all border cursor-pointer ${
              favoritesOnly
                ? "bg-pink text-white border-pink shadow-xs"
                : "bg-card text-foreground border-border hover:border-pink/60"
            }`}
            title="Filter favorites only"
          >
            <Heart className={`w-3.5 h-3.5 ${favoritesOnly ? "fill-white" : "text-pink"}`} />
            <span>Favorites</span>
          </button>

          <button
            type="button"
            onClick={() => setSensoryOnly(!sensoryOnly)}
            aria-pressed={sensoryOnly}
            className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all border cursor-pointer ${
              sensoryOnly
                ? "bg-green text-white border-green shadow-xs"
                : "bg-card text-foreground border-border hover:border-green/60"
            }`}
            title="Filter soft breathable fabrics only"
          >
            <Leaf className={`w-3.5 h-3.5 ${sensoryOnly ? "" : "text-green"}`} />
            <span>Soft Fabrics</span>
          </button>

          <select
            aria-label="Sort wardrobe items"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="ml-auto min-h-[34px] px-2.5 rounded-full text-[11px] font-semibold outline-none border border-border bg-card text-foreground cursor-pointer"
          >
            <option value="newest">Newest</option>
            <option value="most_worn">Most Worn</option>
            <option value="least_worn">Least Worn</option>
            <option value="name">A–Z</option>
          </select>
        </div>

        <ClosetColorPicker
          open={colorPickerOpen}
          selectedIds={colorFilterIds}
          onChange={setColorFilterIds}
          matchCount={filtered.length}
          totalCount={wardrobe.length}
        />

        {/* Slim Editorial Category Tabs */}
        <div
          role="tablist"
          aria-label="Filter wardrobe by category"
          className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
        >
          {CATS.map((c) => {
            const active = cat === c
            return (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCat(c)}
                className={`shrink-0 min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                  active
                    ? "bg-foreground text-background border-foreground"
                    : "bg-card text-muted-foreground border-border hover:text-foreground hover:border-foreground/30"
                }`}
              >
                {c === "All" ? "All" : CATEGORY_LABELS[c]}
              </button>
            )
          })}
        </div>
      </div>

      {/* Photo-First 2-Column Editorial Lookbook Grid */}
      <div className="grid grid-cols-2 gap-3">
        {filtered.map((item) => {
          const isDirty = item.status === "dirty"
          const isWashing = item.status === "washing"
          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedItem(item)}
              onKeyDown={(e) => {
                if (
                  e.target === e.currentTarget &&
                  (e.key === "Enter" || e.key === " ")
                ) {
                  e.preventDefault()
                  setSelectedItem(item)
                }
              }}
              className="lumina-card rounded-[18px] overflow-hidden flex flex-col cursor-pointer transition-all hover:border-turquoise/60 group text-left"
            >
              {/* Photo Showcase */}
              <div
                className={`h-32 relative flex items-center justify-center border-b border-border overflow-hidden ${
                  item.imageData ? "p-2 bg-muted/55" : "p-3"
                }`}
                style={item.imageData ? undefined : { background: `${item.color}24` }}
              >
                {item.imageData ? (
                  <img
                    src={item.imageData}
                    alt=""
                    className="h-full w-full object-contain group-hover:scale-105 transition-transform duration-200"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="text-3xl drop-shadow-xs group-hover:scale-110 transition-transform"
                  >
                    {CATEGORY_EMOJI[item.category] ?? "👗"}
                  </span>
                )}

                {/* Subtle Status Dot (Clean / Hamper / Washing) */}
                <span
                  title={isDirty ? "In hamper" : isWashing ? "Washing" : "Clean & ready"}
                  className={`absolute top-2 left-2 w-2.5 h-2.5 rounded-full ring-2 ring-card ${
                    isDirty ? "bg-rose" : isWashing ? "bg-turquoise" : "bg-green"
                  }`}
                />

                {/* Favorite Heart Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleFavorite(item.id)
                  }}
                  aria-pressed={item.favorite}
                  className={`absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md transition-transform active:scale-90 cursor-pointer ${
                    item.favorite
                      ? "bg-pink text-white shadow-sm"
                      : "bg-card/85 text-foreground/75 border border-border hover:text-pink"
                  }`}
                  aria-label={
                    item.favorite
                      ? `Remove ${item.name} from favorites`
                      : `Add ${item.name} to favorites`
                  }
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${item.favorite ? "fill-white" : ""}`}
                    strokeWidth={2}
                  />
                </button>

                {/* Rediscovery Pill (0x Unworn vs 1–4x Rarely worn) */}
                {item.worn < 5 && (
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-[#0F172A]/82 text-[#FFCB44] leading-none backdrop-blur-xs">
                    {item.worn === 0 ? "Unworn" : "Rarely worn"}
                  </span>
                )}
              </div>

              {/* Clean Editorial Caption */}
              <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                <div>
                  <p className="text-[13px] font-semibold text-foreground line-clamp-2 leading-snug">
                    {item.name}
                  </p>
                  <p className="text-[10.5px] text-muted-foreground mt-0.5 truncate">
                    {item.colorName} · {item.worn}× worn
                  </p>
                </div>

                {user.accessibility.highContrastColors && (
                  <div className="flex flex-wrap gap-1">
                    {getClosetItemTags(item).slice(0, 2).map((tag, tagIdx) => (
                      <span
                        key={`${item.id}-tag-${tagIdx}`}
                        className="px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold bg-muted text-muted-foreground leading-tight"
                      >
                        {tag}
                      </span>
                    ))}
                    <span className="px-1.5 py-0.5 rounded-md bg-foreground text-background font-bold text-[9.5px] font-mono leading-tight">
                      {item.color}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-10 rounded-2xl border border-dashed border-border p-6 bg-card/50 space-y-2">
          <Shirt className="w-8 h-8 text-muted-foreground mx-auto" strokeWidth={1.6} />
          <p className="font-editorial text-base font-bold text-foreground mt-2">
            {colorFilterIds.length > 0
              ? "No pieces match these colors"
              : "No matching pieces"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 max-w-xs mx-auto leading-relaxed">
            {colorFilterIds.length > 0
              ? "Matching uses piece HEX when available, otherwise color name / garment label. Try another swatch or clear the color filter."
              : "Try clearing filters or add a new item to your closet."}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {colorFilterIds.length > 0 && (
              <button
                type="button"
                onClick={() => setColorFilterIds([])}
                className="min-h-[38px] px-4 py-2 rounded-full text-xs font-bold border border-border bg-card text-foreground hover:border-turquoise/50 cursor-pointer"
              >
                Clear color filter
              </button>
            )}
            <button
              type="button"
              onClick={() => setAddStep("photo")}
              className="btn-shine btn-lumina-primary min-h-[38px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Item</span>
            </button>
          </div>
        </div>
      )}
        </>
      )}

      {/* Item Detail Bottom Sheet */}
      <BottomSheet
        open={Boolean(selectedItem)}
        onClose={() => {
          stopSpeaking()
          setSpeakingItem(false)
          setSelectedItem(null)
        }}
        title={selectedItem?.name || "Garment Details"}
        subtitle={
          selectedItem ? `${selectedItem.category} · ${selectedItem.colorName}` : undefined
        }
        titleId="wardrobe-item-modal-title"
        footer={
          selectedItem && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleTryOnWardrobePiece(selectedItem)}
                className="btn-shine btn-lumina-primary w-full min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ScanFace className="w-4 h-4" />
                <span>Try On Piece in Studio</span>
              </button>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    markItemWorn(selectedItem.id)
                    showToast(
                      "Wear Logged",
                      `+1 wear added to ${selectedItem.name}`,
                      "success"
                    )
                    setSelectedItem((prev) =>
                      prev ? { ...prev, worn: prev.worn + 1 } : null
                    )
                  }}
                  className="min-h-[38px] rounded-xl text-xs font-semibold text-green bg-green/12 border border-green/30 hover:bg-green/18 cursor-pointer"
                >
                  +1 Worn
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleFavorite(selectedItem.id)
                    setSelectedItem((prev) =>
                      prev ? { ...prev, favorite: !prev.favorite } : null
                    )
                  }}
                  className={`min-h-[38px] rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 cursor-pointer ${
                    selectedItem.favorite
                      ? "bg-pink/12 text-pink border-pink/40"
                      : "bg-muted/70 text-foreground border-border"
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${selectedItem.favorite ? "fill-pink" : ""}`}
                  />
                  <span>{selectedItem.favorite ? "Saved" : "Save"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking()
                    setSpeakingItem(false)
                    deleteWardrobeItem(selectedItem.id)
                    setSelectedItem(null)
                  }}
                  className="min-h-[38px] rounded-xl text-xs font-semibold text-red bg-red/8 border border-red/25 hover:bg-red/15 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          )
        }
      >
        {selectedItem && (
          <div className="space-y-4">
            {/* Showcase Thumbnail */}
            <div
              className="h-44 rounded-2xl border border-border flex items-center justify-center overflow-hidden p-3"
              style={{
                background: selectedItem.imageData
                  ? "var(--muted)"
                  : `${selectedItem.color}24`,
              }}
            >
              {selectedItem.imageData ? (
                <img
                  src={selectedItem.imageData}
                  alt={selectedItem.name}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span aria-hidden="true" className="text-5xl">
                  {CATEGORY_EMOJI[selectedItem.category] ?? "👗"}
                </span>
              )}
            </div>

            {/* Audio description action for low vision */}
            {showListen && (
              <button
                type="button"
                onClick={() => {
                  if (speakingItem) {
                    stopSpeaking()
                    setSpeakingItem(false)
                    return
                  }
                  const sensory = getSensoryInfo(
                    selectedItem.name,
                    selectedItem.material
                  )
                  const text = `${selectedItem.name}. ${selectedItem.category}, color ${selectedItem.colorName}. Material: ${selectedItem.material || "Standard Cotton"}. Comfort note: ${sensory.label}. Stored at ${selectedItem.storageLocation || "Main Closet"}. Care: ${selectedItem.careInstructions || "Cold wash"}. Worn ${selectedItem.worn} times.`
                  const started = speakText(text, () => setSpeakingItem(false))
                  if (started) {
                    setSpeakingItem(true)
                  } else {
                    showToast(
                      "Audio Unavailable",
                      "Voice narration is not supported in this browser.",
                      "warning"
                    )
                  }
                }}
                aria-pressed={speakingItem}
                className={`w-full min-h-[40px] py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  speakingItem
                    ? "bg-pink text-white border-pink"
                    : "bg-turquoise/12 text-turquoise border-turquoise/40 hover:bg-turquoise/20"
                }`}
              >
                {speakingItem ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
                <span>{speakingItem ? "Stop Audio" : "Listen to Description"}</span>
              </button>
            )}

            {/* Clean Hairline Spec Rows */}
            <div className="divide-y divide-border border-y border-border text-xs">
              {selectedItem.category !== "Shoes" &&
                selectedItem.category !== "Accessories" && (
                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Laundry Status</span>
                    <div
                      role="group"
                      aria-label="Garment laundry status"
                      className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-muted border border-border"
                    >
                      {(
                        [
                          ["clean", "Clean"],
                          ["dirty", "Hamper"],
                          ["washing", "Washing"],
                        ] as const
                      ).map(([st, label]) => {
                        const currentStatus = selectedItem.status || "clean"
                        const active = currentStatus === st
                        return (
                          <button
                            key={st}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setWardrobeItemsStatus([selectedItem.id], st)
                              setSelectedItem((prev) =>
                                prev ? { ...prev, status: st } : null,
                              )
                            }}
                            className={`min-h-[26px] px-2 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer ${
                              active
                                ? st === "clean"
                                  ? "bg-green text-white shadow-2xs"
                                  : st === "dirty"
                                    ? "bg-rose text-white shadow-2xs"
                                    : "bg-turquoise text-[#0D0F18] shadow-2xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-muted-foreground">Times Worn</span>
                <span className="font-semibold text-foreground">
                  {selectedItem.worn} times
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-muted-foreground">Storage Location</span>
                <span className="font-semibold text-foreground">
                  {selectedItem.storageLocation || "Main Closet"}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-2">
                <span className="text-muted-foreground">Fabric &amp; Material</span>
                <span className="font-semibold text-foreground">
                  {selectedItem.material || "Standard Cotton"}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-3">
                <span className="text-muted-foreground shrink-0">Care</span>
                <span className="font-semibold text-foreground text-right">
                  {selectedItem.careInstructions || "Cold wash"}
                </span>
              </div>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Interactive Background Cutout Editor Bottom Sheet */}
      {rawUploadedImage && (
        <BackgroundEditorModal
          open={cutoutEditorOpen}
          originalImage={rawUploadedImage}
          confirmLabel={
            cutoutEditorMode === "pre_scan"
              ? "Use Cutout & Scan with AI"
              : "Save Cutout"
          }
          onClose={() => setCutoutEditorOpen(false)}
          onSave={(croppedUrl) => {
            setCutoutEditorOpen(false)
            if (cutoutEditorMode === "pre_scan") {
              void runScanWithCroppedDataUrl(croppedUrl)
            } else {
              setPendingImageData(croppedUrl)
              showToast(
                "Cutout Updated",
                "Your edited garment cutout is ready to save.",
                "success",
              )
            }
          }}
        />
      )}

      {/* AI Scan Correction Popup Modal */}
      <WardrobeScanCorrectionModal
        isOpen={
          addStep === "photo" &&
          uploadState === "success" &&
          correctionStep === "modal"
        }
        onClose={() => setCorrectionStep("idle")}
        onBack={() => setCorrectionStep("ask_reason")}
        detectedItem={detectedItem}
        imagePreview={pendingImageData}
        issueIds={wrongIssues}
        issueNote={wrongNote}
        onApplyPreview={(corrected) => {
          setDetectedItem(corrected)
          setScanSource("user-corrected")
          resetCorrectionFlow()
          showToast(
            "Preview Updated",
            "Review the updated details, then tap Confirm & Save.",
            "info"
          )
        }}
        onSaveCorrected={(corrected) => {
          saveScanItemToWardrobe(corrected, "user correction")
        }}
      />
    </div>
  )
}
