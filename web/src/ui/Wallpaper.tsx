/**
 * The softly lit backdrop that glass panels sit on. Pinned behind the page.
 * Radial gradients (not blurred elements) keep it cheap to draw on phones.
 * `tinted` lights the top-left with the current accent (used on tool screens).
 */
export function Wallpaper({ tinted = false }: { tinted?: boolean }) {
  const lead = tinted ? "var(--color-accent)" : "#6366f1";
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 bg-ground"
      style={{
        backgroundImage: [
          `radial-gradient(circle at 8% 4%, color-mix(in srgb, ${lead} 46%, transparent) 0, transparent 42%)`,
          "radial-gradient(circle at 96% 38%, rgb(56 189 248 / 0.24) 0, transparent 36%)",
          `radial-gradient(circle at 4% 78%, ${tinted ? `color-mix(in srgb, ${lead} 26%, transparent)` : "rgb(244 63 94 / 0.24)"} 0, transparent 38%)`,
          "radial-gradient(circle at 92% 96%, rgb(52 211 153 / 0.18) 0, transparent 36%)",
        ].join(","),
      }}
    />
  );
}
