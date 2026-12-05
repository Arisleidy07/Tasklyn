"use client";

import { useEffect } from "react";

export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // In development chunks are not content-hashed, so a cache-first SW serves
    // stale modules ("module factory is not available"). Remove it instead.
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
      return;
    }
    {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          // Check for a new deploy when the app comes back to the foreground
          // (instead of polling every minute in the background).
          const checkForUpdate = () => {
            if (document.visibilityState === "visible") void reg.update().catch(() => {});
          };
          document.addEventListener("visibilitychange", checkForUpdate);

          // If a new SW is waiting, skip waiting to activate it now
          if (reg.waiting) {
            reg.waiting.postMessage({ type: "SKIP_WAITING" });
          }
          reg.addEventListener("updatefound", () => {
            const newSW = reg.installing;
            newSW?.addEventListener("statechange", () => {
              if (
                newSW.state === "installed" &&
                navigator.serviceWorker.controller
              ) {
                newSW.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => {});
    }
  }, []);

  return null;
}
