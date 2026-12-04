import { type RefObject, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Maximize2, MessageCircle, RotateCcw, Sparkles, X } from "lucide-react"
import { useApp } from "../context/AppContext"
import { StylistChatView } from "../tabs/GeneratorTab"

export function StylistChatDrawer({
  currentTab,
  scrollContainerRef,
  onOpenFullTab,
}: {
  currentTab: string
  scrollContainerRef?: RefObject<HTMLElement | null>
  onOpenFullTab: () => void
}) {
  const {
    stylistDrawerOpen,
    setStylistDrawerOpen,
    stylistChatSending,
    clearStylistChat,
  } = useApp()

  const [compactFab, setCompactFab] = useState(false)
  const lastScrollTopRef = useRef(0)

  useEffect(() => {
    setCompactFab(false)
    lastScrollTopRef.current = 0
  }, [currentTab])

  useEffect(() => {
    const el = scrollContainerRef?.current
    if (!el) return
    const onScroll = () => {
      const y = el.scrollTop
      if (y < 36) {
        setCompactFab(false)
      } else if (y > lastScrollTopRef.current + 10) {
        setCompactFab(true)
      } else if (y < lastScrollTopRef.current - 18) {
        setCompactFab(false)
      }
      lastScrollTopRef.current = y
    }
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => el.removeEventListener("scroll", onScroll)
  }, [scrollContainerRef, currentTab])

  useEffect(() => {
    if (!stylistDrawerOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setStylistDrawerOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [stylistDrawerOpen, setStylistDrawerOpen])

  // Hide floating launcher when already on the full Stylist tab ("generator")
  const showLauncher = currentTab !== "generator" && !stylistDrawerOpen

  return (
    <>
      {showLauncher && (
        <button
          type="button"
          onClick={() => setStylistDrawerOpen(true)}
          aria-label={compactFab ? "Open Stylist Chat" : undefined}
          title="Open quick Stylist Chat"
          className={`fixed bottom-[68px] right-4 sm:right-[max(1rem,calc(50vw-250px))] z-40 h-11 rounded-full bg-card/95 backdrop-blur-md text-foreground border-2 border-pink shadow-xl shadow-pink/20 hover:scale-[1.03] active:scale-95 transition-all inline-flex items-center justify-center cursor-pointer ${
            compactFab ? "w-11 px-0" : "px-3.5 gap-1.5"
          }`}
        >
          <span className="w-6 h-6 rounded-full bg-pink text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-3.5 h-3.5" />
          </span>
          {!compactFab && (
            <span className="text-xs font-black tracking-tight whitespace-nowrap">
              Stylist Chat
            </span>
          )}
          {stylistChatSending && (
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full bg-turquoise animate-ping ${
                compactFab ? "absolute -top-0.5 -right-0.5" : ""
              }`}
            />
          )}
        </button>
      )}

      {stylistDrawerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[3px] animate-in fade-in duration-150"
            onClick={() => setStylistDrawerOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="stylist-drawer-title"
              onClick={(e) => e.stopPropagation()}
              className="bottom-sheet-enter w-full max-w-[540px] sm:max-w-[460px] h-[82dvh] max-h-[720px] flex flex-col rounded-t-[26px] sm:rounded-[26px] border-t sm:border-2 border-border bg-background shadow-2xl overflow-hidden"
              style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-2 px-4 py-3 bg-card border-b border-border shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-pink/15 border border-pink/35 flex items-center justify-center text-pink shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="stylist-drawer-title"
                      className="font-editorial text-base font-bold text-foreground leading-tight truncate"
                    >
                      Quick Stylist Chat
                    </h2>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Synced with your Personal Stylist tab
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={clearStylistChat}
                    title="Reset conversation"
                    aria-label="Reset conversation"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStylistDrawerOpen(false)
                      onOpenFullTab()
                    }}
                    title="Expand to full Stylist tab"
                    aria-label="Expand to full Stylist tab"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStylistDrawerOpen(false)}
                    aria-label="Close Stylist chat drawer"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Shared Chat View */}
              <div className="flex-1 min-h-0 flex flex-col">
                <StylistChatView
                  compact
                  onTryOnNavigate={() => setStylistDrawerOpen(false)}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
