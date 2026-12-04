import { useEffect, useState } from "react"
import { Brain, Check, Edit3, Plus, RotateCcw, Trash2, X } from "lucide-react"
import { BottomSheet } from "./BottomSheet"
import { PRESET_PERSONAS, useApp } from "../context/AppContext"
import { isPresetPersonaId } from "../data/personaData"
import type { StylistMemoryCategory, StylistMemoryItem } from "../types"

const CATEGORY_OPTIONS: { id: StylistMemoryCategory; label: string; emoji: string }[] = [
  { id: "preference", label: "Preference", emoji: "✨" },
  { id: "dislike", label: "Avoid / Dislike", emoji: "🚫" },
  { id: "shoes", label: "Shoes", emoji: "👞" },
  { id: "color", label: "Color", emoji: "🎨" },
  { id: "fabric", label: "Fabric / Sensory", emoji: "🧶" },
  { id: "fit", label: "Fit", emoji: "📏" },
  { id: "occasion", label: "Occasion", emoji: "📅" },
  { id: "feedback", label: "Feedback", emoji: "💬" },
]

function sourceBadge(source: StylistMemoryItem["source"]) {
  if (source === "chat") return { label: "Auto · Chat", cls: "bg-turquoise/15 text-turquoise border-turquoise/40" }
  if (source === "feedback") return { label: "Auto · Feedback", cls: "bg-gold/15 text-gold border-gold/40" }
  return { label: "Manual", cls: "bg-muted text-muted-foreground border-border" }
}

export function StylistMemoryPanel({ compact = false }: { compact?: boolean }) {
  const {
    user,
    stylistMemories,
    standingStylistNotes,
    updateStandingStylistNotes,
    addStylistMemory,
    updateStylistMemory,
    deleteStylistMemory,
  } = useApp()

  const [notesDraft, setNotesDraft] = useState(standingStylistNotes)
  const [notesDirty, setNotesDirty] = useState(false)
  const [newText, setNewText] = useState("")
  const [newCategory, setNewCategory] = useState<StylistMemoryCategory>("preference")
  const [filterMode, setFilterMode] = useState<"all" | "active" | "auto">("all")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState("")
  const [editCategory, setEditCategory] = useState<StylistMemoryCategory>("preference")

  useEffect(() => {
    setNotesDraft(standingStylistNotes)
    setNotesDirty(false)
  }, [standingStylistNotes, user.id])

  const defaultPersonaNotes = isPresetPersonaId(user.id)
    ? PRESET_PERSONAS[user.id].stylistNotes
    : user.stylistNotes || ""

  const visibleMemories = stylistMemories.filter((m) => {
    if (filterMode === "active") return m.active
    if (filterMode === "auto") return m.source === "chat" || m.source === "feedback"
    return true
  })

  const activeCount = stylistMemories.filter((m) => m.active).length

  const handleAdd = async () => {
    const trimmed = newText.trim()
    if (!trimmed) return
    await addStylistMemory(trimmed, newCategory, "manual")
    setNewText("")
  }

  return (
    <div className="space-y-3.5">
      {/* Standing Stylist Notes */}
      <div className="rounded-2xl p-3.5 border-2 border-border bg-card space-y-2 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5 text-pink" />
              <span>Standing Stylist Notes</span>
            </p>
            <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
              Always included when Styling Today&apos;s Look and in Stylist Chat.
            </p>
          </div>
          {defaultPersonaNotes && notesDraft.trim() !== defaultPersonaNotes.trim() && (
            <button
              type="button"
              onClick={() => {
                setNotesDraft(defaultPersonaNotes)
                void updateStandingStylistNotes(defaultPersonaNotes)
                setNotesDirty(false)
              }}
              title="Reset to persona default notes"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-muted border border-border text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
        <textarea
          rows={compact ? 2 : 3}
          value={notesDraft}
          onChange={(e) => {
            setNotesDraft(e.target.value)
            setNotesDirty(true)
          }}
          aria-label="Standing stylist notes"
          placeholder="e.g. Prefer dark loafers for work, avoid scratchy wool collars, love gold accents…"
          className="w-full rounded-xl p-2.5 text-xs font-medium bg-muted text-foreground border-2 border-border focus:border-pink outline-none resize-none leading-relaxed"
        />
        {notesDirty && (
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setNotesDraft(standingStylistNotes)
                setNotesDirty(false)
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-muted border border-border text-foreground cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                void updateStandingStylistNotes(notesDraft)
                setNotesDirty(false)
              }}
              className="px-3.5 py-1.5 rounded-xl text-xs font-black bg-pink text-white border border-[#0D0F18]/15 cursor-pointer"
            >
              Save Notes
            </button>
          </div>
        )}
      </div>

      {/* Add New Memory Rule */}
      <div className="rounded-2xl p-3.5 border-2 border-border bg-card space-y-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-foreground">
            Saved Memories ({activeCount} active)
          </span>
          <div className="flex gap-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "active", label: "Active" },
                { id: "auto", label: "Auto" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition-colors cursor-pointer ${
                  filterMode === f.id
                    ? "bg-pink text-white border-pink"
                    : "bg-muted text-muted-foreground border-border hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {CATEGORY_OPTIONS.slice(0, 7).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setNewCategory(cat.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                newCategory === cat.id
                  ? "bg-turquoise/18 text-foreground border-turquoise"
                  : "bg-muted text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              <span aria-hidden="true" className="mr-1">{cat.emoji}</span>
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                void handleAdd()
              }
            }}
            aria-label="Add a new stylist memory or preference"
            placeholder="Add rule (e.g. Always pair black trousers with dark shoes)…"
            className="flex-1 min-w-0 min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold bg-muted text-foreground border-2 border-border focus:border-pink outline-none"
          />
          <button
            type="button"
            disabled={!newText.trim()}
            onClick={() => void handleAdd()}
            className="min-h-[38px] px-3 rounded-xl text-xs font-black bg-pink text-white disabled:opacity-40 hover:brightness-110 transition-all inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {/* Memory Items List */}
        {visibleMemories.length === 0 ? (
          <div className="rounded-xl p-3 bg-muted/60 border border-dashed border-border text-center">
            <p className="text-xs font-semibold text-muted-foreground">
              No saved memories here yet. Add one above or tell your Stylist in chat (e.g. &quot;Remember I prefer dark shoes for work&quot;).
            </p>
          </div>
        ) : (
          <div className={`space-y-2 ${compact ? "max-h-56" : "max-h-72"} overflow-y-auto pr-0.5`}>
            {visibleMemories.map((mem) => {
              const catMeta =
                CATEGORY_OPTIONS.find((c) => c.id === mem.category) || CATEGORY_OPTIONS[0]
              const badge = sourceBadge(mem.source)
              const isEditing = editingId === mem.id

              if (isEditing) {
                return (
                  <div
                    key={mem.id}
                    className="rounded-xl p-2.5 bg-muted border-2 border-pink space-y-2"
                  >
                    <input
                      type="text"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="w-full rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-card text-foreground border border-border outline-none"
                    />
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value as StylistMemoryCategory)}
                        aria-label="Memory category"
                        className="rounded-lg px-2 py-1 text-[11px] font-bold bg-card text-foreground border border-border"
                      >
                        {CATEGORY_OPTIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.emoji} {c.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 rounded-lg bg-card border border-border text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label="Cancel edit"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editDraft.trim()) {
                              void updateStylistMemory(mem.id, {
                                text: editDraft.trim(),
                                category: editCategory,
                              })
                            }
                            setEditingId(null)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-green text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              }

              return (
                <div
                  key={mem.id}
                  className={`rounded-xl p-2.5 border-2 transition-colors flex items-start justify-between gap-2.5 ${
                    mem.active
                      ? "bg-muted/80 border-border"
                      : "bg-muted/35 border-border/50 opacity-65"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p
                      className={`text-xs font-bold leading-snug break-words ${
                        mem.active ? "text-foreground" : "text-muted-foreground line-through"
                      }`}
                    >
                      {mem.text}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-card text-foreground border border-border">
                        {catMeta.emoji} {catMeta.label}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={mem.active}
                      aria-label={mem.active ? `Pause memory: ${mem.text}` : `Enable memory: ${mem.text}`}
                      onClick={() => void updateStylistMemory(mem.id, { active: !mem.active })}
                      className={`w-9 h-5 rounded-full p-0.5 border transition-colors cursor-pointer ${
                        mem.active ? "bg-green border-green" : "bg-card border-border"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
                          mem.active ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit memory: ${mem.text}`}
                      onClick={() => {
                        setEditingId(mem.id)
                        setEditDraft(mem.text)
                        setEditCategory(mem.category)
                      }}
                      className="w-7 h-7 rounded-lg bg-card border border-border text-muted-foreground hover:text-foreground flex items-center justify-center cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete memory: ${mem.text}`}
                      onClick={() => void deleteStylistMemory(mem.id)}
                      className="w-7 h-7 rounded-lg bg-card border border-border text-muted-foreground hover:text-red hover:border-red/40 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export function StylistMemoryModal() {
  const { memoryModalOpen, setMemoryModalOpen, user } = useApp()
  return (
    <BottomSheet
      open={memoryModalOpen}
      onClose={() => setMemoryModalOpen(false)}
      title="Stylist Memory & Notes"
      subtitle={`Personal rules & preferences remembered for ${user.name.split(" ")[0]}`}
      icon={<Brain className="w-4 h-4 text-pink" />}
      titleId="stylist-memory-modal-title"
    >
      <div className="p-4 overflow-y-auto space-y-3">
        <StylistMemoryPanel compact />
      </div>
    </BottomSheet>
  )
}
