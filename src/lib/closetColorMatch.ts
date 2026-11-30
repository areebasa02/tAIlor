import {
  APPAREL_COLOR_CHART,
  type ApparelColorSwatch,
} from "./apparelColorChart"
import type { WardrobeItem } from "../types"

/** Normalize #RGB / #RRGGBB (and bare hex) to lowercase #rrggbb. */
export function normalizeHex(raw: string): string | null {
  if (!raw) return null
  const cleaned = raw.trim().toLowerCase().replace(/^#/, "")
  if (/^[0-9a-f]{3}$/.test(cleaned)) {
    return `#${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`
  }
  if (/^[0-9a-f]{6}$/.test(cleaned)) return `#${cleaned}`
  return null
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const n = normalizeHex(hex)
  if (!n) return null
  return {
    r: Number.parseInt(n.slice(1, 3), 16),
    g: Number.parseInt(n.slice(3, 5), 16),
    b: Number.parseInt(n.slice(5, 7), 16),
  }
}

/** Squared Euclidean distance in sRGB (0–195075). */
function rgbDistanceSq(a: string, b: string): number | null {
  const ra = hexToRgb(a)
  const rb = hexToRgb(b)
  if (!ra || !rb) return null
  const dr = ra.r - rb.r
  const dg = ra.g - rb.g
  const db = ra.b - rb.b
  return dr * dr + dg * dg + db * db
}

/** ~ΔE-ish threshold for “same family” apparel blanks (≈35 on 0–255 RGB). */
const HEX_NEAR_THRESHOLD_SQ = 35 * 35 * 3

const NAME_ALIASES: Record<string, string[]> = {
  navy: ["true navy", "bright navy", "navy"],
  denim: ["blue jean", "denim", "chambray", "flo blue"],
  black: ["black", "pepper", "charcoal"],
  white: ["white", "ivory", "bone", "natural"],
  grey: ["grey", "gray", "ash", "light grey", "granite", "charcoal"],
  gray: ["grey", "gray", "ash", "light grey", "granite", "charcoal"],
  green: ["olive", "moss", "sage", "forest", "island green", "bay", "seafoam", "chalky mint"],
  teal: ["lagoon", "island green", "seafoam", "dark teal"],
  pink: ["blush", "watermelon", "orchid", "mauve", "lilac", "crunchberry"],
  red: ["red", "crimson", "brick", "paprika", "wine", "berry", "maroon"],
  brown: ["espresso", "cognac", "cumin", "khaki", "sandstone", "terracotta"],
  blue: ["light blue", "chambray", "blue jean", "flo blue", "denim", "true navy", "bright navy", "royal", "lagoon"],
  yellow: ["butter", "banana", "mustard", "gold", "melon"],
  purple: ["violet", "orchid", "lilac", "mauve"],
  orange: ["yam", "paprika", "terracotta", "melon"],
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s/-]+/)
    .filter(Boolean)
}

function nameOverlaps(itemText: string, swatch: ApparelColorSwatch): boolean {
  const hay = itemText.toLowerCase()
  const swatchName = swatch.name.toLowerCase()
  if (hay.includes(swatchName) || swatchName.includes(hay.trim())) return true

  const itemTokens = new Set(tokenize(itemText))
  const swatchTokens = tokenize(swatch.name)
  if (swatchTokens.some((t) => t.length > 2 && itemTokens.has(t))) return true

  for (const [alias, targets] of Object.entries(NAME_ALIASES)) {
    if (!itemTokens.has(alias) && !hay.includes(alias)) continue
    if (targets.some((t) => t === swatchName || swatchName.includes(t))) return true
  }
  return false
}

export type ColorMatchKind = "hex-exact" | "hex-near" | "name" | "none"

export function matchItemToSwatch(
  item: Pick<WardrobeItem, "name" | "color" | "colorName">,
  swatch: ApparelColorSwatch,
): ColorMatchKind {
  const itemHex = normalizeHex(item.color)
  const swatchHex = normalizeHex(swatch.hex)

  if (itemHex && swatchHex && itemHex === swatchHex) return "hex-exact"

  if (itemHex && swatchHex) {
    const dist = rgbDistanceSq(itemHex, swatchHex)
    if (dist !== null && dist <= HEX_NEAR_THRESHOLD_SQ) return "hex-near"
  }

  const label = `${item.colorName || ""} ${item.name || ""}`.trim()
  if (label && nameOverlaps(label, swatch)) return "name"

  return "none"
}

export function itemMatchesAnySwatch(
  item: Pick<WardrobeItem, "name" | "color" | "colorName">,
  swatches: ApparelColorSwatch[],
): boolean {
  if (swatches.length === 0) return true
  return swatches.some((s) => matchItemToSwatch(item, s) !== "none")
}

export function resolveSwatchesByIds(ids: string[]): ApparelColorSwatch[] {
  if (ids.length === 0) return []
  const set = new Set(ids)
  return APPAREL_COLOR_CHART.filter((c) => set.has(c.id))
}

export function swatchById(id: string): ApparelColorSwatch | undefined {
  return APPAREL_COLOR_CHART.find((c) => c.id === id)
}
