import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { ChevronLeft } from "lucide-react";
import { IconButton } from "@/ui";

/** Standard screen header: round glass back button, optional tile, title, one trailing status or action. */
export function ScreenHeader({
  title,
  leading,
  trailing,
  back = true,
}: {
  title: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Show the back button (top-level tab screens don't need one). */
  back?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <header className="flex items-center gap-2.5 px-5 pt-4 pb-2">
      {back && (
        <IconButton label="Back" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/"))}>
          <ChevronLeft className="size-[22px]" />
        </IconButton>
      )}
      {leading}
      <h1 className={`min-w-0 flex-1 truncate text-2xl font-bold tracking-tight ${back ? "" : "pl-1 text-[34px]"}`}>
        {title}
      </h1>
      {trailing}
    </header>
  );
}

/** Small thin-glass status pill for ScreenHeader's trailing slot (e.g. "3 open"). */
export function StatusPill({ children }: { children: ReactNode }) {
  return <span className="glass-thin rounded-full px-3 py-1.5 text-[13px] font-semibold">{children}</span>;
}
