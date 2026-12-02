/** Accent colours from the theme. Each tool picks one (defaults to its category's). */
export const accents = {
  brand: "#818cf8",
  amber: "#fbbf24",
  rose: "#fb7185",
  emerald: "#34d399",
  sky: "#38bdf8",
  violet: "#a78bfa",
} as const;
export type Accent = keyof typeof accents;
