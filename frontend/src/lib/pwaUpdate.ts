import { useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";

/*
 * Checks for a new app version when the app opens, comes back to the foreground, and every hour.
 * When one is ready, `useUpdateReady()` turns true and the UpdateBanner offers a Reload button.
 */
let ready = false;
const listeners = new Set<() => void>();
let updateSW: ((reload?: boolean) => Promise<void>) | undefined;

function setReady() {
  ready = true;
  listeners.forEach((l) => l());
}

export function startUpdateWatcher() {
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh: setReady,
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => {
        if (navigator.onLine) reg.update().catch(() => {});
      };
      setInterval(check, 60 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
    },
  });
}

export function reloadForUpdate() {
  if (updateSW) updateSW(true).catch(() => window.location.reload());
  else window.location.reload();
}

export function useUpdateReady() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => ready,
  );
}
