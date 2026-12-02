import { Star } from "lucide-react";

/** 44px star toggle for favorites. */
export function StarButton({
  name,
  on,
  onToggle,
}: {
  name: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={
        on ? `Remove ${name} from favorites` : `Add ${name} to favorites`
      }
      onClick={onToggle}
      className="flex size-11 shrink-0 items-center justify-center rounded-full"
    >
      <Star
        className={`size-5 transition ${on ? "fill-accent text-accent drop-shadow-[0_0_6px_color-mix(in_srgb,var(--color-accent)_60%,transparent)]" : "text-muted"}`}
        strokeWidth={1.8}
      />
    </button>
  );
}
