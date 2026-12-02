import { useId } from "react";

/**
 * The Toolbox logo ("Stack"): three glass tiles fanned out in the tool colours
 * on deep navy. Same artwork as web/public/favicon.svg and the app icons.
 */
export function BrandMark({ size = 32 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="shrink-0"
      style={{ filter: size >= 48 ? "drop-shadow(0 10px 24px rgb(0 0 0 / 0.45))" : undefined }}
    >
      <defs>
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1E2550" />
          <stop offset="1" stopColor="#0A0E1F" />
        </linearGradient>
        <radialGradient id={`${id}glow`} cx="0.3" cy="0.2" r="0.8">
          <stop offset="0" stopColor="#818CF8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#818CF8" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}clip`}>
          <rect width="100" height="100" rx="23" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}clip)`}>
        <rect width="100" height="100" fill={`url(#${id}bg)`} />
        <rect width="100" height="100" fill={`url(#${id}glow)`} />
        <rect
          x="44"
          y="18"
          width="38"
          height="38"
          rx="11"
          fill="#38BDF8"
          fillOpacity="0.75"
          stroke="#fff"
          strokeOpacity="0.45"
        />
        <rect
          x="31"
          y="31"
          width="38"
          height="38"
          rx="11"
          fill="#FBBF24"
          fillOpacity="0.8"
          stroke="#fff"
          strokeOpacity="0.5"
        />
        <rect
          x="18"
          y="44"
          width="38"
          height="38"
          rx="11"
          fill="#FB7185"
          fillOpacity="0.92"
          stroke="#fff"
          strokeOpacity="0.6"
        />
        <rect x="19" y="45" width="36" height="12" rx="10" fill="#fff" fillOpacity="0.22" />
      </g>
      <rect x="0.5" y="0.5" width="99" height="99" rx="22.5" fill="none" stroke="#fff" strokeOpacity="0.14" />
    </svg>
  );
}
