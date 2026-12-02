import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`glass rounded-card ${className}`}>{children}</div>;
}

/** A glass card holding rows separated by hairlines. Put <ListRow>s inside. */
export function List({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <ul className={`glass rounded-[26px] px-2 py-1 [&>li+li]:border-t [&>li+li]:border-hairline ${className}`}>
      {children}
    </ul>
  );
}

export function ListRow({
  leading,
  title,
  meta,
  trailing,
  muted = false,
}: {
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  /** Completed/archived style: muted and struck through. */
  muted?: boolean;
}) {
  return (
    <li className={`flex min-h-14 items-center gap-1 py-0.5 pr-2 ${leading ? "pl-0" : "pl-3"}`}>
      {leading}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5">
        <span className={`text-base font-medium ${muted ? "text-muted line-through" : "text-ink"}`}>{title}</span>
        {meta && <span className="text-[13px] text-muted">{meta}</span>}
      </div>
      {trailing}
    </li>
  );
}

export function SectionLabel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={`px-1 text-[13px] font-semibold text-muted ${className}`}>{children}</h2>;
}
