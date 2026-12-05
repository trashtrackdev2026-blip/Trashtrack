import { useSyncExternalStore } from "react";

export const DASHBOARD_DESKTOP_QUERY = "(min-width: 48rem)";
const desktopSnapshot = () => window.matchMedia(DASHBOARD_DESKTOP_QUERY).matches;
const serverSnapshot = () => true;

function subscribe(callback: () => void) {
  const viewport = window.matchMedia(DASHBOARD_DESKTOP_QUERY);
  viewport.addEventListener("change", callback);
  return () => viewport.removeEventListener("change", callback);
}

export function useDashboardDesktop() {
  return useSyncExternalStore(subscribe, desktopSnapshot, serverSnapshot);
}
