import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "./AuthProvider";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === "loading") return <FullScreenSpinner />;
  if (state.status !== "signed-in") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}
