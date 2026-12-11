"use client";

import { useEffect } from "react";

// Production only: in dev a cached worker would serve stale assets over hot reload.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((error) => console.error("Service worker registration failed", error));
  }, []);

  return null;
}
