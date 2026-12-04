import { useMemo, useState } from "react"
import { ArrowLeft, Check, Copy, Palette, Search } from "lucide-react"
import {
  APPAREL_COLOR_CHART,
  APPAREL_COLOR_FAMILIES,
  APPAREL_SEASON_COMBOS,
  APPAREL_SEASONS,
  resolveComboSwatches,
  swatchTextTone,
  type ApparelColorFamily,
  type ApparelColorSwatch,
  type ApparelSeason,
} from "../lib/apparelColorChart"
import { useApp } from "../context/AppContext"

interface ColorChartTabProps {
  onBack: () => void
}

type ChartPanel = "seasons" | "swatches"

export default function ColorChartTab({ onBack }: ColorChartTabProps) {
  const { showToast } = useApp()
  const [selectedId, setSelectedId] = useState(APPAREL_COLOR_CHART[0]?.id ?? "")
  const [familyFilter, setFamilyFilter] = useState<ApparelColorFamily | "All">(
    "All",
  )
  const [query, setQuery] = useState("")
  const [panel, setPanel] = useState<ChartPanel>("seasons")
  const [seasonFilter, setSeasonFilter] = useState<ApparelSeason | "All">(
    "All",
  )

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

  const seasonGroups = useMemo(() => {
    const combos =
      seasonFilter === "All"
        ? APPAREL_SEASON_COMBOS
        : APPAREL_SEASON_COMBOS.filter((c) => c.season === seasonFilter)
    return APPAREL_SEASONS.filter((season) =>
      combos.some((c) => c.season === season),
    ).map((season) => ({
      season,
      combos: combos.filter((c) => c.season === season),
    }))
  }, [seasonFilter])

  const copyHex = async () => {
    if (!selected) return
    try {
      await navigator.clipboard.writeText(selected.hex)
      showToast("HEX copied", `${selected.name} · ${selected.hex}`, "success")
    } catch {
      showToast("Copy unavailable", selected.hex, "warning")
    }
  }

  const selectSwatch = (id: string) => {
    setSelectedId(id)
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
            Named Comfort Colors–style swatches with HEX, plus seasonal combo
            ideas for closet pairing.
          </p>
        </div>
      </div>

      {selected && (
        <div
          className="rounded-3xl border-2 border-border bg-card shadow-sm overflow-hidden"
          aria-live="polite"
        >
          <div
            className="h-20 sm:h-24 relative border-b border-border"
            style={{
              backgroundColor: selected.hex,
              boxShadow:
                swatchTextTone(selected.hex) === "dark"
                  ? "inset 0 0 0 1px rgba(15, 23, 42, 0.12)"
                  : undefined,
            }}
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

      <div
        role="tablist"
        aria-label="Color chart panels"
        className="grid grid-cols-2 gap-1 p-1 rounded-2xl border border-border bg-muted/80"
      >
        {(
          [
            { id: "seasons" as const, label: "Seasonal combos" },
            { id: "swatches" as const, label: "Full chart" },
          ] as const
        ).map((item) => {
          const active = panel === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPanel(item.id)}
              className={`min-h-[38px] px-2 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                active
                  ? "bg-card text-foreground shadow-sm border border-border"
                  : "text-muted-foreground border border-transparent hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {panel === "seasons" && (
        <div className="space-y-3">
          <div className="px-0.5">
            <h2 className="font-editorial text-lg font-bold text-foreground leading-tight">
              Seasonal combinations
            </h2>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
              Suggested named HEX groupings by season — tap a swatch to update
              the preview above.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Season filter"
            className="flex gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5 scrollbar-none"
          >
            {(["All", ...APPAREL_SEASONS] as const).map((season) => {
              const active = seasonFilter === season
              return (
                <button
                  key={season}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSeasonFilter(season)}
                  className={`shrink-0 min-h-[34px] px-3 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                    active
                      ? "bg-pink/12 border-pink/45 text-pink"
                      : "bg-muted/60 border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {season}
                </button>
              )
            })}
          </div>

          <div className="space-y-4">
            {seasonGroups.map(({ season, combos }) => (
              <section
                key={season}
                className="space-y-2"
                aria-labelledby={`season-${season}`}
              >
                <div className="flex items-center justify-between px-0.5">
                  <h3
                    id={`season-${season}`}
                    className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                  >
                    {season}
                  </h3>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    {combos.length} combo{combos.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {combos.map((combo) => {
                    const swatches = resolveComboSwatches(combo)
                    return (
                      <article
                        key={combo.id}
                        className="rounded-3xl border-2 border-border bg-card shadow-sm overflow-hidden"
                      >
                        <div
                          className="flex h-14 sm:h-16"
                          role="group"
                          aria-label={`${combo.name} color strip`}
                        >
                          {swatches.map((swatch) => {
                            const tone = swatchTextTone(swatch.hex)
                            const active = selectedId === swatch.id
                            return (
                              <button
                                key={`${combo.id}-${swatch.id}`}
                                type="button"
                                onClick={() => selectSwatch(swatch.id)}
                                aria-label={`${swatch.name} ${swatch.hex}`}
                                aria-pressed={active}
                                data-color-name={swatch.name}
                                data-hex={swatch.hex}
                                className={`relative flex-1 min-w-0 border-r border-black/10 last:border-r-0 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pink ${
                                  active ? "ring-2 ring-inset ring-pink" : ""
                                }`}
                                style={{ backgroundColor: swatch.hex }}
                              >
                                <span
                                  className={`absolute inset-x-0 bottom-0 px-1.5 py-1 text-[9px] font-black leading-tight truncate ${
                                    tone === "light"
                                      ? "bg-black/35 text-white"
                                      : "bg-white/70 text-[#0F172A]"
                                  }`}
                                >
                                  {swatch.name}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                        <div className="p-3 space-y-2">
                          <div>
                            <p className="text-sm font-black text-foreground leading-tight">
                              {combo.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                              {combo.note}
                            </p>
                          </div>
                          <ul className="flex flex-wrap gap-1.5">
                            {swatches.map((swatch) => (
                              <li key={`${combo.id}-chip-${swatch.id}`}>
                                <button
                                  type="button"
                                  onClick={() => selectSwatch(swatch.id)}
                                  data-color-name={swatch.name}
                                  data-hex={swatch.hex}
                                  className={`inline-flex items-center gap-1.5 min-h-[28px] pl-1 pr-2 rounded-full border text-[10px] font-bold cursor-pointer transition-all ${
                                    selectedId === swatch.id
                                      ? "border-pink/50 bg-pink/10 text-foreground"
                                      : "border-border bg-muted/50 text-muted-foreground hover:text-foreground"
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                                    style={{ backgroundColor: swatch.hex }}
                                  />
                                  <span>{swatch.name}</span>
                                  <span className="tabular-nums opacity-80">
                                    {swatch.hex.toUpperCase()}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {panel === "swatches" && (
        <div className="space-y-3">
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
              <p className="text-sm font-bold text-foreground">
                No matching swatches
              </p>
              <p className="text-xs text-muted-foreground">
                Try another family or clear the search.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {byFamily.map(({ family, colors }) => (
                <section
                  key={family}
                  className="space-y-2"
                  aria-labelledby={`family-${family}`}
                >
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
                          data-color-name={swatch.name}
                          data-hex={swatch.hex}
                          onClick={() => selectSwatch(swatch.id)}
                          className={`color-chart-swatch group relative min-h-[72px] rounded-2xl border-2 overflow-hidden text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                            active
                              ? "border-pink shadow-md scale-[1.02]"
                              : tone === "dark"
                                ? "border-foreground/20 hover:border-turquoise/60"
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
        </div>
      )}

      <p className="text-[10px] text-muted-foreground leading-relaxed px-0.5">
        Reference only — dye lots vary by mill and season. Use names + HEX as a
        closet labeling aid when tagging pieces.
      </p>
    </div>
  )
}
