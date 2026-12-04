import { useMemo, useState } from "react"
import { Check, Palette, X } from "lucide-react"
import {
  APPAREL_COLOR_CHART,
  APPAREL_COLOR_FAMILIES,
  swatchTextTone,
  type ApparelColorFamily,
} from "../lib/apparelColorChart"

interface ClosetColorPickerProps {
  selectedIds: string[]
  onChange: (ids: string[]) => void
  open: boolean
  matchCount?: number
  totalCount?: number
}

/** Expandable swatch panel for Closet Pieces — pair with the toolbar Color chip. */
export default function ClosetColorPicker({
  selectedIds,
  onChange,
  open,
  matchCount,
  totalCount,
}: ClosetColorPickerProps) {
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

  if (!open) return null

  return (
    <div
      id="closet-color-picker-panel"
      className="rounded-2xl border-2 border-turquoise/40 bg-card shadow-sm overflow-hidden"
    >
      <div className="px-3 pt-3 pb-2 space-y-2 border-b border-border bg-turquoise/8">
        <div className="flex items-start gap-2">
          <Palette className="w-4 h-4 text-turquoise mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black text-foreground leading-tight">
              Filter pieces by color
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
              Multi-select apparel blanks. Matches HEX when possible, otherwise
              color name / garment label.
              {selected.length > 0 &&
                typeof matchCount === "number" &&
                typeof totalCount === "number" && (
                  <>
                    {" "}
                    Showing{" "}
                    <span className="font-bold text-foreground">
                      {matchCount}
                    </span>{" "}
                    of {totalCount}.
                  </>
                )}
            </p>
          </div>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              aria-label="Clear color filter"
              className="min-h-[32px] px-2.5 rounded-full text-[11px] font-bold border border-border bg-muted/70 text-foreground hover:border-pink/50 cursor-pointer shrink-0"
            >
              Clear
            </button>
          )}
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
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
      </div>

      <div className="p-2.5 space-y-2.5">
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
                    : "bg-muted/50 border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {f}
              </button>
            )
          })}
        </div>

        <div
          className="closet-color-picker-grid max-h-48 overflow-y-auto pr-1"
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
                data-color-name={swatch.name}
                data-hex={swatch.hex}
                onClick={() => toggle(swatch.id)}
                className={`relative min-h-[54px] rounded-xl border-2 overflow-hidden text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink focus-visible:ring-offset-1 focus-visible:ring-offset-background ${
                  active
                    ? "border-pink shadow-sm scale-[1.02]"
                    : tone === "dark"
                      ? "border-foreground/20 hover:border-turquoise/60"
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
    </div>
  )
}
