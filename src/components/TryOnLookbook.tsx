import { useMemo, useState } from "react"
import {
  ArrowLeftRight,
  Check,
  Download,
  Images,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import type { TryOnHistoryItem, TryOnHistoryPiece } from "../lib/aiHost"
import { getGarmentEmoji } from "../lib/garmentCategories"
import type { WardrobeItem } from "../types"

export interface CompareLookCandidate {
  id: string
  outfitLabel: string
  imageUrl: string
  subjectMode: string
  qualityMode?: "fast" | "quality"
  items: TryOnHistoryPiece[]
  createdAt?: number
  isCurrentPreview?: boolean
}

function formatRelativeDate(ts?: number): string {
  if (!ts) return "Just now"
  const diffMs = Date.now() - ts
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 1) return "Just now"
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export async function downloadLookImage(imageUrl: string, label: string): Promise<void> {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
  const filename = `tailor-tryon-${slug || "look"}.jpg`

  if (imageUrl.startsWith("data:")) {
    const a = document.createElement("a")
    a.href = imageUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    return
  }

  try {
    const resp = await fetch(imageUrl)
    const blob = await resp.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500)
  } catch {
    window.open(imageUrl, "_blank", "noopener,noreferrer")
  }
}

export function TryOnRecentStrip({
  history,
  onSelectLook,
  onOpenLookbook,
}: {
  history: TryOnHistoryItem[]
  onSelectLook: (item: TryOnHistoryItem) => void
  onOpenLookbook: () => void
}) {
  if (history.length === 0) return null
  const recent = history.slice(0, 6)

  return (
    <div className="lumina-card rounded-[20px] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Images className="w-3.5 h-3.5 text-pink shrink-0" />
          <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground truncate">
            Recent Previews
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenLookbook}
          className="text-[11px] font-extrabold text-pink hover:underline shrink-0 cursor-pointer"
        >
          Open Lookbook ({history.length}) →
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {recent.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => onSelectLook(entry)}
            className="shrink-0 w-[84px] text-left group cursor-pointer focus:outline-none"
          >
            <div className="w-[84px] h-[108px] rounded-2xl overflow-hidden border-2 border-border group-hover:border-pink transition-colors bg-[#E8E6EC] relative shadow-xs">
              <img
                src={entry.imageUrl}
                alt={entry.outfitLabel}
                loading="lazy"
                className="w-full h-full object-cover block"
              />
              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-black/60 text-white backdrop-blur-xs">
                {formatRelativeDate(entry.createdAt)}
              </span>
            </div>
            <p className="text-[10px] font-bold text-foreground truncate mt-1 px-0.5">
              {entry.outfitLabel}
            </p>
          </button>
        ))}
      </div>
    </div>
  )
}

export function TryOnLookbookView({
  history,
  loading,
  onRefresh,
  onInspectLook,
  onComparePair,
  onBackToStudio,
}: {
  history: TryOnHistoryItem[]
  loading: boolean
  onRefresh: () => void
  onInspectLook: (item: TryOnHistoryItem) => void
  onComparePair: (lookA: CompareLookCandidate, lookB: CompareLookCandidate) => void
  onBackToStudio: () => void
}) {
  const [comparePickMode, setComparePickMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const togglePick = (item: TryOnHistoryItem) => {
    setSelectedIds((prev) => {
      if (prev.includes(item.id)) {
        return prev.filter((id) => id !== item.id)
      }
      if (prev.length >= 2) {
        return [prev[1], item.id]
      }
      const next = [...prev, item.id]
      if (next.length === 2) {
        const a = history.find((h) => h.id === next[0])
        const b = history.find((h) => h.id === next[1])
        if (a && b) {
          onComparePair(a, b)
          setComparePickMode(false)
          return []
        }
      }
      return next
    })
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="lumina-card rounded-[20px] p-3.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-sm font-black text-foreground flex items-center gap-1.5">
            <Images className="w-4 h-4 text-pink shrink-0" />
            <span>Your Try-On Lookbook</span>
          </h2>
          <p className="text-[11px] font-medium text-muted-foreground">
            {comparePickMode
              ? selectedIds.length === 0
                ? "Tap Look A, then Look B to compare side-by-side."
                : "Now tap a second look to compare."
              : `${history.length} saved preview${history.length === 1 ? "" : "s"} · tap any look to inspect, wear, or tweak.`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {history.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setComparePickMode((prev) => !prev)
                setSelectedIds([])
              }}
              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-extrabold border-2 inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                comparePickMode
                  ? "bg-turquoise text-[#0D0F18] border-[#0D0F18]/20 shadow-xs"
                  : "bg-muted text-foreground border-border hover:border-turquoise"
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{comparePickMode ? "Cancel Compare" : "Compare 2"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh Lookbook"
            className="min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-extrabold border border-border bg-muted text-foreground hover:border-turquoise inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {loading && history.length === 0 ? (
        <div className="lumina-card rounded-[20px] p-8 text-center space-y-2">
          <RefreshCw className="w-5 h-5 text-pink animate-spin mx-auto" />
          <p className="text-xs font-bold text-muted-foreground">Loading your saved previews…</p>
        </div>
      ) : history.length === 0 ? (
        <div className="lumina-card rounded-[20px] p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-pink/12 text-pink flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black text-foreground">No Saved Previews Yet</p>
            <p className="text-xs text-muted-foreground max-w-[260px] mx-auto leading-relaxed">
              Every outfit you generate in Virtual Try-On is saved here automatically so you can compare looks later.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="min-h-[42px] px-4 py-2 rounded-2xl text-xs font-black bg-pink text-white shadow-md shadow-pink/20 cursor-pointer"
          >
            ✨ Create Your First Preview
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {history.map((entry) => {
            const pickIndex = selectedIds.indexOf(entry.id)
            const isPicked = pickIndex >= 0
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => (comparePickMode ? togglePick(entry) : onInspectLook(entry))}
                className={`rounded-2xl overflow-hidden border-2 bg-card text-left transition-all shadow-sm cursor-pointer flex flex-col ${
                  isPicked
                    ? pickIndex === 0
                      ? "border-pink ring-2 ring-pink/35 scale-[0.99]"
                      : "border-turquoise ring-2 ring-turquoise/35 scale-[0.99]"
                    : "border-border hover:border-pink/70"
                }`}
              >
                <div className="relative aspect-[3/4] w-full bg-[#E8E6EC] overflow-hidden">
                  <img
                    src={entry.imageUrl}
                    alt={entry.outfitLabel}
                    loading="lazy"
                    className="w-full h-full object-cover block"
                  />
                  {comparePickMode && (
                    <span
                      className={`absolute top-2 right-2 w-7 h-7 rounded-full text-xs font-black flex items-center justify-center border-2 shadow-md ${
                        pickIndex === 0
                          ? "bg-pink text-white border-white"
                          : pickIndex === 1
                            ? "bg-turquoise text-[#0D0F18] border-white"
                            : "bg-black/55 text-white border-white/60"
                      }`}
                    >
                      {pickIndex === 0 ? "A" : pickIndex === 1 ? "B" : "+"}
                    </span>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-black/60 text-white backdrop-blur-xs">
                    {entry.qualityMode === "fast" ? "⚡ Fast" : "✨ HQ"}
                  </span>
                  {entry.items.length > 0 && (
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-black/60 text-white backdrop-blur-xs">
                      {entry.items.length} pcs
                    </span>
                  )}
                </div>
                <div className="p-2.5 space-y-0.5">
                  <p className="text-xs font-black text-foreground truncate">
                    {entry.outfitLabel}
                  </p>
                  <p className="text-[10px] font-semibold text-muted-foreground flex items-center justify-between gap-1">
                    <span>{entry.subjectMode === "human" ? "My Photo" : "Mannequin"}</span>
                    <span>{formatRelativeDate(entry.createdAt)}</span>
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function TryOnLookInspectModal({
  look,
  wardrobe,
  canCompare,
  deleting,
  onClose,
  onWearLook,
  onReloadOutfit,
  onStartCompare,
  onDelete,
}: {
  look: TryOnHistoryItem | null
  wardrobe: WardrobeItem[]
  canCompare: boolean
  deleting: boolean
  onClose: () => void
  onWearLook: (look: CompareLookCandidate) => void
  onReloadOutfit: (look: TryOnHistoryItem) => void
  onStartCompare: (look: TryOnHistoryItem) => void
  onDelete: (look: TryOnHistoryItem) => void
}) {
  if (!look) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="look-inspect-title"
        className="w-full max-w-[440px] max-h-[90dvh] rounded-t-[26px] sm:rounded-[26px] border-t sm:border-2 border-border bg-card shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 id="look-inspect-title" className="text-sm font-black text-foreground truncate">
              {look.outfitLabel}
            </h2>
            <p className="text-[11px] font-semibold text-muted-foreground">
              {look.subjectMode === "human" ? "My Photo" : "Mannequin"} ·{" "}
              {look.qualityMode === "fast" ? "Fast Draft" : "High Quality"} ·{" "}
              {formatRelativeDate(look.createdAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="w-8 h-8 rounded-full bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3.5">
          <div className="rounded-2xl overflow-hidden border-2 border-border bg-[#E8E6EC] mx-auto w-full max-w-[300px] flex items-center justify-center shadow-md">
            <img
              src={look.imageUrl}
              alt={look.outfitLabel}
              className="w-full h-auto max-h-[380px] object-contain block"
            />
          </div>

          {look.items.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
                Pieces in This Look
              </span>
              <div className="flex flex-wrap gap-1.5">
                {look.items.map((piece) => {
                  const match = wardrobe.find(
                    (w) => w.name.trim().toLowerCase() === piece.name.trim().toLowerCase(),
                  )
                  const thumb = piece.imageData || match?.imageData
                  return (
                    <span
                      key={`${piece.type}-${piece.name}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-muted border border-border text-[11px] font-bold text-foreground"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={piece.name}
                          className="w-4 h-4 rounded-sm object-contain bg-card"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-full border border-black/15"
                          style={{ background: piece.color || "#888888" }}
                        />
                      )}
                      <span>{piece.name}</span>
                    </span>
                  )
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onWearLook(look)}
              className="min-h-[44px] py-2 px-3 rounded-2xl text-xs font-black bg-green text-white border-2 border-[#0D0F18]/15 hover:brightness-110 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Wear Today</span>
            </button>
            <button
              type="button"
              onClick={() => onReloadOutfit(look)}
              disabled={look.items.length === 0}
              title={
                look.items.length === 0
                  ? "Earlier previews saved before Lookbook v2 don't include piece lists."
                  : "Load these pieces back into Try-On Studio"
              }
              className="min-h-[44px] py-2 px-3 rounded-2xl text-xs font-black bg-pink text-white border-2 border-[#0D0F18]/15 hover:brightness-110 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Re-try / Tweak</span>
            </button>
            {canCompare && (
              <button
                type="button"
                onClick={() => onStartCompare(look)}
                className="min-h-[42px] py-2 px-3 rounded-2xl text-xs font-extrabold border-2 border-turquoise/50 bg-turquoise/12 text-foreground hover:border-turquoise inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-turquoise" />
                <span>Compare With…</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void downloadLookImage(look.imageUrl, look.outfitLabel)}
              className="min-h-[42px] py-2 px-3 rounded-2xl text-xs font-extrabold border-2 border-border bg-muted text-foreground hover:border-turquoise inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          </div>

          <button
            type="button"
            disabled={deleting}
            onClick={() => onDelete(look)}
            className="w-full min-h-[38px] py-1.5 rounded-xl text-xs font-bold text-red hover:bg-red/10 border border-red/25 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{deleting ? "Deleting…" : "Delete from Lookbook"}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export function TryOnCompareModal({
  lookA,
  lookB,
  allLooks,
  onSelectLookB,
  onWearWinner,
  onClose,
}: {
  lookA: CompareLookCandidate | null
  lookB: CompareLookCandidate | null
  allLooks: TryOnHistoryItem[]
  onSelectLookB: (nextB: CompareLookCandidate) => void
  onWearWinner: (winner: CompareLookCandidate) => void
  onClose: () => void
}) {
  const diff = useMemo(() => {
    if (!lookA || !lookB) {
      return { onlyA: [] as TryOnHistoryPiece[], onlyB: [] as TryOnHistoryPiece[], shared: [] as TryOnHistoryPiece[] }
    }
    const norm = (s: string) => s.trim().toLowerCase()
    const namesB = new Set(lookB.items.map((i) => norm(i.name)))
    const namesA = new Set(lookA.items.map((i) => norm(i.name)))
    return {
      onlyA: lookA.items.filter((i) => !namesB.has(norm(i.name))),
      onlyB: lookB.items.filter((i) => !namesA.has(norm(i.name))),
      shared: lookA.items.filter((i) => namesB.has(norm(i.name))),
    }
  }, [lookA, lookB])

  if (!lookA || !lookB) return null

  const otherChoices = allLooks.filter((h) => h.id !== lookA.id)
  const hasPieceMetadata = lookA.items.length > 0 || lookB.items.length > 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tryon-compare-title"
        className="w-full max-w-[540px] max-h-[92dvh] rounded-t-[26px] sm:rounded-[26px] border-t sm:border-2 border-border bg-card shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowLeftRight className="w-4 h-4 text-pink shrink-0" />
            <div className="min-w-0">
              <h2 id="tryon-compare-title" className="text-sm font-black text-foreground truncate">
                Compare Outfits Side-by-Side
              </h2>
              <p className="text-[11px] font-medium text-muted-foreground">
                Pick the winner to log for today.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="w-8 h-8 rounded-full bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3.5">
          {/* Side-by-side photos */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl overflow-hidden border-2 border-pink bg-[#E8E6EC] flex flex-col shadow-sm">
              <div className="px-2.5 py-1.5 bg-pink text-white flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider truncate">
                  A · {lookA.isCurrentPreview ? "New Preview" : lookA.outfitLabel}
                </span>
              </div>
              <img
                src={lookA.imageUrl}
                alt={lookA.outfitLabel}
                className="w-full aspect-[3/4] object-contain bg-[#E8E6EC]"
              />
              <div className="p-2 bg-card border-t border-border space-y-1.5">
                <p className="text-[11px] font-black text-foreground truncate">{lookA.outfitLabel}</p>
                <button
                  type="button"
                  onClick={() => onWearWinner(lookA)}
                  className="w-full min-h-[36px] py-1.5 px-2 rounded-xl text-[11px] font-black bg-pink text-white hover:brightness-110 cursor-pointer"
                >
                  ✓ Wear Look A
                </button>
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden border-2 border-turquoise bg-[#E8E6EC] flex flex-col shadow-sm">
              <div className="px-2.5 py-1.5 bg-turquoise text-[#0D0F18] flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider truncate">
                  B · {lookB.outfitLabel}
                </span>
              </div>
              <img
                src={lookB.imageUrl}
                alt={lookB.outfitLabel}
                className="w-full aspect-[3/4] object-contain bg-[#E8E6EC]"
              />
              <div className="p-2 bg-card border-t border-border space-y-1.5">
                <p className="text-[11px] font-black text-foreground truncate">{lookB.outfitLabel}</p>
                <button
                  type="button"
                  onClick={() => onWearWinner(lookB)}
                  className="w-full min-h-[36px] py-1.5 px-2 rounded-xl text-[11px] font-black bg-turquoise text-[#0D0F18] hover:brightness-105 cursor-pointer"
                >
                  ✓ Wear Look B
                </button>
              </div>
            </div>
          </div>

          {/* Piece differences */}
          {hasPieceMetadata && (
            <div className="rounded-2xl p-3 bg-muted/70 border border-border space-y-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
                What Changed Between Looks
              </span>

              {diff.onlyA.length === 0 && diff.onlyB.length === 0 ? (
                <p className="text-xs font-semibold text-muted-foreground">
                  Same pieces — comparing render variations or fit.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {diff.onlyA.length > 0 && (
                    <div className="flex items-start gap-1.5 flex-wrap">
                      <span className="text-[10px] font-black text-pink uppercase shrink-0 pt-0.5">
                        Only A:
                      </span>
                      {diff.onlyA.map((item) => (
                        <span
                          key={`a-${item.type}-${item.name}`}
                          className="px-2 py-0.5 rounded-lg bg-pink/12 border border-pink/30 text-[11px] font-bold text-foreground"
                        >
                          {getGarmentEmoji(item.type, item.name)} {item.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {diff.onlyB.length > 0 && (
                    <div className="flex items-start gap-1.5 flex-wrap">
                      <span className="text-[10px] font-black text-turquoise uppercase shrink-0 pt-0.5">
                        Only B:
                      </span>
                      {diff.onlyB.map((item) => (
                        <span
                          key={`b-${item.type}-${item.name}`}
                          className="px-2 py-0.5 rounded-lg bg-turquoise/12 border border-turquoise/35 text-[11px] font-bold text-foreground"
                        >
                          {getGarmentEmoji(item.type, item.name)} {item.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {diff.shared.length > 0 && (
                    <div className="flex items-start gap-1.5 flex-wrap pt-1 border-t border-border/60">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase shrink-0 pt-0.5">
                        Shared:
                      </span>
                      {diff.shared.map((item) => (
                        <span
                          key={`s-${item.type}-${item.name}`}
                          className="px-2 py-0.5 rounded-lg bg-card border border-border text-[10px] font-semibold text-muted-foreground"
                        >
                          {item.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Switch Look B picker */}
          {otherChoices.length > 1 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
                Swap Look B Against Another Saved Preview
              </span>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {otherChoices.slice(0, 12).map((candidate) => {
                  const active = candidate.id === lookB.id
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() => onSelectLookB(candidate)}
                      className={`shrink-0 w-16 text-left cursor-pointer ${
                        active ? "opacity-100" : "opacity-75 hover:opacity-100"
                      }`}
                    >
                      <div
                        className={`w-16 h-20 rounded-xl overflow-hidden border-2 bg-[#E8E6EC] ${
                          active ? "border-turquoise shadow-sm" : "border-border"
                        }`}
                      >
                        <img
                          src={candidate.imageUrl}
                          alt={candidate.outfitLabel}
                          loading="lazy"
                          className="w-full h-full object-cover block"
                        />
                      </div>
                      <p className="text-[9px] font-bold text-foreground truncate mt-0.5">
                        {candidate.outfitLabel}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
