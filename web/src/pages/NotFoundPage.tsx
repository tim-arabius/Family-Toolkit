import { Link } from "react-router";
import { SearchX } from "lucide-react";
import { EmptyState, Wallpaper } from "@/ui";

export function NotFoundPage() {
  return (
    <div className="p-5 pt-16">
      <Wallpaper />
      <EmptyState icon={SearchX} title="Nothing here">
        <Link to="/" className="text-ink underline">
          Back to dashboard
        </Link>
      </EmptyState>
    </div>
  );
}
