import { useState, useRef, useEffect } from "react"
import { Brain, Clock, Mic, RotateCcw, Send, Sparkles, Undo2 } from "lucide-react"
import {
  UserControlBar,
  WhyItWorksDisclosure,
  OutfitFeedbackModal,
  GarmentFeedbackModal,
  type ControlMode,
  type VoiceState,
} from "../components/AIComponents"
import { useApp } from "../context/AppContext"
import { AiHostNoticeBanner } from "../components/AiHostStatus"
import { getSampleGarmentImage } from "../data/personaData"
import {
  getGarmentEmoji,
  normalizeGarmentSlot,
  swapMatchesCategory,
} from "../lib/garmentCategories"
import {
  getOutfitItemSelectionTags,
  getReadableColorLabel,
  getSensoryInfo,
  speakText,
  stopSpeaking,
} from "../services/accessibilityHelpers"
import type { StylistChatOutfit, WardrobeItem } from "../types"
import { THEME_COLORS } from "../types/theme"

function getPieceEmoji(
  typeOrCategory: string,
  fallback = "👗",
  itemName = "",
): string {
  return getGarmentEmoji(typeOrCategory, itemName, fallback)
}

function buildLocalRestyle(
  outfit: StylistChatOutfit,
  reason: string,
  wardrobe: WardrobeItem[],
): StylistChatOutfit {
  const lowerReason = reason.toLowerCase()
  const cleanPool = wardrobe.filter(
    (w) => w.status !== "dirty" && w.status !== "washing",
  )
  const pool = cleanPool.length > 0 ? cleanPool : wardrobe

  let updatedItems = outfit.items.map((item) => ({ ...item }))

  if (lowerReason.includes("no outerwear") || lowerReason.includes("remove jacket") || lowerReason.includes("remove outer")) {
    const withoutOuter = updatedItems.filter(
      (i) => !i.type.toLowerCase().includes("outer"),
    )
    if (withoutOuter.length > 0) {
      updatedItems = withoutOuter
    }
  } else if (lowerReason.includes("dark shoe") || lowerReason.includes("black shoe")) {
    const darkShoe =
      pool.find(
        (w) =>
          w.category === "Shoes" &&
          /(black|onyx|espresso|navy|burgundy|oxblood|charcoal)/i.test(`${w.name} ${w.colorName}`),
      ) || pool.find((w) => w.category === "Shoes")
    if (darkShoe) {
      updatedItems = updatedItems.map((i) =>
        i.type.toLowerCase().includes("shoe")
          ? { ...i, desc: darkShoe.name, color: darkShoe.color, emoji: "👞" }
          : i,
      )
    }
  } else if (lowerReason.includes("light shoe") || lowerReason.includes("white shoe") || lowerReason.includes("cream shoe")) {
    const lightShoe =
      pool.find(
        (w) =>
          w.category === "Shoes" &&
          /(white|cream|ivory|oat|stone|blush|pearl|gold|tan)/i.test(`${w.name} ${w.colorName}`),
      ) || pool.find((w) => w.category === "Shoes")
    if (lightShoe) {
      updatedItems = updatedItems.map((i) =>
        i.type.toLowerCase().includes("shoe")
          ? { ...i, desc: lightShoe.name, color: lightShoe.color, emoji: "👟" }
          : i,
      )
    }
  } else {
    const pickReplacement = (
      category: WardrobeItem["category"],
      currentDesc: string,
    ): WardrobeItem | undefined => {
      const candidates = pool.filter(
        (w) =>
          w.category === category &&
          w.name.toLowerCase() !== currentDesc.toLowerCase(),
      )
      if (candidates.length === 0) return undefined
      if (lowerReason.includes("comfort") || lowerReason.includes("soft")) {
        return (
          candidates.find((c) => getSensoryInfo(c.name, c.material).isSoft) ||
          candidates[0]
        )
      }
      if (lowerReason.includes("formal") || lowerReason.includes("polish")) {
        return (
          candidates.find(
            (c) =>
              c.formality === "formal" ||
              c.formality === "business" ||
              c.formality === "smart-casual",
          ) || candidates[0]
        )
      }
      if (lowerReason.includes("casual")) {
        return (
          candidates.find((c) => c.formality === "casual") || candidates[0]
        )
      }
      return candidates[Math.floor(Math.random() * candidates.length)]
    }

    updatedItems = updatedItems.map((item) => {
      const slot = normalizeGarmentSlot(item.type, item.desc)
      const category: WardrobeItem["category"] =
        slot === "Full Body"
          ? "Full Body"
          : slot === "Outerwear"
            ? "Outerwear"
            : slot === "Bottom"
              ? "Bottoms"
              : slot === "Shoes"
                ? "Shoes"
                : slot === "Accessory"
                  ? "Accessories"
                  : "Tops"
      const next = pickReplacement(category, item.desc)
      if (!next) return item
      return {
        ...item,
        desc: next.name,
        color: next.color,
        emoji: getPieceEmoji(category, item.emoji, next.name),
      }
    })
  }

  const note = reason
    ? `Adjusted for "${reason}" using clean pieces in your closet while preserving ${outfit.dresscodeMatch.toLowerCase()} harmony.`
    : "Rotated in fresh clean alternatives from your wardrobe."

  return {
    ...outfit,
    items: updatedItems,
    rationale: note,
    whyExplanation: `${note} Previously considered: ${outfit.rationale}`,
  }
}

export function StylistChatView({
  compact = false,
  onTryOnNavigate,
}: {
  compact?: boolean
  onTryOnNavigate?: () => void
}) {
  const {
    user,
    wardrobe,
    logOutfitWorn,
    showToast,
    favoriteOutfitIds,
    toggleFavoriteOutfit,
    saveOutfitFeedback,
    saveGarmentFeedback,
    setActiveTryOnOutfit,
    setRequestedTab,
    pendingStylistPrompt,
    setPendingStylistPrompt,
    stylistMemories,
    stylistChatMessages,
    stylistChatSending,
    stylistChatDresscode,
    setStylistChatDresscode,
    setMemoryModalOpen,
    sendStylistChatMessage,
    undoChatSavedMemory,
    updateStylistChatOutfitItem,
    restyleStylistChatOutfit,
    clearStylistChat,
  } = useApp()

  const [composerText, setComposerText] = useState("")
  const [voiceState, setVoiceState] = useState<VoiceState>("idle")
  const [savedLooks, setSavedLooks] = useState<Set<number>>(new Set())
  const [ctrlMode, setCtrlMode] = useState<Record<number, ControlMode>>({})
  const [speakingId, setSpeakingId] = useState<string | null>(null)
  const [activeWhyModal, setActiveWhyModal] = useState<StylistChatOutfit | null>(null)
  const [swapTarget, setSwapTarget] = useState<{
    messageId: string
    outfitId: number
    itemIndex: number
    itemType: string
  } | null>(null)
  const [garmentFeedbackTarget, setGarmentFeedbackTarget] = useState<{
    messageId: string
    item: { type: string; desc: string; color: string; emoji: string }
    outfitId: number
    index: number
  } | null>(null)
  const [outfitFeedbackTarget, setOutfitFeedbackTarget] = useState<{
    messageId: string
    outfit: StylistChatOutfit
  } | null>(null)
  const [rejectTarget, setRejectTarget] = useState<{
    messageId: string
    outfit: StylistChatOutfit
  } | null>(null)
  const [customRejectNote, setCustomRejectNote] = useState("")

  const scrollEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    return () => {
      stopSpeaking()
    }
  }, [])

  useEffect(() => {
    if (pendingStylistPrompt) {
      const prompt = pendingStylistPrompt
      setPendingStylistPrompt(null)
      void sendStylistChatMessage(prompt)
    }
  }, [pendingStylistPrompt, setPendingStylistPrompt, sendStylistChatMessage])

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [stylistChatMessages.length, stylistChatSending])

  const activeMemoriesCount = stylistMemories.filter((m) => m.active).length
  const showListen = Boolean(
    user.accessibility.visionImpairment || user.accessibility.voiceNarration,
  )

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? composerText).trim()
    if (!text || stylistChatSending) return
    if (!overrideText) setComposerText("")
    await sendStylistChatMessage(text)
  }

  const cycleVoice = () => {
    if (voiceState === "idle" || voiceState === "error") {
      setVoiceState("listening")
    } else if (voiceState === "listening") {
      setVoiceState("processing")
      setTimeout(() => {
        setComposerText(
          "Style me for a smart-casual rooftop networking dinner tonight with dark shoes",
        )
        setVoiceState("captured")
      }, 800)
    }
  }

  const handleLocalRestyle = (
    messageId: string,
    outfit: StylistChatOutfit,
    reason: string,
  ) => {
    const restyled = buildLocalRestyle(outfit, reason, wardrobe)
    restyleStylistChatOutfit(messageId, outfit.id, restyled)
    setCtrlMode((m) => ({ ...m, [outfit.id]: "default" }))
    showToast(
      "Look Restyled",
      reason ? `Updated for: "${reason}"` : "Swapped in a fresh option.",
      "info",
    )
  }

  const latestStylistMsgId = [...stylistChatMessages]
    .reverse()
    .find((m) => m.role === "stylist" && !m.isError)?.id

  return (
    <div className={`flex flex-col ${compact ? "h-full" : "pt-2 pb-3 space-y-3"}`}>
      {!compact && (
        <div className="px-0.5 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Conversational Wardrobe Assistant
            </p>
            <h1 className="font-editorial text-[26px] font-bold leading-tight text-foreground mt-0.5">
              Personal Stylist
            </h1>
            <p className="text-xs mt-0.5 text-muted-foreground leading-snug">
              Chat naturally, ask pairing questions, or build &amp; tweak looks from your closet.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 pt-1">
            <button
              type="button"
              onClick={() => setMemoryModalOpen(true)}
              aria-label="Open Stylist Memory and Notes"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-card border-2 border-pink/50 text-foreground hover:border-pink inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Brain className="w-3.5 h-3.5 text-pink" />
              <span>Memory</span>
              {activeMemoriesCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-pink text-white">
                  {activeMemoriesCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={clearStylistChat}
              title="Start a fresh chat"
              aria-label="Reset stylist conversation"
              className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-muted border-2 border-border text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {!compact && <AiHostNoticeBanner featureName="AI Stylist" />}

      {/* Optional Dress Code Filter Bar */}
      <div className={`flex items-center gap-1.5 overflow-x-auto pb-1 ${compact ? "px-3.5 pt-2 shrink-0" : ""}`}>
        <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground shrink-0 mr-0.5">
          Vibe:
        </span>
        {["", "Casual", "Smart-casual", "Business", "Formal", "Creative"].map((dc) => {
          const active = stylistChatDresscode === dc
          const label = dc || "Auto"
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => setStylistChatDresscode(active && dc !== "" ? "" : dc)}
              className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? "bg-pink text-white border-pink shadow-xs"
                  : "bg-card text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      {/* Conversation Thread */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Stylist conversation"
        className={`space-y-3 overflow-y-auto ${
          compact
            ? "flex-1 px-3.5 py-2.5"
            : "rounded-3xl p-3 bg-card/60 border-2 border-border min-h-[340px] max-h-[58dvh]"
        }`}
      >
        {stylistChatMessages.map((msg) => {
          const isUser = msg.role === "user"
          const isLatestStylist = msg.id === latestStylistMsgId
          const isSpeakingMsg = speakingId === msg.id

          return (
            <div key={msg.id} className="space-y-2.5">
              <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs min-[380px]:text-[13px] leading-relaxed shadow-xs border-2 ${
                    isUser
                      ? "bg-pink text-white border-pink font-semibold rounded-br-md"
                      : msg.isError
                        ? "bg-red/10 text-foreground border-red/40 font-medium rounded-bl-md"
                        : "bg-card text-foreground border-border font-medium rounded-bl-md"
                  }`}
                >
                  {!isUser && (
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-turquoise flex items-center gap-1">
                        <span aria-hidden="true">✧</span>
                        <span>tAIlor Stylist</span>
                      </span>
                      {showListen && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isSpeakingMsg) {
                              stopSpeaking()
                              setSpeakingId(null)
                              return
                            }
                            const started = speakText(msg.text, () => setSpeakingId(null))
                            if (started) setSpeakingId(msg.id)
                          }}
                          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-muted text-foreground border border-border cursor-pointer"
                        >
                          {isSpeakingMsg ? "⏹ Stop" : "🔊 Listen"}
                        </button>
                      )}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                </div>
              </div>

              {/* Inline Auto-Saved Memory Pill */}
              {msg.savedMemory && !msg.memoryUndone && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-turquoise/12 border border-turquoise/40 text-[11px]">
                  <span className="font-bold text-foreground truncate">
                    <span aria-hidden="true" className="mr-1">🧠</span>
                    Saved to Memory: &quot;{msg.savedMemory.text}&quot;
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void undoChatSavedMemory(msg.id, msg.savedMemory!.id)}
                      className="px-2 py-0.5 rounded-md font-extrabold bg-card border border-border text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Undo2 className="w-3 h-3" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemoryModalOpen(true)}
                      className="px-2 py-0.5 rounded-md font-extrabold bg-card border border-turquoise/50 text-foreground cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Interactive Outfit Cards */}
              {msg.outfits && msg.outfits.length > 0 && (
                <div className="space-y-2.5 pl-1">
                  {msg.outfits.map((outfit) => {
                    const speakKey = `outfit-${msg.id}-${outfit.id}`
                    const isSpeakingOutfit = speakingId === speakKey
                    const favPayload = {
                      id: String(outfit.id || outfit.label),
                      label: outfit.label,
                      tagline: outfit.dresscodeMatch || "Stylist Chat Pick",
                      colors: outfit.items.map((i) => i.color).slice(0, 3),
                      items: outfit.items.map((piece) => {
                        const match = wardrobe.find(
                          (w) => w.name.trim().toLowerCase() === piece.desc.trim().toLowerCase(),
                        )
                        return {
                          type: normalizeGarmentSlot(piece.type, piece.desc),
                          name: piece.desc,
                          color: piece.color,
                          emoji: getPieceEmoji(piece.type, piece.emoji, piece.desc),
                          imageData: match?.imageData || getSampleGarmentImage(piece.desc, piece.type),
                          wardrobeItemId: match?.id,
                        }
                      }),
                    }

                    return (
                      <div
                        key={outfit.id}
                        className="rounded-2xl p-3 space-y-2.5 shadow-md border-2 border-border bg-card"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h2 className="text-sm min-[380px]:text-base font-black text-foreground">
                                {outfit.label}
                              </h2>
                              <div
                                role="img"
                                aria-label={`Outfit palette: ${outfit.items
                                  .map((i) => getReadableColorLabel(i.color, i.desc, wardrobe))
                                  .join(", ")}`}
                                className="inline-flex items-center p-1 rounded-full bg-muted border border-border shrink-0"
                              >
                                <div className="flex items-center -space-x-1">
                                  {outfit.items.map((item, cIdx) => (
                                    <span
                                      key={`${outfit.id}-${item.desc}-${cIdx}`}
                                      className="w-3 h-3 rounded-full border border-card"
                                      style={{ backgroundColor: item.color }}
                                    />
                                  ))}
                                </div>
                              </div>
                            </div>
                            <p className="text-xs font-medium text-muted-foreground leading-snug">
                              {outfit.rationale}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {showListen && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isSpeakingOutfit) {
                                    stopSpeaking()
                                    setSpeakingId(null)
                                    return
                                  }
                                  const pieces = outfit.items
                                    .map(
                                      (i) =>
                                        `${i.type}: ${i.desc}, color ${getReadableColorLabel(i.color, i.desc, wardrobe)}`,
                                    )
                                    .join(". ")
                                  const text = `${outfit.label}. Pieces: ${pieces}. ${outfit.rationale}`
                                  if (speakText(text, () => setSpeakingId(null))) {
                                    setSpeakingId(speakKey)
                                  }
                                }}
                                className="text-[11px] font-extrabold px-2.5 min-h-[36px] rounded-full border-2 bg-muted text-foreground border-border cursor-pointer"
                              >
                                {isSpeakingOutfit ? "⏹" : "🔊"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setOutfitFeedbackTarget({ messageId: msg.id, outfit })}
                              aria-label={`Feedback for ${outfit.label}`}
                              className="text-[11px] font-extrabold px-2.5 min-h-[36px] rounded-full flex items-center gap-1 border-2 bg-muted text-foreground border-border hover:border-pink cursor-pointer"
                            >
                              <span aria-hidden="true">💬</span>
                            </button>
                          </div>
                        </div>

                        {/* Garment Pieces */}
                        <div className="space-y-1.5">
                          {outfit.items.map((item, idx) => {
                            const matchedItem = wardrobe.find(
                              (w) => w.name.toLowerCase() === item.desc.toLowerCase(),
                            )
                            const itemImg =
                              matchedItem?.imageData || getSampleGarmentImage(item.desc, item.type)
                            const selectionTags = getOutfitItemSelectionTags(item, matchedItem)
                            const readableColor = getReadableColorLabel(item.color, item.desc, wardrobe)

                            return (
                              <div
                                key={`${item.type}-${idx}`}
                                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-muted border border-border"
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  {itemImg ? (
                                    <img
                                      src={itemImg}
                                      alt={item.desc}
                                      className="w-10 h-10 rounded-xl object-contain bg-[#F6F5F9] p-0.5 border border-border shrink-0"
                                    />
                                  ) : (
                                    <div
                                      aria-hidden="true"
                                      className="w-10 h-10 rounded-xl flex items-center justify-center border border-border text-base shrink-0"
                                      style={{ background: `${item.color}1E` }}
                                    >
                                      {getPieceEmoji(item.type, item.emoji, item.desc)}
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs min-[380px]:text-sm font-extrabold text-foreground leading-snug truncate">
                                      {item.desc}
                                    </p>
                                    <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                      {matchedItem?.formality && (
                                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-card text-turquoise border border-turquoise/35">
                                          {matchedItem.formality}
                                        </span>
                                      )}
                                      {selectionTags.slice(0, 2).map((tag) => (
                                        <span
                                          key={tag}
                                          className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-card text-muted-foreground border border-border"
                                        >
                                          {tag}
                                        </span>
                                      ))}
                                      {user.accessibility.highContrastColors && (
                                        <span className="bg-foreground text-background font-extrabold px-1.5 py-0.2 rounded text-[9px]">
                                          {readableColor}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSwapTarget({
                                        messageId: msg.id,
                                        outfitId: outfit.id,
                                        itemIndex: idx,
                                        itemType: item.type,
                                      })
                                    }
                                    aria-label={`Swap ${item.desc}`}
                                    className="text-[11px] font-extrabold px-2.5 min-h-[34px] rounded-lg bg-card text-foreground border border-turquoise hover:bg-turquoise/15 cursor-pointer"
                                  >
                                    Swap ↺
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGarmentFeedbackTarget({
                                        messageId: msg.id,
                                        item,
                                        outfitId: outfit.id,
                                        index: idx,
                                      })
                                    }
                                    aria-label={`Feedback on ${item.desc}`}
                                    className="w-8 h-8 rounded-lg text-xs flex items-center justify-center bg-card text-foreground border border-border hover:border-pink cursor-pointer"
                                  >
                                    <span aria-hidden="true">💬</span>
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>

                        {!compact && (
                          <WhyItWorksDisclosure
                            rationale={outfit.rationale}
                            onDeepDive={() => setActiveWhyModal(outfit)}
                          />
                        )}

                        <UserControlBar
                          mode={ctrlMode[outfit.id] ?? "default"}
                          approveLabel={
                            savedLooks.has(outfit.id) ? "✓ Saved Look" : "Save This Look"
                          }
                          onApprove={() => {
                            setSavedLooks((s) => new Set([...s, outfit.id]))
                            logOutfitWorn({
                              label: outfit.label,
                              items: outfit.items.map((i) => i.desc),
                              color: outfit.items[0]?.color || THEME_COLORS.pink,
                              direction: "Personal Stylist",
                            })
                            setCtrlMode((m) => ({ ...m, [outfit.id]: "default" }))
                          }}
                          onReject={() => setRejectTarget({ messageId: msg.id, outfit })}
                          onRegenerate={() =>
                            handleLocalRestyle(msg.id, outfit, "Refresh with new items")
                          }
                          onFavorite={() => toggleFavoriteOutfit(favPayload.id, favPayload)}
                          isFavorite={favoriteOutfitIds.includes(favPayload.id)}
                        />

                        <button
                          type="button"
                          onClick={() => {
                            setActiveTryOnOutfit({
                              ...favPayload,
                              id: `chat-${outfit.id}-${Date.now()}`,
                            })
                            setRequestedTab("tryon")
                            onTryOnNavigate?.()
                          }}
                          className="w-full min-h-[40px] py-2 px-3 rounded-xl text-xs font-black bg-turquoise/15 text-foreground border-2 border-turquoise hover:bg-turquoise/25 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span aria-hidden="true">🪞</span>
                          <span>Try This Outfit On</span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Contextual Quick-Reply Suggestion Chips on the latest Stylist turn */}
              {isLatestStylist &&
                !stylistChatSending &&
                msg.suggestions &&
                msg.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pl-1 pt-0.5">
                    {msg.suggestions.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => void handleSend(chip)}
                        className="min-h-[32px] px-3 py-1 rounded-full text-[11px] font-extrabold bg-card text-foreground border-2 border-border hover:border-turquoise transition-colors text-left cursor-pointer"
                      >
                        ✧ {chip}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          )
        })}

        {/* Live Conversational Typing Bubble */}
        {stylistChatSending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md px-3.5 py-2.5 bg-card border-2 border-turquoise/45 text-xs font-semibold text-foreground flex items-center gap-2 shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-turquoise animate-spin" />
              <span>Checking your closet, shoes &amp; memories…</span>
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Conversational Message Composer */}
      <div className={compact ? "p-3 border-t border-border bg-card shrink-0" : ""}>
        <div className="rounded-2xl border-2 border-border bg-card focus-within:border-pink transition-colors overflow-hidden shadow-sm">
          <textarea
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                void handleSend()
              }
            }}
            aria-label="Message your personal stylist"
            placeholder="Ask anything — e.g. dinner tonight, swap to dark shoes, or remember I hate wool…"
            rows={compact ? 1 : 2}
            className="w-full px-3.5 pt-2.5 pb-1.5 text-xs min-[380px]:text-sm font-medium bg-transparent text-foreground outline-none resize-none"
          />
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-muted/45 border-t border-border">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleVoice}
                disabled={voiceState === "processing" || stylistChatSending}
                aria-pressed={voiceState === "listening"}
                title="Voice input"
                className={`inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                  voiceState === "listening"
                    ? "bg-pink text-white border-pink animate-pulse"
                    : "bg-card text-foreground border-border hover:border-pink/60"
                }`}
              >
                {voiceState === "processing" ? (
                  <Clock className="w-3 h-3" />
                ) : (
                  <Mic className="w-3 h-3 text-pink" />
                )}
                <span>
                  {voiceState === "listening"
                    ? "Listening…"
                    : voiceState === "processing"
                      ? "Saving…"
                      : "Speak"}
                </span>
              </button>
              {compact && (
                <button
                  type="button"
                  onClick={() => setMemoryModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-full text-[11px] font-bold bg-card text-foreground border border-border hover:border-pink/60 cursor-pointer"
                >
                  <Brain className="w-3 h-3 text-pink" />
                  <span>Memory ({activeMemoriesCount})</span>
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!composerText.trim() || stylistChatSending}
              onClick={() => void handleSend()}
              aria-label={stylistChatSending ? "Thinking…" : "Send message to stylist"}
              className="min-h-[34px] px-3.5 py-1.5 rounded-xl text-xs font-black enabled:bg-pink enabled:text-white disabled:bg-muted disabled:text-muted-foreground disabled:border disabled:border-border disabled:cursor-not-allowed hover:enabled:brightness-110 active:enabled:scale-[0.98] transition-all inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{stylistChatSending ? "Thinking…" : "Send"}</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Why Modal */}
      {activeWhyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setActiveWhyModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="stylist-why-modal-title"
            className="rounded-3xl p-5 max-w-sm w-full space-y-4 shadow-2xl border-2 border-border bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="stylist-why-modal-title" className="text-base font-black text-foreground">
                Why This Works
              </h2>
              <button
                type="button"
                onClick={() => setActiveWhyModal(null)}
                aria-label="Close explanation dialog"
                className="w-9 h-9 rounded-xl border-2 border-border bg-muted text-foreground font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs font-medium text-foreground leading-relaxed">
              {activeWhyModal.whyExplanation || activeWhyModal.rationale}
            </p>
            <button
              type="button"
              onClick={() => setActiveWhyModal(null)}
              className="w-full min-h-[44px] py-2.5 rounded-xl text-sm font-black text-white bg-pink border-2 border-[#0D0F18]/20 hover:brightness-110 shadow-md transition-all cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* Reject & Custom Adjustment Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => {
            setRejectTarget(null)
            setCustomRejectNote("")
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="stylist-reject-modal-title"
            className="rounded-3xl p-5 max-w-sm w-full space-y-3.5 shadow-2xl border-2 border-border bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="stylist-reject-modal-title" className="text-base font-black text-foreground">
                Adjust &quot;{rejectTarget.outfit.label}&quot;
              </h2>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                aria-label="Close outfit adjustment dialog"
                className="w-9 h-9 rounded-xl border-2 border-border bg-muted text-foreground font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {["No outerwear", "Dark shoes", "Light shoes", "More formal"].map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => {
                    const target = rejectTarget
                    setRejectTarget(null)
                    setCustomRejectNote("")
                    handleLocalRestyle(target.messageId, target.outfit, reason)
                  }}
                  className="p-2.5 min-h-[42px] rounded-xl text-xs font-extrabold text-left border-2 border-border bg-muted hover:border-pink text-foreground transition-all cursor-pointer"
                >
                  {reason}
                </button>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t-2 border-border">
              <label
                htmlFor="stylist-custom-reject-note"
                className="text-xs font-extrabold text-foreground block"
              >
                Or ask your Stylist in chat
              </label>
              <textarea
                id="stylist-custom-reject-note"
                rows={2}
                value={customRejectNote}
                onChange={(e) => setCustomRejectNote(e.target.value)}
                placeholder="e.g. Swap for formal dark loafers, or use my Snoopy cardigan…"
                className="w-full rounded-xl p-2.5 text-sm outline-none bg-muted text-foreground border-2 border-border focus:border-pink resize-none"
              />
              <button
                type="button"
                disabled={!customRejectNote.trim()}
                onClick={() => {
                  const note = customRejectNote.trim()
                  setRejectTarget(null)
                  setCustomRejectNote("")
                  void handleSend(note)
                }}
                className="w-full min-h-[44px] py-2.5 rounded-xl text-sm font-black text-white bg-pink border-2 border-[#0D0F18]/20 hover:brightness-110 disabled:opacity-40 transition-all shadow-md cursor-pointer"
              >
                Ask Stylist to Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Swap Item Modal (showing shoe/item formality & light/dark shades!) */}
      {swapTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setSwapTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="stylist-swap-modal-title"
            className="rounded-3xl p-5 max-w-sm w-full space-y-3 shadow-2xl border-2 border-border bg-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="stylist-swap-modal-title" className="text-base font-black text-foreground">
                Swap {swapTarget.itemType}
              </h2>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                aria-label="Close swap garment dialog"
                className="w-9 h-9 rounded-xl border-2 border-border bg-muted text-foreground font-bold flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {wardrobe
                .filter((wItem) => swapMatchesCategory(swapTarget.itemType, wItem.category))
                .map((wItem) => (
                  <button
                    key={wItem.id}
                    type="button"
                    onClick={() => {
                      updateStylistChatOutfitItem(
                        swapTarget.messageId,
                        swapTarget.outfitId,
                        swapTarget.itemIndex,
                        wItem.name,
                        wItem.color,
                      )
                      setSwapTarget(null)
                    }}
                    className="w-full min-h-[48px] p-2.5 rounded-xl flex items-center gap-2.5 border-2 border-border bg-muted text-left hover:border-turquoise transition-all cursor-pointer"
                  >
                    {wItem.imageData ? (
                      <img
                        src={wItem.imageData}
                        alt={wItem.name}
                        className="w-10 h-10 rounded-xl object-contain bg-card border border-border shrink-0"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="w-10 h-10 rounded-xl flex items-center justify-center border border-border text-lg shrink-0"
                        style={{ background: `${wItem.color}22` }}
                      >
                        {getPieceEmoji(wItem.category)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-foreground truncate">
                        {wItem.name}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span className="text-[11px] font-semibold text-muted-foreground">
                          {wItem.colorName}
                        </span>
                        {wItem.formality && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-card text-turquoise border border-turquoise/35">
                            {wItem.formality}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-card border-2 border-turquoise text-foreground shrink-0">
                      Pick
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Outfit Feedback Modal */}
      {outfitFeedbackTarget && (
        <OutfitFeedbackModal
          isOpen={Boolean(outfitFeedbackTarget)}
          onClose={() => setOutfitFeedbackTarget(null)}
          outfitLabel={outfitFeedbackTarget.outfit.label}
          onSaveFeedback={(notes, reasons) => {
            saveOutfitFeedback(
              String(outfitFeedbackTarget.outfit.id || outfitFeedbackTarget.outfit.label),
              notes,
              reasons,
            )
          }}
          onRegenerateWithFeedback={(notes, reasons) => {
            const combined = [notes, ...reasons].filter(Boolean).join(", ")
            handleLocalRestyle(
              outfitFeedbackTarget.messageId,
              outfitFeedbackTarget.outfit,
              combined,
            )
          }}
        />
      )}

      {/* Garment Item Feedback Modal */}
      {garmentFeedbackTarget && (
        <GarmentFeedbackModal
          isOpen={Boolean(garmentFeedbackTarget)}
          onClose={() => setGarmentFeedbackTarget(null)}
          garmentDesc={garmentFeedbackTarget.item.desc}
          garmentType={garmentFeedbackTarget.item.type}
          garmentColor={garmentFeedbackTarget.item.color}
          onSaveFeedback={(notes, reasons) => {
            saveGarmentFeedback(garmentFeedbackTarget.item.desc, notes, reasons)
          }}
          onSwapWithFeedback={(notes, reasons) => {
            saveGarmentFeedback(garmentFeedbackTarget.item.desc, notes, reasons)
            setSwapTarget({
              messageId: garmentFeedbackTarget.messageId,
              outfitId: garmentFeedbackTarget.outfitId,
              itemIndex: garmentFeedbackTarget.index,
              itemType: garmentFeedbackTarget.item.type,
            })
            setGarmentFeedbackTarget(null)
          }}
        />
      )}
    </div>
  )
}

export default function GeneratorTab() {
  return <StylistChatView />
}
