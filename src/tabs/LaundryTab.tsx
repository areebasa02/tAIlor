import { useEffect, useMemo, useState } from "react"
import { Check, Sparkles, WashingMachine } from "lucide-react"
import { useApp } from "../context/AppContext"
import { getGarmentEmoji } from "../lib/garmentCategories"
import type { LaundryMachineProfile, WardrobeItem } from "../types"

type LaundryView = "status" | "care" | "routine"
type LaundryState = "clean" | "dirty" | "washing"

interface Hamper {
  id: number
  name: string
  sorting: string
}

interface CustomQuickLoad {
  id: number
  label: string
  detail: string
  count: number
  state: LaundryState
}

const DEFAULT_HAMPERS: Hamper[] = [
  { id: 1, name: "Everyday hamper", sorting: "Lights and colors together" },
  {
    id: 2,
    name: "Delicates basket",
    sorting: "Hand-wash and gentle-care pieces",
  },
]

const DEFAULT_MACHINE_PROFILE: LaundryMachineProfile = {
  loaderType: "front",
  waterTemp: "cold",
  spinSpeed: "medium",
  delicateMeshBag: true,
  notes: "Spin max 800 RPM to protect knit fibers; gentle eco-detergent only.",
}

const STATE_META: Record<
  LaundryState,
  {
    label: string
    textClass: string
    bgClass: string
  }
> = {
  clean: {
    label: "Clean",
    textClass: "text-green",
    bgClass: "bg-green",
  },
  dirty: {
    label: "In Hamper",
    textClass: "text-rose",
    bgClass: "bg-rose",
  },
  washing: {
    label: "Washing…",
    textClass: "text-turquoise",
    bgClass: "bg-turquoise",
  },
}

type CareSymbolId =
  | "wash_30"
  | "no_bleach"
  | "tumble_low"
  | "hang_dry"
  | "iron_low"
  | "no_dryclean"

function IsoCareSymbolIcon({ id }: { id: CareSymbolId }) {
  const stroke = "currentColor"
  switch (id) {
    case "wash_30":
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <path
            d="M4.5 10.5L7.2 25h17.6l2.7-14.5"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5.4 13.5c2.2 1.4 4.4 1.4 6.6 0 2.2-1.4 4.4-1.4 6.6 0 2.2 1.4 4.4 1.4 6.6 0"
            stroke={stroke}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <text
            x="16"
            y="22.6"
            textAnchor="middle"
            fill="currentColor"
            fontSize="8.2"
            fontWeight="800"
            fontFamily="system-ui, sans-serif"
          >
            30°
          </text>
        </svg>
      )
    case "no_bleach":
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <path
            d="M16 6L27 25H5L16 6Z"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M7 9l18 16M25 9L7 25"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      )
    case "tumble_low":
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <rect
            x="5.5"
            y="5.5"
            width="21"
            height="21"
            rx="2.5"
            stroke={stroke}
            strokeWidth="2.1"
          />
          <circle cx="16" cy="16" r="7.5" stroke={stroke} strokeWidth="1.9" />
          <circle cx="16" cy="16" r="2" fill="currentColor" />
        </svg>
      )
    case "hang_dry":
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <rect
            x="5.5"
            y="5.5"
            width="21"
            height="21"
            rx="2.5"
            stroke={stroke}
            strokeWidth="2.1"
          />
          <path
            d="M6.2 8.5c3 4.2 6.3 6.2 9.8 6.2s6.8-2 9.8-6.2"
            stroke={stroke}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      )
    case "iron_low":
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <path
            d="M10 9.5h11.5l3.5 13H5.5c.8-5.2 4.2-8.5 9.8-8.5H23"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="15.5" cy="18.3" r="1.9" fill="currentColor" />
        </svg>
      )
    case "no_dryclean":
      return (
        <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="9.5" stroke={stroke} strokeWidth="2.1" />
          <path
            d="M7 8l18 16M25 8L7 24"
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      )
  }
}

const LAUNDRY_SYMBOLS: { id: CareSymbolId; label: string; desc: string }[] = [
  {
    id: "wash_30",
    label: "Machine Wash Cold",
    desc: "Max 30°C (85°F). Protects colors, synthetics, and knits from shrinking.",
  },
  {
    id: "no_bleach",
    label: "Do Not Bleach",
    desc: "Chlorine bleach dissolves delicate fibers and fades dyes.",
  },
  {
    id: "tumble_low",
    label: "Tumble Dry Low",
    desc: "Gentle low-heat cycle. Remove slightly damp to prevent wrinkles.",
  },
  {
    id: "hang_dry",
    label: "Line / Hang Dry",
    desc: "Air dry on a padded hanger to preserve linen, wool, and drape.",
  },
  {
    id: "iron_low",
    label: "Low Iron (110°C)",
    desc: "Cool press or light steam. High heat can glaze silk and blends.",
  },
  {
    id: "no_dryclean",
    label: "Do Not Dry Clean",
    desc: "Harsh solvents can strip water-repellent coatings or elastane.",
  },
]

function isDelicateGarment(item: WardrobeItem): boolean {
  const hay = `${item.name} ${item.material || ""} ${item.careInstructions || ""}`.toLowerCase()
  return /(silk|satin|velvet|wool|cashmere|merino|knit|linen|rayon|viscose|lace|hand wash|delicate|dry clean|tweed|boucl)/i.test(
    hay,
  )
}

function getLaundryRoutineAdvice(
  dirtyCount: number,
  profile: LaundryMachineProfile,
): string {
  const loaderLabel =
    profile.loaderType === "front"
      ? "front-loader drum"
      : profile.loaderType === "top_impeller"
        ? "impeller top-loader"
        : "agitator top-loader"

  const agitationHint =
    profile.loaderType === "top_agitator"
      ? "Use Delicate/Hand-Wash mode so the center post doesn't stretch knit collars."
      : "Gentle tumbling protects soft cotton, silk, and structured hems."

  const meshTip = profile.delicateMeshBag
    ? "Mesh bags enabled for knits and buttons."
    : "Consider enabling mesh wash bags to protect knits and fasteners."

  if (dirtyCount === 0) {
    return `Closet is 100% clean! Your ${loaderLabel} is set to ${profile.waterTemp} wash · ${profile.spinSpeed} spin. ${meshTip}`
  }

  return `${dirtyCount} closet piece${dirtyCount === 1 ? "" : "s"} queued for ${profile.waterTemp} water and ${profile.spinSpeed} spin in your ${loaderLabel}. ${agitationHint} ${meshTip}`
}

export default function LaundryTab() {
  const {
    user,
    wardrobe,
    setWardrobeItemsStatus,
    washAllDirtyWardrobeItems,
    setRequestedTab,
    showToast,
  } = useApp()

  const storageKey = `tailor_laundry_prefs_${user.id}`

  const [view, setView] = useState<LaundryView>("status")
  const [hampers, setHampers] = useState<Hamper[]>(DEFAULT_HAMPERS)
  const [quickLoads, setQuickLoads] = useState<CustomQuickLoad[]>([])
  const [routineEnabled, setRoutineEnabled] = useState(true)
  const [openAction, setOpenAction] = useState<"hamper" | "quick" | null>(null)
  const [hamperName, setHamperName] = useState("")
  const [hamperSorting, setHamperSorting] = useState(
    "Lights and colors together",
  )
  const [quickOccasion, setQuickOccasion] = useState("")
  const [quickCount, setQuickCount] = useState("1")
  const [quickDeadline, setQuickDeadline] = useState("Tonight")
  const [machineProfile, setMachineProfile] = useState<LaundryMachineProfile>(
    DEFAULT_MACHINE_PROFILE,
  )

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) {
        setHampers(DEFAULT_HAMPERS)
        setQuickLoads([])
        setMachineProfile(DEFAULT_MACHINE_PROFILE)
        setRoutineEnabled(true)
        return
      }
      const parsed = JSON.parse(raw) as {
        hampers?: Hamper[]
        quickLoads?: CustomQuickLoad[]
        machineProfile?: LaundryMachineProfile
        routineEnabled?: boolean
      }
      setHampers(
        Array.isArray(parsed.hampers) && parsed.hampers.length > 0
          ? parsed.hampers
          : DEFAULT_HAMPERS,
      )
      setQuickLoads(Array.isArray(parsed.quickLoads) ? parsed.quickLoads : [])
      setMachineProfile(parsed.machineProfile || DEFAULT_MACHINE_PROFILE)
      setRoutineEnabled(parsed.routineEnabled ?? true)
    } catch {
      setHampers(DEFAULT_HAMPERS)
      setQuickLoads([])
      setMachineProfile(DEFAULT_MACHINE_PROFILE)
      setRoutineEnabled(true)
    }
  }, [storageKey])

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ hampers, quickLoads, machineProfile, routineEnabled }),
      )
    } catch { }
  }, [storageKey, hampers, quickLoads, machineProfile, routineEnabled])

  const cleanCount = wardrobe.filter(
    (i) => i.status !== "dirty" && i.status !== "washing",
  ).length
  const queuedClosetItems = useMemo(
    () =>
      wardrobe.filter((i) => i.status === "dirty" || i.status === "washing"),
    [wardrobe],
  )
  const quickDirtyCount = quickLoads
    .filter((q) => q.state !== "clean")
    .reduce((sum, q) => sum + q.count, 0)
  const totalQueuedCount = queuedClosetItems.length + quickDirtyCount

  const closetGroups = useMemo(() => {
    const washable = wardrobe.filter(
      (i) => i.category !== "Shoes" && i.category !== "Accessories",
    )
    const delicates = washable.filter((i) => isDelicateGarment(i))
    const delicateIds = new Set(delicates.map((i) => i.id))
    const everydayTops = washable.filter(
      (i) =>
        !delicateIds.has(i.id) &&
        (i.category === "Tops" || i.category === "Full Body"),
    )
    const bottoms = washable.filter(
      (i) => !delicateIds.has(i.id) && i.category === "Bottoms",
    )
    const outerwear = washable.filter(
      (i) => !delicateIds.has(i.id) && i.category === "Outerwear",
    )

    const rawGroups = [
      {
        id: "everyday",
        label: "Everyday cottons & tees",
        detail: "Cold wash · tumble low",
        icon: "👕",
        items: everydayTops,
      },
      {
        id: "delicates",
        label: "Delicates, silk & knitwear",
        detail: "Mesh bag · gentle cold · lay flat / hang dry",
        icon: "🧶",
        items: delicates,
      },
      {
        id: "bottoms",
        label: "Denim & tailored trousers",
        detail: "Cold wash inside out · hang dry",
        icon: "👖",
        items: bottoms,
      },
      {
        id: "outerwear",
        label: "Outerwear & structured layers",
        detail: "Spot refresh or gentle cycle · air dry",
        icon: "🧥",
        items: outerwear,
      },
    ].filter((g) => g.items.length > 0)

    return rawGroups.map((group) => {
      const dirtyInGroup = group.items.filter((i) => i.status === "dirty").length
      const washingInGroup = group.items.filter(
        (i) => i.status === "washing",
      ).length
      const state: LaundryState =
        washingInGroup > 0
          ? "washing"
          : dirtyInGroup > 0
            ? "dirty"
            : "clean"
      return {
        ...group,
        dirtyInGroup,
        washingInGroup,
        state,
      }
    })
  }, [wardrobe])

  const careNoteItems = useMemo(() => {
    const prioritized = [...wardrobe].sort((a, b) => {
      const aQueued = a.status === "dirty" || a.status === "washing" ? 1 : 0
      const bQueued = b.status === "dirty" || b.status === "washing" ? 1 : 0
      if (aQueued !== bQueued) return bQueued - aQueued
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
      return b.worn - a.worn
    })
    return prioritized.filter((i) => Boolean(i.careInstructions)).slice(0, 10)
  }, [wardrobe])

  const handleGroupStateChange = (
    groupLabel: string,
    items: WardrobeItem[],
    nextState: LaundryState,
  ) => {
    if (items.length === 0) return
    if (nextState === "washing") {
      const targetIds = items
        .filter((i) => i.status === "dirty" || i.status === "washing")
        .map((i) => i.id)
      const idsToUpdate =
        targetIds.length > 0 ? targetIds : items.map((i) => i.id)
      setWardrobeItemsStatus(idsToUpdate, "washing")
    } else {
      setWardrobeItemsStatus(
        items.map((i) => i.id),
        nextState,
      )
    }
    showToast(
      "Load Updated",
      `${groupLabel} marked as ${STATE_META[nextState].label}.`,
      "info",
    )
  }

  const handleWashAll = () => {
    const washedCloset = washAllDirtyWardrobeItems()
    if (quickDirtyCount > 0) {
      setQuickLoads((prev) => prev.map((q) => ({ ...q, state: "clean" })))
      if (washedCloset === 0) {
        showToast(
          "Laundry Completed!",
          `Completed ${quickDirtyCount} quick-wash item${quickDirtyCount === 1 ? "" : "s"}.`,
          "success",
        )
      }
    }
  }

  const addHamper = () => {
    if (!hamperName.trim()) return
    setHampers((current) => [
      ...current,
      { id: Date.now(), name: hamperName.trim(), sorting: hamperSorting },
    ])
    showToast("Hamper Added", `${hamperName.trim()} created.`, "success")
    setHamperName("")
    setOpenAction(null)
  }

  const addQuickLoad = () => {
    if (!quickOccasion.trim()) return
    const newCount = Math.max(1, Number.parseInt(quickCount, 10) || 1)
    setQuickLoads((current) => [
      {
        id: Date.now(),
        label: quickOccasion.trim(),
        detail: `Quick Load · needed ${quickDeadline.toLowerCase()}`,
        count: newCount,
        state: "dirty",
      },
      ...current,
    ])
    showToast(
      "Quick Load Queued",
      `Added ${newCount} item${newCount === 1 ? "" : "s"} needed for ${quickDeadline}.`,
      "info",
    )
    setQuickOccasion("")
    setQuickCount("1")
    setOpenAction(null)
  }

  return (
    <div className="pt-2 pb-4 space-y-3.5">
      {/* Header */}
      <div className="px-0.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          Garment Care &amp; Hampers
        </p>
        <h1 className="font-editorial text-[26px] font-bold text-foreground leading-tight mt-0.5">
          Laundry &amp; Care
        </h1>
        <p className="text-xs mt-0.5 text-muted-foreground leading-snug">
          Synced live with {user.name.split(" ")[0]}&apos;s {wardrobe.length}-piece closet.
        </p>
      </div>

      {/* Slim Segmented Navigation Pills */}
      <div
        role="tablist"
        aria-label="Laundry and care views"
        className="grid grid-cols-3 gap-1 rounded-2xl p-1 bg-muted/80 border border-border"
      >
        {(
          [
            ["status", "Loads"],
            ["care", "Care Tags"],
            ["routine", "Washer"],
          ] as [LaundryView, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={`min-h-[38px] py-1.5 rounded-xl text-xs font-extrabold transition-all border-2 cursor-pointer ${
              view === id
                ? "bg-card text-foreground shadow-sm border-border"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "status" && (
        <div className="space-y-3">
          {/* Action buttons */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              aria-expanded={openAction === "hamper"}
              onClick={() =>
                setOpenAction(openAction === "hamper" ? null : "hamper")
              }
              className="min-h-[42px] rounded-xl px-2 py-2 text-xs font-black leading-tight border-2 border-[#0D0F18]/20 transition-all active:scale-98 bg-pink text-white hover:brightness-110 shadow-md shadow-pink/20 cursor-pointer"
            >
              + Hamper
            </button>
            <button
              type="button"
              aria-expanded={openAction === "quick"}
              onClick={() =>
                setOpenAction(openAction === "quick" ? null : "quick")
              }
              className="min-h-[42px] rounded-xl px-2 py-2 text-xs font-black leading-tight border-2 border-[#0D0F18]/25 transition-all active:scale-98 bg-turquoise text-[#0D0F18] hover:brightness-105 shadow-md shadow-turquoise/20 cursor-pointer"
            >
              Quick Wash
            </button>
            <button
              type="button"
              onClick={handleWashAll}
              disabled={totalQueuedCount === 0}
              className="min-h-[42px] rounded-xl px-2 py-2 text-xs font-black leading-tight border-2 border-[#0D0F18]/20 transition-all active:scale-98 disabled:opacity-40 bg-green text-white hover:brightness-110 shadow-md shadow-green/20 cursor-pointer"
            >
              <span aria-hidden="true">✓ </span>Wash ({totalQueuedCount})
            </button>
          </div>

          {/* Add Hamper drawer */}
          {openAction === "hamper" && (
            <div
              className="rounded-3xl p-4 space-y-3 shadow-xl border-2 animate-in fade-in duration-150"
              style={{
                background: "var(--card)",
                borderColor: "var(--border)",
              }}
            >
              <div>
                <h2 className="text-sm font-black text-foreground">
                  New Hamper
                </h2>
                <p className="text-xs text-muted-foreground">
                  Name it and choose a sorting rule.
                </p>
              </div>
              <input
                aria-label="Hamper name"
                value={hamperName}
                onChange={(event) => setHamperName(event.target.value)}
                placeholder="e.g. Bedroom Basket"
                className="w-full min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-pink transition-colors"
              />
              <select
                aria-label="Hamper sorting rule"
                value={hamperSorting}
                onChange={(event) => setHamperSorting(event.target.value)}
                className="w-full min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-semibold outline-none bg-muted text-foreground border-2 border-border focus:border-pink transition-colors"
              >
                <option>Lights and colors together</option>
                <option>Lights only (whites &amp; pastels)</option>
                <option>Darks and heavy denim</option>
                <option>Delicates and wool knits</option>
                <option>Towels and bed linens</option>
              </select>
              <button
                type="button"
                onClick={addHamper}
                disabled={!hamperName.trim()}
                className="w-full min-h-[44px] rounded-xl py-2.5 text-xs font-black text-white bg-pink border-2 border-[#0D0F18]/20 hover:brightness-110 transition-all shadow-md shadow-pink/20 disabled:opacity-50 cursor-pointer"
              >
                Save
              </button>
            </div>
          )}

          {/* Quick load drawer */}
          {openAction === "quick" && (
            <div className="rounded-3xl p-4 space-y-3 shadow-xl border-2 border-turquoise bg-turquoise/10 animate-in fade-in duration-150">
              <div>
                <h2 className="text-sm font-black text-foreground">
                  Priority Quick Wash
                </h2>
                <p className="text-xs text-muted-foreground">
                  Need extra items clean by tonight or tomorrow?
                </p>
              </div>
              <input
                aria-label="Quick load occasion"
                value={quickOccasion}
                onChange={(event) => setQuickOccasion(event.target.value)}
                placeholder="e.g. Presentation Morning"
                className="w-full min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-semibold outline-none bg-card text-foreground border-2 border-border focus:border-turquoise transition-colors"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label="Quick load item count"
                  type="number"
                  min="1"
                  value={quickCount}
                  onChange={(event) => setQuickCount(event.target.value)}
                  placeholder="Count"
                  className="w-full min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold outline-none bg-card text-foreground border-2 border-border focus:border-turquoise transition-colors"
                />
                <select
                  aria-label="Quick load deadline"
                  value={quickDeadline}
                  onChange={(event) => setQuickDeadline(event.target.value)}
                  className="w-full min-h-[42px] rounded-xl px-3 py-2 text-xs font-semibold outline-none bg-card text-foreground border-2 border-border focus:border-turquoise transition-colors"
                >
                  <option>Tonight</option>
                  <option>Tomorrow morning</option>
                  <option>This Friday</option>
                  <option>This weekend</option>
                </select>
              </div>
              <button
                type="button"
                onClick={addQuickLoad}
                disabled={!quickOccasion.trim()}
                className="w-full min-h-[44px] rounded-xl py-2.5 text-xs font-black text-[#0D0F18] bg-turquoise border-2 border-[#0D0F18]/25 hover:brightness-105 transition-all shadow-md shadow-turquoise/20 disabled:opacity-50 cursor-pointer"
              >
                Add Load
              </button>
            </div>
          )}

          {/* Clean vs Dirty Overview Badges (Synced 1:1 with Closet & Profile) */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl p-3 border-2 border-green/50 bg-green/10 flex items-center gap-2.5">
              <p className="text-2xl font-black text-green leading-none shrink-0 tabular-nums">
                {cleanCount}
              </p>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-foreground leading-tight">
                  Clean ready
                </p>
                <p className="text-[11px] font-semibold text-muted-foreground leading-tight mt-0.5">
                  In closet
                </p>
              </div>
            </div>
            <div className="rounded-2xl p-3 border-2 border-rose/50 bg-rose/10 flex items-center gap-2.5">
              <p className="text-2xl font-black text-rose leading-none shrink-0 tabular-nums">
                {queuedClosetItems.length}
              </p>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-foreground leading-tight">
                  In hamper
                </p>
                <p className="text-[11px] font-semibold text-muted-foreground leading-tight mt-0.5">
                  Held from outfits
                </p>
              </div>
            </div>
          </div>

          {/* Live Hamper Queue (Closet Garments Sent from Today / Closet) */}
          {queuedClosetItems.length === 0 ? (
            <div className="lumina-card rounded-2xl p-3.5 flex items-center justify-between gap-3 border-green/35 bg-green/6">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-green/15 text-green flex items-center justify-center shrink-0">
                  <Check className="w-4 h-4" strokeWidth={2.5} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-foreground leading-snug">
                    Hamper is empty — all {wardrobe.length} pieces clean!
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                    Wear an outfit on Today and tap Hamper, or queue a load below.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRequestedTab("home")}
                className="min-h-[34px] px-2.5 rounded-xl text-[11px] font-bold border border-border bg-card text-foreground hover:border-turquoise shrink-0 cursor-pointer"
              >
                Today →
              </button>
            </div>
          ) : (
            <div className="lumina-card rounded-2xl p-3 space-y-2.5 border-rose/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-rose inline-flex items-center gap-1.5">
                  <WashingMachine className="w-3.5 h-3.5" />
                  Hamper Queue ({queuedClosetItems.length})
                </span>
                <button
                  type="button"
                  onClick={handleWashAll}
                  className="min-h-[28px] px-2.5 rounded-full text-[11px] font-bold bg-green text-white hover:brightness-110 cursor-pointer"
                >
                  Mark All Clean
                </button>
              </div>

              <div className="divide-y divide-border">
                {queuedClosetItems.map((item) => {
                  const status: LaundryState =
                    item.status === "washing" ? "washing" : "dirty"
                  return (
                    <div
                      key={item.id}
                      className="py-2 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.imageData ? (
                          <img
                            src={item.imageData}
                            alt={item.name}
                            className="w-10 h-10 rounded-xl object-contain bg-muted p-1 border border-border shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-muted border border-border flex items-center justify-center text-base shrink-0">
                            {getGarmentEmoji(item.category, item.name)}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-foreground truncate">
                            {item.name}
                          </p>
                          <p className="text-[10.5px] text-muted-foreground truncate">
                            {item.careInstructions || "Cold gentle wash"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-pressed={status === "washing"}
                          onClick={() =>
                            setWardrobeItemsStatus(
                              [item.id],
                              status === "washing" ? "dirty" : "washing",
                            )
                          }
                          className={`min-h-[30px] px-2 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                            status === "washing"
                              ? "bg-turquoise text-[#0D0F18] border-[#0D0F18]/20"
                              : "bg-muted text-foreground border-border hover:border-turquoise"
                          }`}
                        >
                          {status === "washing" ? "Washing" : "Wash"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWardrobeItemsStatus([item.id], "clean")
                            showToast(
                              "Returned to Closet",
                              `${item.name} is clean and ready to wear.`,
                              "success",
                            )
                          }}
                          className="min-h-[30px] px-2 rounded-lg text-[10.5px] font-bold bg-green/14 text-green border border-green/35 hover:bg-green/22 cursor-pointer"
                        >
                          Clean
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Custom Priority Quick Loads (if added) */}
          {quickLoads.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-turquoise inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                Priority Quick Loads
              </span>
              {quickLoads.map((q) => {
                const meta = STATE_META[q.state]
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl p-3 space-y-2 border-2 border-turquoise/40 bg-card"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-foreground">
                          ⚡ {q.label}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {q.count} item{q.count === 1 ? "" : "s"} · {q.detail}
                        </p>
                      </div>
                      <span className={`text-xs font-black ${meta.textClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label={`Set status for ${q.label}`}
                      className="grid grid-cols-3 gap-2"
                    >
                      {(["dirty", "washing", "clean"] as LaundryState[]).map(
                        (st) => {
                          const stateStyle = STATE_META[st]
                          const isCurrent = q.state === st
                          return (
                            <button
                              key={st}
                              type="button"
                              aria-pressed={isCurrent}
                              onClick={() =>
                                setQuickLoads((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id
                                      ? { ...item, state: st }
                                      : item,
                                  ),
                                )
                              }
                              className={`min-h-[34px] py-1.5 rounded-xl text-xs font-extrabold transition-all border-2 cursor-pointer ${
                                isCurrent
                                  ? `${stateStyle.bgClass} ${
                                      st === "washing"
                                        ? "text-[#0D0F18] border-[#0D0F18]/25"
                                        : "text-white border-[#0D0F18]/20 dark:border-white/25"
                                    }`
                                  : "bg-muted text-foreground border-border hover:border-turquoise"
                              }`}
                            >
                              {stateStyle.label}
                            </button>
                          )
                        },
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Hampers List */}
          <div
            className="rounded-2xl p-3 space-y-2 border-2"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Hampers
              </span>
              <span className="text-xs text-muted-foreground font-extrabold">
                {hampers.length} active
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {hampers.map((hamper) => (
                <div
                  key={hamper.id}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 border-2 border-border bg-muted"
                >
                  <span aria-hidden="true" className="text-base leading-none">
                    🧺
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-foreground leading-snug">
                      {hamper.name}
                    </p>
                    <p className="text-xs font-medium text-muted-foreground leading-snug">
                      {hamper.sorting}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Closet Care Loads List */}
          <div className="space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-foreground block">
              Closet Loads by Care Type
            </span>
            <div className="grid grid-cols-1 gap-2.5">
              {closetGroups.map((group) => {
                const meta = STATE_META[group.state]
                const queuedInGroup = group.dirtyInGroup + group.washingInGroup
                return (
                  <div
                    key={group.id}
                    className="rounded-2xl p-3 space-y-2.5 border-2 shadow-sm border-border bg-card"
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        aria-hidden="true"
                        className="w-9 h-9 rounded-xl border-2 border-border flex items-center justify-center text-base shrink-0 bg-muted"
                      >
                        {group.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-extrabold text-foreground leading-snug">
                          {group.label}
                        </p>
                        <p className="text-xs font-medium text-muted-foreground leading-snug">
                          {group.items.length} piece
                          {group.items.length === 1 ? "" : "s"}
                          {queuedInGroup > 0
                            ? ` (${queuedInGroup} queued)`
                            : " (all clean)"}{" "}
                          · {group.detail}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-black shrink-0 ${meta.textClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label={`Set status for ${group.label}`}
                      className="grid grid-cols-3 gap-2"
                    >
                      {(["dirty", "washing", "clean"] as LaundryState[]).map(
                        (state) => {
                          const stateStyle = STATE_META[state]
                          const isCurrent = group.state === state
                          return (
                            <button
                              key={state}
                              type="button"
                              aria-pressed={isCurrent}
                              onClick={() =>
                                handleGroupStateChange(
                                  group.label,
                                  group.items,
                                  state,
                                )
                              }
                              className={`min-h-[38px] py-2 rounded-xl text-xs font-extrabold transition-all border-2 cursor-pointer ${
                                isCurrent
                                  ? `${stateStyle.bgClass} ${
                                      state === "washing"
                                        ? "text-[#0D0F18] border-[#0D0F18]/25"
                                        : "text-white border-[#0D0F18]/20 dark:border-white/25"
                                    } shadow-md`
                                  : "bg-muted text-foreground border-border hover:border-turquoise"
                              }`}
                            >
                              {stateStyle.label}
                            </button>
                          )
                        },
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Care Guide & Authentic ISO Symbol Decoder */}
      {view === "care" && (
        <div className="space-y-4">
          <div className="rounded-3xl p-4 border-2 border-turquoise/50 bg-turquoise/10">
            <p className="text-xs font-extrabold text-foreground">
              Care Tag Symbol Guide
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Standard textile care icons translated into plain English:
            </p>

            <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 mt-3">
              {LAUNDRY_SYMBOLS.map((sym) => (
                <div
                  key={sym.id}
                  className="p-3 rounded-2xl bg-card border-2 border-border space-y-1.5 shadow-2xs"
                >
                  <div className="w-11 h-10 rounded-xl bg-muted border-2 border-border flex items-center justify-center text-dark-teal dark:text-turquoise">
                    <IsoCareSymbolIcon id={sym.id} />
                  </div>
                  <p className="text-xs min-[380px]:text-[13px] font-extrabold text-foreground leading-snug">
                    {sym.label}
                  </p>
                  <p className="text-xs text-muted-foreground leading-snug">
                    {sym.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
              Closet Garment Care Notes
            </span>
            <span className="text-[11px] font-semibold text-muted-foreground">
              From {user.name.split(" ")[0]}&apos;s closet
            </span>
          </div>

          <div className="space-y-2.5">
            {careNoteItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-2xl p-3 border-2 border-border bg-card"
              >
                {item.imageData ? (
                  <img
                    src={item.imageData}
                    alt={item.name}
                    className="w-11 h-11 rounded-xl object-contain bg-muted p-1 border border-border shrink-0"
                  />
                ) : (
                  <span
                    className="w-11 h-11 rounded-xl bg-muted border border-border flex items-center justify-center text-xl shrink-0"
                    aria-hidden="true"
                  >
                    {getGarmentEmoji(item.category, item.name)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-foreground truncate">
                      {item.name}
                    </p>
                    {item.material && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground shrink-0 max-w-[9rem] truncate">
                        {item.material}
                      </span>
                    )}
                  </div>
                  <p className="text-xs mt-0.5 leading-relaxed text-muted-foreground">
                    {item.careInstructions}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Routine & Machine Setup */}
      {view === "routine" && (
        <div className="space-y-4">
          <div
            className="rounded-3xl p-4 border-2 space-y-4"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="text-xl">
                ⚙️
              </span>
              <div>
                <h2 className="text-sm font-black text-foreground">
                  Your Washing Machine
                </h2>
                <p className="text-xs text-muted-foreground">
                  Set your machine details for safer wash tips
                </p>
              </div>
            </div>

            {/* Washer Type */}
            <div className="space-y-1.5">
              <span
                id="washer-drum-label"
                className="text-xs font-extrabold uppercase tracking-wider text-foreground block"
              >
                Washer Style
              </span>
              <div
                role="group"
                aria-labelledby="washer-drum-label"
                className="grid grid-cols-1 gap-2"
              >
                {(
                  [
                    {
                      id: "front",
                      label: "Front Loader",
                      hint: "Gentle tumbling",
                    },
                    {
                      id: "top_impeller",
                      label: "Top Loader (Impeller)",
                      hint: "No center post",
                    },
                    {
                      id: "top_agitator",
                      label: "Top Loader (Agitator)",
                      hint: "Center post",
                    },
                  ] as const
                ).map((opt) => {
                  const selected = machineProfile.loaderType === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setMachineProfile((prev) => ({
                          ...prev,
                          loaderType: opt.id,
                        }))
                      }
                      className={`w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-2xl border-2 transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        selected
                          ? "bg-pink/15 border-pink text-foreground font-extrabold"
                          : "bg-muted border-border text-foreground hover:border-turquoise"
                      }`}
                    >
                      <span className="text-xs font-extrabold">
                        {opt.label}
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground shrink-0">
                        {opt.hint}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Water Temp & Spin Speed */}
            <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span
                  id="water-temp-label"
                  className="text-xs font-extrabold uppercase tracking-wider text-foreground block"
                >
                  Water Temp
                </span>
                <div
                  role="group"
                  aria-labelledby="water-temp-label"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {(["cold", "cool", "warm"] as const).map((temp) => (
                    <button
                      key={temp}
                      type="button"
                      aria-pressed={machineProfile.waterTemp === temp}
                      onClick={() =>
                        setMachineProfile((prev) => ({
                          ...prev,
                          waterTemp: temp,
                        }))
                      }
                      className={`min-h-[40px] py-2 rounded-xl text-xs font-extrabold capitalize border-2 transition-all cursor-pointer ${
                        machineProfile.waterTemp === temp
                          ? "bg-turquoise text-[#0D0F18] border-[#0D0F18]/25 shadow-sm"
                          : "bg-muted text-foreground border-border hover:border-turquoise"
                      }`}
                    >
                      {temp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span
                  id="spin-speed-label"
                  className="text-xs font-extrabold uppercase tracking-wider text-foreground block"
                >
                  Spin Speed
                </span>
                <div
                  role="group"
                  aria-labelledby="spin-speed-label"
                  className="grid grid-cols-3 gap-1.5"
                >
                  {(["low", "medium", "high"] as const).map((spin) => (
                    <button
                      key={spin}
                      type="button"
                      aria-pressed={machineProfile.spinSpeed === spin}
                      onClick={() =>
                        setMachineProfile((prev) => ({
                          ...prev,
                          spinSpeed: spin,
                        }))
                      }
                      className={`min-h-[40px] py-2 rounded-xl text-xs font-extrabold capitalize border-2 transition-all cursor-pointer ${
                        machineProfile.spinSpeed === spin
                          ? "bg-turquoise text-[#0D0F18] border-[#0D0F18]/25 shadow-sm"
                          : "bg-muted text-foreground border-border hover:border-turquoise"
                      }`}
                    >
                      {spin === "medium" ? "Med" : spin}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Delicate Mesh Bag Toggle */}
            <div className="flex items-center justify-between pt-1">
              <div className="pr-2">
                <p
                  id="mesh-bag-label"
                  className="text-xs font-extrabold text-foreground"
                >
                  Use Delicate Mesh Bags
                </p>
                <p className="text-xs text-muted-foreground">
                  Protects knits and delicate fabrics
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-labelledby="mesh-bag-label"
                aria-checked={machineProfile.delicateMeshBag}
                onClick={() =>
                  setMachineProfile((prev) => ({
                    ...prev,
                    delicateMeshBag: !prev.delicateMeshBag,
                  }))
                }
                className={`w-12 h-7 rounded-full p-0.5 border-2 transition-colors shrink-0 cursor-pointer ${
                  machineProfile.delicateMeshBag
                    ? "bg-green border-green"
                    : "bg-muted border-foreground/40"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    machineProfile.delicateMeshBag
                      ? "translate-x-5"
                      : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Custom Notes */}
            <div className="space-y-1">
              <label
                htmlFor="laundry-machine-quirks"
                className="text-xs font-extrabold uppercase tracking-wider text-foreground block"
              >
                Machine Notes
              </label>
              <textarea
                id="laundry-machine-quirks"
                value={machineProfile.notes}
                onChange={(e) =>
                  setMachineProfile((prev) => ({
                    ...prev,
                    notes: e.target.value,
                  }))
                }
                rows={2}
                className="w-full rounded-2xl p-3 text-xs font-medium outline-none resize-none bg-muted text-foreground border-2 border-border focus:border-turquoise transition-colors"
              />
            </div>

            {/* Machine Advice Banner */}
            <div className="rounded-2xl p-3 border-2 border-turquoise/50 bg-turquoise/10 space-y-1">
              <p className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                <span aria-hidden="true">✦ </span>Care Tip
              </p>
              <p className="text-xs text-foreground leading-relaxed">
                {getLaundryRoutineAdvice(queuedClosetItems.length, machineProfile)}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                showToast(
                  "Washer Profile Saved",
                  `Updated settings for ${machineProfile.loaderType.replace("_", " ")} (${machineProfile.waterTemp} wash).`,
                  "success",
                )
              }
              className="w-full min-h-[46px] py-2.5 rounded-xl text-sm font-black bg-turquoise text-[#0D0F18] border-2 border-[#0D0F18]/25 hover:brightness-105 transition-all shadow-sm cursor-pointer"
            >
              Save Settings
            </button>
          </div>

          {/* Sunday Reset Notification Schedule */}
          <div
            className="rounded-3xl p-4 border-2 space-y-3"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p
                  id="sunday-reset-label"
                  className="text-xs font-extrabold uppercase tracking-widest text-gold"
                >
                  Sunday Reset
                </p>
                <p className="text-lg font-black text-foreground mt-0.5">
                  6:00 PM Weekly
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-labelledby="sunday-reset-label"
                aria-checked={routineEnabled}
                onClick={() => {
                  setRoutineEnabled((enabled) => !enabled)
                  showToast(
                    "Reminder Updated",
                    `Sunday wash routine ${
                      !routineEnabled ? "enabled" : "disabled"
                    }.`,
                    "info",
                  )
                }}
                className={`w-12 h-7 rounded-full p-0.5 border-2 transition-colors shrink-0 cursor-pointer ${
                  routineEnabled
                    ? "bg-green border-green"
                    : "bg-muted border-foreground/40"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`block w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    routineEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
            <p className="text-xs text-muted-foreground leading-snug">
              Batches weekly loads so outfits stay clean and ready.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
