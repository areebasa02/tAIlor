import { useMemo, useState } from "react"
import { Check, ChevronDown, Palette, X } from "lucide-react"
import {
  APPAREL_COLOR_CHART,
  APPAREL_COLOR_FAMILIES,
  swatchTextTone,
  type ApparelColorFamily,
  type ApparelColorSwatch,
} from "../lib/apparelColorChart"

interface ClosetColorPickerProps {
  selectedIds: string[]
  onChange: (ids: string[]) => void
  matchCount?: number
  totalCount?: number
}

export default function ClosetColorPicker({
  selectedIds,
  onChange,
  matchCount,
  totalCount,
}: ClosetColorPickerProps) {
  const [open, setOpen] = useState(false)
  const [family, setFamily] = useState<ApparelColorFamily | "All">("All")

  const selected = useMemo(() => {
    const set = new Set(selectedIds)
    return APPAREL_COLOR_CHART.filter((c) => set.has(c.id))
  }, [selectedIds])

  const visible = useMemo(() => {
    if (family === "All") return APPAREL_COLOR_CHART
    return APPAREL_COLOR_CHART.filter((c) => c.family === family)
  }, [family])

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  const clear = () => onChange([])

  return (
    <div className="rounded-2xl border border-border bg-card/90 overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 p-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="closet-color-picker-panel"
          className="flex-1 min-w-0 min-h-[40px] rounded-xl px-2.5 text-left inline-flex items-center gap-2.5 hover:bg-muted/60 transition-colors cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-lg border border-border overflow-hidden grid grid-cols-2 grid-rows-2 shrink-0"
          >
            {(selected.length > 0
              ? selected.slice(0, 4)
              : ([
                  APPAREL_COLOR_CHART[11],
                  APPAREL_COLOR_CHART[16],
                  APPAREL_COLOR_CHART[35],
                  APPAREL_COLOR_CHART[42],
                ].filter(Boolean) as ApparelColorSwatch[])
            ).map((s, i) => (
              <span key={`${s.id}-${i}`} style={{ background: s.hex }} />
            ))}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-turquoise">
              Color filter
            </span>
            <span className="block text-[12px] font-bold text-foreground leading-tight truncate">
              {selected.length === 0
                ? "Pick apparel swatches to filter pieces"
                : `${selected.length} color${selected.length === 1 ? "" : "s"} selected`}
            </span>
            {selected.length > 0 &&
              typeof matchCount === "number" &&
              typeof totalCount === "number" && (
                <span className="block text-[10px] text-muted-foreground mt-0.5">
                  Showing {matchCount} of {totalCount} pieces (best-effort match)
                </span>
              )}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {selected.length > 0 && (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear color filter"
            className="min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold border border-border bg-muted/60 text-foreground hover:border-pink/50 cursor-pointer shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      {selected.length > 0 && (
        <div className="px-2.5 pb-2 flex flex-wrap gap-1.5">
          {selected.map((swatch) => (
            <button
              key={`sel-${swatch.id}`}
              type="button"
              onClick={() => toggle(swatch.id)}
              aria-label={`Remove ${swatch.name} filter`}
              data-color-name={swatch.name}
              data-hex={swatch.hex}
              className="inline-flex items-center gap-1.5 min-h-[28px] pl-1 pr-1.5 rounded-full border border-pink/40 bg-pink/10 text-[10px] font-bold text-foreground cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-full border border-black/15"
                style={{ background: swatch.hex }}
              />
              <span>{swatch.name}</span>
              <X className="w-3 h-3 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}

      {open && (
        <div
          id="closet-color-picker-panel"
          className="border-t border-border p-2.5 space-y-2.5 bg-muted/20"
        >
          <div className="flex items-start gap-2 px-0.5">
            <Palette className="w-3.5 h-3.5 text-turquoise mt-0.5 shrink-0" />
            <p className="text-[11px] text-muted-foreground leading-snug">
              Multi-select Comfort Colors–style blanks. Pieces match by HEX when
              possible, otherwise by color name / garment label.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter swatches by family"
            className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none"
          >
            {(["All", ...APPAREL_COLOR_FAMILIES] as const).map((f) => {
              const active = family === f
              return (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFamily(f)}
                  className={`shrink-0 min-h-[30px] px-2.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                    active
                      ? "bg-turquoise/15 border-turquoise/45 text-turquoise"
                      : "bg-card border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              )
            })}
          </div>

          <div
            className="closet-color-picker-grid"
            role="group"
            aria-label="Apparel color swatches"
          >
            {visible.map((swatch) => {
              const active = selectedIds.includes(swatch.id)
              const tone = swatchTextTone(swatch.hex)
              return (
                <button
                  key={swatch.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${swatch.name}, ${swatch.hex}${active ? ", selected" : ""}`}
                  data-color-name={swatch.name}
                  data-hex={swatch.hex}
                  onClick={() => toggle(swatch.id)}
                  className={`relative min-h-[56px] rounded-xl border-2 overflow-hidden text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink focus-visible:ring-offset-1 focus-visible:ring-offset-background ${
                    active
                      ? "border-pink shadow-sm scale-[1.02]"
                      : "border-border hover:border-turquoise/50"
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                >
                  <span
                    className={`absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t ${
                      tone === "light"
                        ? "from-black/55 to-transparent text-white"
                        : "from-white/75 to-transparent text-[#0F172A]"
                    }`}
                  >
                    <span className="block text-[9.5px] font-black leading-tight truncate">
                      {swatch.name}
                    </span>
                    <span className="block text-[9px] font-semibold tabular-nums opacity-90">
                      {swatch.hex.toUpperCase()}
                    </span>
                  </span>
                  {active && (
                    <span
                      className={`absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center ${
                        tone === "light"
                          ? "bg-white text-pink"
                          : "bg-[#0F172A] text-white"
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="w-2.5 h-2.5" strokeWidth={2.8} />
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
