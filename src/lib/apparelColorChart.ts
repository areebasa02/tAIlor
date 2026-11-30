/**
 * Curated apparel blank / Comfort Colors–style HEX reference.
 * Practical closet naming — not a full brand catalog.
 * Hex values drawn from commonly published free blank-apparel color tables.
 */

export type ApparelColorFamily =
  | "Neutrals"
  | "Warm earth"
  | "Reds & berries"
  | "Blues"
  | "Greens"
  | "Yellows & golds"
  | "Pinks & violets"

export interface ApparelColorSwatch {
  id: string
  name: string
  hex: string
  family: ApparelColorFamily
}

export const APPAREL_COLOR_FAMILIES: ApparelColorFamily[] = [
  "Neutrals",
  "Warm earth",
  "Reds & berries",
  "Blues",
  "Greens",
  "Yellows & golds",
  "Pinks & violets",
]

export const APPAREL_COLOR_CHART: ApparelColorSwatch[] = [
  // Neutrals
  { id: "white", name: "White", hex: "#FFFFFF", family: "Neutrals" },
  { id: "ivory", name: "Ivory", hex: "#F6F0E4", family: "Neutrals" },
  { id: "bone", name: "Bone", hex: "#E8DCC8", family: "Neutrals" },
  { id: "natural", name: "Natural", hex: "#E4D5B8", family: "Neutrals" },
  { id: "sandstone", name: "Sandstone", hex: "#C9B896", family: "Neutrals" },
  { id: "ash", name: "Ash", hex: "#C5C5C5", family: "Neutrals" },
  { id: "light-grey", name: "Light Grey", hex: "#A8A8A8", family: "Neutrals" },
  { id: "grey", name: "Grey", hex: "#7A7A7A", family: "Neutrals" },
  { id: "granite", name: "Granite", hex: "#5C5C5C", family: "Neutrals" },
  { id: "charcoal", name: "Charcoal", hex: "#3A3A3A", family: "Neutrals" },
  { id: "pepper", name: "Pepper", hex: "#2C2422", family: "Neutrals" },
  { id: "black", name: "Black", hex: "#1A1A1A", family: "Neutrals" },

  // Warm earth
  { id: "khaki", name: "Khaki", hex: "#C3B091", family: "Warm earth" },
  { id: "espresso", name: "Espresso", hex: "#3C2415", family: "Warm earth" },
  { id: "cumin", name: "Cumin", hex: "#8B5E3C", family: "Warm earth" },
  { id: "yam", name: "Yam", hex: "#E07A45", family: "Warm earth" },
  { id: "terracotta", name: "Terracotta", hex: "#C4704B", family: "Warm earth" },
  { id: "brick", name: "Brick", hex: "#A14A32", family: "Warm earth" },
  { id: "paprika", name: "Paprika", hex: "#C45C26", family: "Warm earth" },
  { id: "cognac", name: "Cognac", hex: "#9A5B34", family: "Warm earth" },

  // Reds & berries
  { id: "red", name: "Red", hex: "#C41E3A", family: "Reds & berries" },
  { id: "crimson", name: "Crimson", hex: "#9B1B30", family: "Reds & berries" },
  { id: "watermelon", name: "Watermelon", hex: "#E85A71", family: "Reds & berries" },
  { id: "berry", name: "Berry", hex: "#8B2252", family: "Reds & berries" },
  { id: "wine", name: "Wine", hex: "#722F37", family: "Reds & berries" },
  { id: "crunchberry", name: "Crunchberry", hex: "#C23B6E", family: "Reds & berries" },
  { id: "maroon", name: "Maroon", hex: "#6B2D3C", family: "Reds & berries" },

  // Blues
  { id: "light-blue", name: "Light Blue", hex: "#A8C5D4", family: "Blues" },
  { id: "chambray", name: "Chambray", hex: "#7BA3B8", family: "Blues" },
  { id: "blue-jean", name: "Blue Jean", hex: "#5B7C99", family: "Blues" },
  { id: "flo-blue", name: "Flo Blue", hex: "#4A7BA7", family: "Blues" },
  { id: "denim", name: "Denim", hex: "#3B5A7A", family: "Blues" },
  { id: "true-navy", name: "True Navy", hex: "#1B2A4A", family: "Blues" },
  { id: "bright-navy", name: "Bright Navy", hex: "#243B6B", family: "Blues" },
  { id: "royal", name: "Royal", hex: "#2F5AA8", family: "Blues" },
  { id: "lagoon", name: "Lagoon", hex: "#4A9B8C", family: "Blues" },

  // Greens
  { id: "chalky-mint", name: "Chalky Mint", hex: "#A8D5C5", family: "Greens" },
  { id: "seafoam", name: "Seafoam", hex: "#93C5C0", family: "Greens" },
  { id: "island-green", name: "Island Green", hex: "#2E8B7A", family: "Greens" },
  { id: "sage", name: "Sage", hex: "#9CAF88", family: "Greens" },
  { id: "moss", name: "Moss", hex: "#6B7C4C", family: "Greens" },
  { id: "olive", name: "Olive", hex: "#5C6B3A", family: "Greens" },
  { id: "bay", name: "Bay", hex: "#5A7A6B", family: "Greens" },
  { id: "forest", name: "Forest", hex: "#2F4A3C", family: "Greens" },

  // Yellows & golds
  { id: "butter", name: "Butter", hex: "#F5E6A8", family: "Yellows & golds" },
  { id: "banana", name: "Banana", hex: "#F5D76E", family: "Yellows & golds" },
  { id: "mustard", name: "Mustard", hex: "#D4A017", family: "Yellows & golds" },
  { id: "gold", name: "Gold", hex: "#C9A227", family: "Yellows & golds" },
  { id: "melon", name: "Melon", hex: "#F4A896", family: "Yellows & golds" },

  // Pinks & violets
  { id: "blush", name: "Blush", hex: "#F4C7C3", family: "Pinks & violets" },
  { id: "orchid", name: "Orchid", hex: "#B565A7", family: "Pinks & violets" },
  { id: "violet", name: "Violet", hex: "#6B5B95", family: "Pinks & violets" },
  { id: "lilac", name: "Lilac", hex: "#C8A2C8", family: "Pinks & violets" },
  { id: "mauve", name: "Mauve", hex: "#9A6B7A", family: "Pinks & violets" },
]

export function swatchTextTone(hex: string): "light" | "dark" {
  const clean = hex.replace("#", "").padEnd(6, "0").slice(0, 6)
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0
  // Relative luminance threshold for readable labels on swatches
  const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return luma > 0.62 ? "dark" : "light"
}

/** Seasonal outfit-palette suggestions built from chart swatch ids. */
export type ApparelSeason =
  | "Winter"
  | "Summer"
  | "Spring"
  | "Autumn"
  | "Year-round"

export interface ApparelSeasonCombo {
  id: string
  season: ApparelSeason
  name: string
  note: string
  swatchIds: string[]
}

export const APPAREL_SEASONS: ApparelSeason[] = [
  "Winter",
  "Summer",
  "Spring",
  "Autumn",
  "Year-round",
]

export const APPAREL_SEASON_COMBOS: ApparelSeasonCombo[] = [
  // Winter — cool depth, high contrast
  {
    id: "winter-navy-ivory",
    season: "Winter",
    name: "Navy & Ivory",
    note: "Crisp winter base — tailored coats over cream knits.",
    swatchIds: ["true-navy", "ivory", "charcoal"],
  },
  {
    id: "winter-charcoal-crimson",
    season: "Winter",
    name: "Charcoal & Crimson",
    note: "Deep neutrals with a sharp holiday accent.",
    swatchIds: ["charcoal", "crimson", "ash"],
  },
  {
    id: "winter-black-berry",
    season: "Winter",
    name: "Black, Berry & Bone",
    note: "Evening contrast with a soft bone break.",
    swatchIds: ["black", "berry", "bone"],
  },
  {
    id: "winter-forest-wine",
    season: "Winter",
    name: "Forest & Wine",
    note: "Cool evergreen layered with jewel wine.",
    swatchIds: ["forest", "wine", "granite"],
  },

  // Summer — light, airy, coastal
  {
    id: "summer-chambray-white",
    season: "Summer",
    name: "Chambray & White",
    note: "Easy weekend denim blues against bright white.",
    swatchIds: ["chambray", "white", "light-blue"],
  },
  {
    id: "summer-seafoam-blush",
    season: "Summer",
    name: "Seafoam & Blush",
    note: "Soft coastal pastels for warm days.",
    swatchIds: ["seafoam", "blush", "ivory"],
  },
  {
    id: "summer-lagoon-bone",
    season: "Summer",
    name: "Lagoon & Bone",
    note: "Teal-tinged blue with sun-washed bone.",
    swatchIds: ["lagoon", "bone", "chalky-mint"],
  },
  {
    id: "summer-banana-white",
    season: "Summer",
    name: "Banana, White & Denim",
    note: "Playful sunny accent grounded by denim.",
    swatchIds: ["banana", "white", "denim"],
  },

  // Spring — fresh, clear, floral
  {
    id: "spring-mint-butter",
    season: "Spring",
    name: "Chalky Mint & Butter",
    note: "Fresh green lifted by soft yellow light.",
    swatchIds: ["chalky-mint", "butter", "white"],
  },
  {
    id: "spring-lilac-ivory",
    season: "Spring",
    name: "Lilac & Ivory",
    note: "Soft floral violet on an ivory base.",
    swatchIds: ["lilac", "ivory", "sage"],
  },
  {
    id: "spring-watermelon-bone",
    season: "Spring",
    name: "Watermelon & Bone",
    note: "Clear coral-pink for early warmer days.",
    swatchIds: ["watermelon", "bone", "light-blue"],
  },
  {
    id: "spring-orchid-seafoam",
    season: "Spring",
    name: "Orchid & Seafoam",
    note: "Blooming orchid against cool seafoam.",
    swatchIds: ["orchid", "seafoam", "ash"],
  },

  // Autumn — warm earth, harvest
  {
    id: "autumn-terracotta-cognac",
    season: "Autumn",
    name: "Terracotta & Cognac",
    note: "Classic fall leather-and-knit warmth.",
    swatchIds: ["terracotta", "cognac", "bone"],
  },
  {
    id: "autumn-olive-mustard",
    season: "Autumn",
    name: "Olive & Mustard",
    note: "Muted field green with harvest gold.",
    swatchIds: ["olive", "mustard", "espresso"],
  },
  {
    id: "autumn-wine-gold",
    season: "Autumn",
    name: "Wine, Gold & Pepper",
    note: "Rich wine with soft gold for cooler evenings.",
    swatchIds: ["wine", "gold", "pepper"],
  },
  {
    id: "autumn-cumin-yam",
    season: "Autumn",
    name: "Cumin, Yam & Khaki",
    note: "Spiced earth tones for transitional layers.",
    swatchIds: ["cumin", "yam", "khaki"],
  },

  // Year-round — dependable closet anchors
  {
    id: "year-navy-white",
    season: "Year-round",
    name: "True Navy & White",
    note: "The evergreen closet pairing — works every month.",
    swatchIds: ["true-navy", "white", "grey"],
  },
  {
    id: "year-charcoal-ivory",
    season: "Year-round",
    name: "Charcoal & Ivory",
    note: "Soft contrast neutrals for any climate.",
    swatchIds: ["charcoal", "ivory", "denim"],
  },
  {
    id: "year-black-bone",
    season: "Year-round",
    name: "Black, Bone & Blue Jean",
    note: "Universal anchors with a denim bridge.",
    swatchIds: ["black", "bone", "blue-jean"],
  },
]

export function resolveComboSwatches(
  combo: ApparelSeasonCombo,
): ApparelColorSwatch[] {
  return combo.swatchIds
    .map((id) => APPAREL_COLOR_CHART.find((c) => c.id === id))
    .filter((c): c is ApparelColorSwatch => Boolean(c))
}
