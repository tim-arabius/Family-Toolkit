import { lazy, Suspense } from "react";
import { createBrowserRouter, RouterProvider } from "react-router";
import { AuthProvider } from "@/auth/AuthProvider";
import { RequireAuth } from "@/auth/RequireAuth";
import { LoginPage } from "@/auth/LoginPage";
import { Layout } from "@/components/Layout";
import { DashboardPage } from "@/pages/DashboardPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { RemindersPage } from "@/pages/RemindersPage";
import { TodosPage } from "@/todos/TodosPage";
import { ToolPage } from "@/pages/ToolPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";

const FollowPage = lazy(() => import("@/tools/travel/FollowPage"));
const ConnectPage = lazy(() => import("@/pages/ConnectPage"));

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  // Public trip itinerary for followers: no sign-in.
  {
    path: "/f/:token",
    element: (
      <Suspense fallback={<FullScreenSpinner />}>
        <FollowPage />
      </Suspense>
    ),
  },
  // Connecting Claude (sign in + allow); reached from the connector's sign-in endpoint.
  {
    path: "/connect",
    element: (
      <Suspense fallback={<FullScreenSpinner />}>
        <ConnectPage />
      </Suspense>
    ),
  },
  {
    // Top-level screens share the wallpaper and floating tab bar.
    element: (
      <RequireAuth>
        <Layout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "todos/*", element: <TodosPage /> },
      { path: "reminders", element: <RemindersPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
  // Tools are full-screen with their own accent-lit wallpaper, and may define nested routes.
  {
    path: "tools/:toolId/*",
    element: (
      <RequireAuth>
        <ToolPage />
      </RequireAuth>
    ),
  },
  {
    path: "*",
    element: (
      <RequireAuth>
        <NotFoundPage />
      </RequireAuth>
    ),
  },
]);

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
