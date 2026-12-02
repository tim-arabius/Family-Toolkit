import { Suspense } from "react";
import { useNavigate, useParams } from "react-router";
import { House } from "lucide-react";
import { findTool } from "@/tools/registry";
import { toolAccent } from "@/tools/types";
import { AccentScope, IconButton, ToolTile, Wallpaper } from "@/ui";
import { ScreenHeader } from "@/components/ScreenHeader";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";
import { NotFoundPage } from "./NotFoundPage";
import { useUser } from "@/auth/AuthProvider";
import { FlightModeBar } from "@/tools/travel/flightmode";

/** Shell for every tool: sets the accent, lights the wallpaper with it, renders the standard header. */
export function ToolPage() {
  const tool = findTool(useParams().toolId);
  const navigate = useNavigate();
  const user = useUser();
  if (!tool) return <NotFoundPage />;
  const Tool = tool.component;

  return (
    <AccentScope
      accent={toolAccent(tool)}
      className="relative mx-auto flex min-h-dvh w-full max-w-3xl flex-col pt-[env(safe-area-inset-top)]"
    >
      <Wallpaper tinted />
      <ScreenHeader
        title={tool.name}
        leading={<ToolTile icon={tool.icon} size="sm" />}
        trailing={
          // One tap back to the dashboard from anywhere inside a tool (Back only goes one screen).
          <IconButton label="Dashboard" onClick={() => navigate("/")}>
            <House className="size-5" />
          </IconButton>
        }
      />
      <main className="flex flex-1 flex-col gap-[18px] px-5 pt-3.5 pb-[calc(32px+env(safe-area-inset-bottom))]">
        <Suspense fallback={<FullScreenSpinner />}>
          <Tool />
        </Suspense>
      </main>
      <FlightModeBar uid={user.uid} aboveTabBar={false} />
    </AccentScope>
  );
}
