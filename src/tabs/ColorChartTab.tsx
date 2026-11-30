import { useMemo, useState } from "react"
import { ArrowLeft, Check, Copy, Palette, Search } from "lucide-react"
import {
  APPAREL_COLOR_CHART,
  APPAREL_COLOR_FAMILIES,
  swatchTextTone,
  type ApparelColorFamily,
  type ApparelColorSwatch,
} from "../lib/apparelColorChart"
import { useApp } from "../context/AppContext"

interface ColorChartTabProps {
  onBack: () => void
}

export default function ColorChartTab({ onBack }: ColorChartTabProps) {
  const { showToast } = useApp()
  const [selectedId, setSelectedId] = useState(APPAREL_COLOR_CHART[0]?.id ?? "")
  const [familyFilter, setFamilyFilter] = useState<ApparelColorFamily | "All">(
    "All",
  )
  const [query, setQuery] = useState("")

  const selected =
    APPAREL_COLOR_CHART.find((c) => c.id === selectedId) ??
    APPAREL_COLOR_CHART[0]

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return APPAREL_COLOR_CHART.filter((c) => {
      if (familyFilter !== "All" && c.family !== familyFilter) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        c.hex.toLowerCase().includes(q) ||
        c.family.toLowerCase().includes(q)
      )
    })
  }, [familyFilter, query])

  const byFamily = useMemo(() => {
    const map = new Map<ApparelColorFamily, ApparelColorSwatch[]>()
    for (const family of APPAREL_COLOR_FAMILIES) map.set(family, [])
    for (const swatch of filtered) {
      map.get(swatch.family)?.push(swatch)
    }
    return APPAREL_COLOR_FAMILIES.filter(
      (family) => (map.get(family)?.length ?? 0) > 0,
    ).map((family) => ({
      family,
      colors: map.get(family) ?? [],
    }))
  }, [filtered])

  const copyHex = async () => {
    if (!selected) return
    try {
      await navigator.clipboard.writeText(selected.hex)
      showToast("HEX copied", `${selected.name} · ${selected.hex}`, "success")
    } catch {
      showToast("Copy unavailable", selected.hex, "warning")
    }
  }

  return (
    <div className="pt-1 pb-4 space-y-3">
      <div className="flex items-start gap-2 px-0.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Closet"
          className="mt-1 w-9 h-9 rounded-full border border-border bg-card/85 text-foreground inline-flex items-center justify-center hover:border-turquoise/60 active:scale-95 cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={2} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Apparel blank reference
          </p>
          <h1 className="font-editorial text-[26px] font-bold text-foreground leading-tight mt-0.5">
            Color chart
          </h1>
          <p className="text-xs mt-0.5 text-muted-foreground leading-relaxed">
            Named Comfort Colors–style swatches with HEX — a practical closet
            reference, not a full brand catalog.
          </p>
        </div>
      </div>

      {selected && (
        <div
          className="rounded-3xl border-2 border-border bg-card shadow-sm overflow-hidden"
          aria-live="polite"
        >
          <div
            className="h-20 sm:h-24 relative"
            style={{ backgroundColor: selected.hex }}
            data-color-name={selected.name}
            data-hex={selected.hex}
          >
            <div
              className={`absolute inset-0 flex items-end p-3.5 ${
                swatchTextTone(selected.hex) === "light"
                  ? "text-white"
                  : "text-[#0F172A]"
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-black leading-tight truncate">
                  {selected.name}
                </p>
                <p className="text-[11px] font-semibold opacity-90 tabular-nums">
                  {selected.hex.toUpperCase()} · {selected.family}
                </p>
              </div>
            </div>
          </div>
          <div className="p-3 flex items-center gap-2">
            <button
              type="button"
              onClick={copyHex}
              className="flex-1 min-h-[40px] rounded-xl text-xs font-bold border border-border bg-muted/70 text-foreground inline-flex items-center justify-center gap-1.5 hover:border-turquoise/50 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-turquoise" />
              Copy HEX
            </button>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
              {APPAREL_COLOR_CHART.length} swatches
            </span>
          </div>
        </div>
      )}

      <div className="relative">
        <Search
          className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or HEX…"
          aria-label="Search color chart"
          className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border-2 border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-turquoise/60"
        />
      </div>

      <div
        role="tablist"
        aria-label="Color family filter"
        className="flex gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5 scrollbar-none"
      >
        {(["All", ...APPAREL_COLOR_FAMILIES] as const).map((family) => {
          const active = familyFilter === family
          return (
            <button
              key={family}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFamilyFilter(family)}
              className={`shrink-0 min-h-[34px] px-3 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                active
                  ? "bg-turquoise/15 border-turquoise/45 text-turquoise"
                  : "bg-muted/60 border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {family}
            </button>
          )
        })}
      </div>

      {byFamily.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-border bg-card/60 p-6 text-center space-y-1">
          <Palette className="w-5 h-5 text-muted-foreground mx-auto" />
          <p className="text-sm font-bold text-foreground">No matching swatches</p>
          <p className="text-xs text-muted-foreground">
            Try another family or clear the search.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {byFamily.map(({ family, colors }) => (
            <section key={family} className="space-y-2" aria-labelledby={`family-${family}`}>
              <div className="flex items-center justify-between px-0.5">
                <h2
                  id={`family-${family}`}
                  className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  {family}
                </h2>
                <span className="text-[10px] font-semibold text-muted-foreground">
                  {colors.length}
                </span>
              </div>

              <div
                className="color-chart-grid"
                role="radiogroup"
                aria-label={`${family} apparel colors`}
              >
                {colors.map((swatch) => {
                  const active = selectedId === swatch.id
                  const tone = swatchTextTone(swatch.hex)
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={`${swatch.name}, ${swatch.hex}`}
                      data-color-name={swatch.name}
                      data-hex={swatch.hex}
                      onClick={() => setSelectedId(swatch.id)}
                      className={`color-chart-swatch group relative min-h-[72px] rounded-2xl border-2 overflow-hidden text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                        active
                          ? "border-pink shadow-md scale-[1.02]"
                          : "border-border hover:border-turquoise/50"
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      <span
                        className={`absolute inset-x-0 bottom-0 p-2 pt-5 bg-gradient-to-t ${
                          tone === "light"
                            ? "from-black/55 to-transparent text-white"
                            : "from-white/75 to-transparent text-[#0F172A]"
                        }`}
                      >
                        <span className="block text-[11px] font-black leading-tight truncate">
                          {swatch.name}
                        </span>
                        <span className="block text-[10px] font-semibold tabular-nums opacity-90">
                          {swatch.hex.toUpperCase()}
                        </span>
                      </span>
                      {active && (
                        <span
                          className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center ${
                            tone === "light"
                              ? "bg-white text-pink"
                              : "bg-[#0F172A] text-white"
                          }`}
                          aria-hidden="true"
                        >
                          <Check className="w-3 h-3" strokeWidth={2.6} />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <p className="text-[10px] text-muted-foreground leading-relaxed px-0.5">
        Reference only — dye lots vary by mill and season. Use names + HEX as a
        closet labeling aid when tagging pieces.
      </p>
    </div>
  )
}
