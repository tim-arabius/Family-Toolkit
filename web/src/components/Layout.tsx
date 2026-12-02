import { Link, NavLink, Outlet } from "react-router";
import { Bell, House, ListTodo, Settings } from "lucide-react";
import { BrandMark, Wallpaper } from "@/ui";
import { useUser } from "@/auth/AuthProvider";
import { FlightModeBar } from "@/tools/travel/flightmode";

/** Chrome for the top-level screens (dashboard, reminders, settings): wallpaper + floating tab bar. */
export function Layout() {
  return (
    <div className="relative mx-auto flex min-h-dvh max-w-3xl flex-col pt-[env(safe-area-inset-top)]">
      <Wallpaper />
      <div className="flex flex-1 flex-col pb-[calc(112px+env(safe-area-inset-bottom))]">
        <Outlet />
      </div>
      <FlightModeBar uid={useUser().uid} aboveTabBar />
      <TabBar />
    </div>
  );
}

const tabs = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/todos", label: "To-dos", icon: ListTodo, end: false },
  { to: "/reminders", label: "Alerts", icon: Bell, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
] as const;

function TabBar() {
  return (
    <nav
      aria-label="Main"
      className="glass-thick fixed bottom-[calc(20px+env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-full p-1.5"
    >
      {tabs.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `flex h-[52px] w-[76px] flex-col items-center justify-center gap-[3px] rounded-full transition ${
              isActive ? "glass-selected text-ink" : "text-muted hover:text-ink"
            }`
          }
        >
          <Icon className="size-5" aria-hidden="true" />
          <span className="text-[11px] font-semibold">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

/** Header for the dashboard: logo + name, settings shortcut. */
export function AppHeader() {
  return (
    <header className="flex items-center justify-between px-5 pt-4 pb-2">
      <Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight">
        <BrandMark size={32} />
        Toolbox
      </Link>
      <Link
        to="/settings"
        aria-label="Settings"
        className="glass-thin flex size-11 items-center justify-center rounded-full text-ink transition hover:bg-white/12 active:scale-95"
      >
        <Settings className="size-5" />
      </Link>
    </header>
  );
}
