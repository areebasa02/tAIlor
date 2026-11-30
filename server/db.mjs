import { DatabaseSync } from "node:sqlite"
import { mkdirSync, readFileSync, unlinkSync, writeFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { randomUUID } from "node:crypto"

const root = fileURLToPath(new URL("../", import.meta.url))
const dataDir = join(root, "data")
const uploadsDir = join(dataDir, "uploads")
const historyDir = join(dataDir, "history")
const dbPath = join(dataDir, "tailor.db")

mkdirSync(uploadsDir, { recursive: true })
mkdirSync(historyDir, { recursive: true })

const db = new DatabaseSync(dbPath)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS user_tryon_photos (
    user_id TEXT PRIMARY KEY,
    photo_path TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    photo_kind TEXT NOT NULL DEFAULT 'full_body',
    consent_confirmed INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tryon_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    outfit_label TEXT NOT NULL,
    subject_mode TEXT NOT NULL,
    image_path TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tryon_history_user_time
    ON tryon_history (user_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS user_stylist_notes (
    user_id TEXT PRIMARY KEY,
    notes TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_memories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    text TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'preference',
    source TEXT NOT NULL DEFAULT 'manual',
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_user_memories_user_time
    ON user_memories (user_id, updated_at DESC);
`)

function sanitizeId(raw) {
  return String(raw || "guest")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 64) || "guest"
}

function decodeDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i)
  if (!match) {
    throw new Error("Expected a valid base64 image data URL.")
  }
  const mimeType = match[1].toLowerCase()
  const ext =
    mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg"
  const buffer = Buffer.from(match[2], "base64")
  if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
    throw new Error("Photo must be between 1 byte and 10 MB.")
  }
  return { mimeType, ext, buffer }
}

const stmtGetPhoto = db.prepare(
  "SELECT user_id, photo_path, mime_type, photo_kind, consent_confirmed, updated_at FROM user_tryon_photos WHERE user_id = ?",
)
const stmtUpsertPhoto = db.prepare(`
  INSERT INTO user_tryon_photos (user_id, photo_path, mime_type, photo_kind, consent_confirmed, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(user_id) DO UPDATE SET
    photo_path = excluded.photo_path,
    mime_type = excluded.mime_type,
    photo_kind = excluded.photo_kind,
    consent_confirmed = excluded.consent_confirmed,
    updated_at = excluded.updated_at
`)
const stmtDeletePhoto = db.prepare("DELETE FROM user_tryon_photos WHERE user_id = ?")
const stmtInsertHistory = db.prepare(
  "INSERT INTO tryon_history (id, user_id, outfit_label, subject_mode, image_path, created_at) VALUES (?, ?, ?, ?, ?, ?)",
)
const stmtListHistory = db.prepare(
  "SELECT id, user_id, outfit_label, subject_mode, image_path, created_at FROM tryon_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
)
const stmtCounts = db.prepare(
  "SELECT (SELECT COUNT(*) FROM user_tryon_photos) AS photos, (SELECT COUNT(*) FROM tryon_history) AS history, (SELECT COUNT(*) FROM user_memories) AS memories",
)
const stmtGetNotes = db.prepare(
  "SELECT notes, updated_at FROM user_stylist_notes WHERE user_id = ?",
)
const stmtUpsertNotes = db.prepare(`
  INSERT INTO user_stylist_notes (user_id, notes, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT(user_id) DO UPDATE SET
    notes = excluded.notes,
    updated_at = excluded.updated_at
`)
const stmtListMemories = db.prepare(
  "SELECT id, user_id, text, category, source, active, created_at, updated_at FROM user_memories WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
)
const stmtInsertMemory = db.prepare(
  "INSERT INTO user_memories (id, user_id, text, category, source, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
)
const stmtGetMemory = db.prepare(
  "SELECT id, user_id, text, category, source, active, created_at, updated_at FROM user_memories WHERE id = ? AND user_id = ?",
)
const stmtUpdateMemory = db.prepare(
  "UPDATE user_memories SET text = ?, category = ?, active = ?, updated_at = ? WHERE id = ? AND user_id = ?",
)
const stmtDeleteMemory = db.prepare(
  "DELETE FROM user_memories WHERE id = ? AND user_id = ?",
)

export function getProfileTryOnPhoto(userId) {
  const safeId = sanitizeId(userId)
  const row = stmtGetPhoto.get(safeId)
  if (!row || !row.photo_path || !existsSync(row.photo_path)) {
    return null
  }
  const buf = readFileSync(row.photo_path)
  return {
    userId: row.user_id,
    imageDataUrl: `data:${row.mime_type};base64,${buf.toString("base64")}`,
    photoKind: row.photo_kind === "portrait" ? "portrait" : "full_body",
    consentConfirmed: Boolean(row.consent_confirmed),
    updatedAt: Number(row.updated_at),
  }
}

export function saveProfileTryOnPhoto({
  userId,
  imageDataUrl,
  photoKind = "full_body",
  consentConfirmed = true,
}) {
  const safeId = sanitizeId(userId)
  const { mimeType, ext, buffer } = decodeDataUrl(imageDataUrl)
  const normalizedKind = photoKind === "portrait" ? "portrait" : "full_body"
  const prev = stmtGetPhoto.get(safeId)
  const filePath = join(uploadsDir, `${safeId}-tryon.${ext}`)
  writeFileSync(filePath, buffer)
  if (prev?.photo_path && prev.photo_path !== filePath && existsSync(prev.photo_path)) {
    try {
      unlinkSync(prev.photo_path)
    } catch {
      // Ignore stale file cleanup error
    }
  }
  const now = Date.now()
  stmtUpsertPhoto.run(safeId, filePath, mimeType, normalizedKind, consentConfirmed ? 1 : 0, now)
  return {
    userId: safeId,
    imageDataUrl: `data:${mimeType};base64,${buffer.toString("base64")}`,
    photoKind: normalizedKind,
    consentConfirmed: Boolean(consentConfirmed),
    updatedAt: now,
  }
}

export function deleteProfileTryOnPhoto(userId) {
  const safeId = sanitizeId(userId)
  const prev = stmtGetPhoto.get(safeId)
  stmtDeletePhoto.run(safeId)
  if (prev?.photo_path && existsSync(prev.photo_path)) {
    try {
      unlinkSync(prev.photo_path)
    } catch {
      // Ignore file removal error
    }
  }
  return { deleted: Boolean(prev) }
}

export function recordTryOnHistory({ userId, outfitLabel, subjectMode, imageDataUrl }) {
  try {
    const safeId = sanitizeId(userId)
    const { ext, buffer } = decodeDataUrl(imageDataUrl)
    const id = randomUUID()
    const filePath = join(historyDir, `${safeId}-${id.slice(0, 8)}.${ext}`)
    writeFileSync(filePath, buffer)
    stmtInsertHistory.run(
      id,
      safeId,
      String(outfitLabel || "Studio Try-On").slice(0, 120),
      String(subjectMode || "mannequin").slice(0, 32),
      filePath,
      Date.now(),
    )
    return id
  } catch {
    return null
  }
}

export function listTryOnHistory(userId, limit = 12) {
  const safeId = sanitizeId(userId)
  const rows = stmtListHistory.all(safeId, Math.max(1, Math.min(24, Number(limit) || 12)))
  return rows
    .filter((r) => r.image_path && existsSync(r.image_path))
    .map((r) => {
      const ext = r.image_path.endsWith(".png") ? "image/png" : "image/jpeg"
      const b64 = readFileSync(r.image_path).toString("base64")
      return {
        id: r.id,
        outfitLabel: r.outfit_label,
        subjectMode: r.subject_mode,
        imageDataUrl: `data:${ext};base64,${b64}`,
        createdAt: Number(r.created_at),
      }
    })
}

const VALID_MEMORY_CATEGORIES = new Set([
  "preference",
  "dislike",
  "fit",
  "shoes",
  "color",
  "fabric",
  "occasion",
  "feedback",
])
const VALID_MEMORY_SOURCES = new Set(["manual", "chat", "feedback"])

function mapMemoryRow(r) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    text: String(r.text),
    category: String(r.category || "preference"),
    source: String(r.source || "manual"),
    active: Boolean(r.active),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  }
}

export function getUserMemoriesPayload(userId) {
  const safeId = sanitizeId(userId)
  const notesRow = stmtGetNotes.get(safeId)
  const rows = stmtListMemories.all(safeId)
  return {
    userId: safeId,
    notes: notesRow ? String(notesRow.notes) : null,
    notesUpdatedAt: notesRow ? Number(notesRow.updated_at) : null,
    memories: rows.map(mapMemoryRow),
  }
}

export function saveUserStandingNotes(userId, notes) {
  const safeId = sanitizeId(userId)
  const cleanNotes = String(notes ?? "").trim().slice(0, 1200)
  const now = Date.now()
  stmtUpsertNotes.run(safeId, cleanNotes, now)
  return { userId: safeId, notes: cleanNotes, updatedAt: now }
}

export function addUserMemory({
  userId,
  text,
  category = "preference",
  source = "manual",
  active = true,
}) {
  const safeId = sanitizeId(userId)
  const cleanText = String(text || "").trim().replace(/\s+/g, " ").slice(0, 280)
  if (!cleanText) {
    throw new Error("Memory text cannot be empty.")
  }
  const cleanCat = VALID_MEMORY_CATEGORIES.has(String(category).toLowerCase())
    ? String(category).toLowerCase()
    : "preference"
  const cleanSource = VALID_MEMORY_SOURCES.has(String(source).toLowerCase())
    ? String(source).toLowerCase()
    : "manual"

  // Deduplicate case-insensitively for the same user
  const existing = stmtListMemories
    .all(safeId)
    .find((r) => String(r.text).trim().toLowerCase() === cleanText.toLowerCase())
  if (existing) {
    const now = Date.now()
    stmtUpdateMemory.run(cleanText, cleanCat, active ? 1 : 0, now, existing.id, safeId)
    return { item: mapMemoryRow(stmtGetMemory.get(existing.id, safeId)), deduplicated: true }
  }

  const id = randomUUID()
  const now = Date.now()
  stmtInsertMemory.run(id, safeId, cleanText, cleanCat, cleanSource, active ? 1 : 0, now, now)
  return { item: mapMemoryRow(stmtGetMemory.get(id, safeId)), deduplicated: false }
}

export function updateUserMemory({ userId, id, text, category, active }) {
  const safeId = sanitizeId(userId)
  const cur = stmtGetMemory.get(String(id), safeId)
  if (!cur) return null
  const nextText =
    typeof text === "string" && text.trim()
      ? text.trim().replace(/\s+/g, " ").slice(0, 280)
      : String(cur.text)
  const nextCat =
    typeof category === "string" && VALID_MEMORY_CATEGORIES.has(category.toLowerCase())
      ? category.toLowerCase()
      : String(cur.category)
  const nextActive = typeof active === "boolean" ? (active ? 1 : 0) : Number(cur.active)
  const now = Date.now()
  stmtUpdateMemory.run(nextText, nextCat, nextActive, now, cur.id, safeId)
  return mapMemoryRow(stmtGetMemory.get(cur.id, safeId))
}

export function deleteUserMemory({ userId, id }) {
  const safeId = sanitizeId(userId)
  const cur = stmtGetMemory.get(String(id), safeId)
  if (!cur) return { deleted: false }
  stmtDeleteMemory.run(String(id), safeId)
  return { deleted: true, id: String(id) }
}

export function getDbStats() {
  const row = stmtCounts.get()
  return {
    savedPhotos: Number(row?.photos || 0),
    historyCount: Number(row?.history || 0),
    memoriesCount: Number(row?.memories || 0),
  }
}
