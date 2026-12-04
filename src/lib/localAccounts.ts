import type { PresetPersonaId, UserProfile, WardrobeItem } from "../types"
import { getWardrobeForPersona, isPresetPersonaId } from "../data/personaData"
import { THEME_COLORS } from "../types/theme"

const LOCAL_ACCOUNTS_KEY = "tailor_local_accounts_v1"

export interface StoredLocalAccount {
  profile: UserProfile
  passwordHash?: string
  includeStarterCloset: boolean
  createdAt: number
  updatedAt: number
}

const AVATAR_PALETTE = [
  THEME_COLORS.darkTeal,
  THEME_COLORS.pink,
  THEME_COLORS.green,
  THEME_COLORS.rose,
  THEME_COLORS.gold,
  THEME_COLORS.red,
]

export function pickAvatarColor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length]
}

export function createUniqueUserId(nameOrEmail: string): string {
  const slug =
    nameOrEmail
      .trim()
      .toLowerCase()
      .replace(/@.*/, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 16) || "member"
  const suffix = Math.random().toString(36).slice(2, 7)
  const candidate = `user_${slug}_${suffix}`
  return isPresetPersonaId(candidate) || candidate === "guest"
    ? `${candidate}_1`
    : candidate
}

function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length
  let h2 = 0x41c6ce57 ^ input.length
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return `fb:${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`
}

export async function hashLocalPassword(userId: string, password: string): Promise<string> {
  const payload = `${userId}:${password}`
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const encoded = new TextEncoder().encode(payload)
      const digest = await crypto.subtle.digest("SHA-256", encoded)
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
      return `sha256:${hex}`
    }
  } catch {
    // Fall through to deterministic fallback hash.
  }
  return fallbackHash(payload)
}

export async function verifyLocalPassword(
  account: StoredLocalAccount,
  password: string,
): Promise<boolean> {
  if (!account.passwordHash) return true
  if (!password) return false
  const candidate = await hashLocalPassword(account.profile.id, password)
  return candidate === account.passwordHash
}

export function getSavedAccounts(): StoredLocalAccount[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (entry): entry is StoredLocalAccount =>
        Boolean(entry?.profile?.id) &&
        Boolean(entry?.profile?.email) &&
        !isPresetPersonaId(entry.profile.id),
    )
  } catch {
    return []
  }
}

function writeSavedAccounts(accounts: StoredLocalAccount[]): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

export function findAccountByEmail(email: string): StoredLocalAccount | undefined {
  const target = email.trim().toLowerCase()
  if (!target) return undefined
  return getSavedAccounts().find(
    (entry) => entry.profile.email.trim().toLowerCase() === target,
  )
}

export function findAccountById(userId: string): StoredLocalAccount | undefined {
  if (!userId) return undefined
  return getSavedAccounts().find((entry) => entry.profile.id === userId)
}

export function upsertSavedAccount(
  profile: UserProfile,
  options?: {
    passwordHash?: string
    includeStarterCloset?: boolean
  },
): StoredLocalAccount {
  const now = Date.now()
  const existing = getSavedAccounts()
  const idx = existing.findIndex((a) => a.profile.id === profile.id)
  const prev = idx >= 0 ? existing[idx] : undefined
  const nextRecord: StoredLocalAccount = {
    profile,
    passwordHash:
      options?.passwordHash !== undefined ? options.passwordHash : prev?.passwordHash,
    includeStarterCloset:
      options?.includeStarterCloset ?? prev?.includeStarterCloset ?? true,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  }
  const updated =
    idx >= 0
      ? existing.map((a, i) => (i === idx ? nextRecord : a))
      : [nextRecord, ...existing]
  writeSavedAccounts(updated)
  return nextRecord
}

export function clearUserStorageKeys(userId: string): void {
  if (typeof window === "undefined" || !userId || isPresetPersonaId(userId)) return
  const keys = [
    `tailor_wardrobe_${userId}`,
    `tailor_recent_looks_${userId}`,
    `tailor_outfit_wear_log_${userId}`,
    `tailor_favorite_outfit_objects_${userId}`,
    `tailor_today_outfit_${userId}`,
    `tailor_custom_styles_${userId}`,
    `tailor_calendar_${userId}`,
    `tailor_memories_${userId}`,
    `tailor_standing_notes_${userId}`,
    `tailor_stylist_chat_${userId}`,
  ]
  for (const key of keys) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Ignore storage errors.
    }
  }
}

export function removeSavedAccount(userId: string): void {
  if (!userId || isPresetPersonaId(userId)) return
  const next = getSavedAccounts().filter((a) => a.profile.id !== userId)
  writeSavedAccounts(next)
  clearUserStorageKeys(userId)
  try {
    const storedUserRaw = window.localStorage.getItem("tailor_user")
    if (storedUserRaw) {
      const parsed = JSON.parse(storedUserRaw) as Partial<UserProfile>
      if (parsed?.id === userId) {
        window.localStorage.removeItem("tailor_user")
      }
    }
  } catch {
    // Ignore storage errors.
  }
}

export function getStarterPersonaForStyle(preferredStyle: string): PresetPersonaId {
  const s = preferredStyle.toLowerCase()
  if (s.includes("business")) return "ethan"
  if (s.includes("minimalist") || s.includes("earth") || s.includes("sporty")) return "jordan"
  if (s.includes("bold") || s.includes("creative")) return "areeba"
  return "eliora"
}

export function buildStarterWardrobeForStyle(preferredStyle: string): WardrobeItem[] {
  const starterId = getStarterPersonaForStyle(preferredStyle)
  const source = getWardrobeForPersona(starterId)
  return source.slice(0, 10).map((item, idx) => ({
    ...item,
    id: Date.now() + idx,
    worn: 0,
    favorite: idx < 2,
    status: "clean",
    lastWorn: undefined,
  }))
}
