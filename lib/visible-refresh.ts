"use client";

import { useEffect, useRef } from "react";

export const VISIBLE_REFRESH_MS = 4000;

export function useVisibleRefresh(refresh: () => void, intervalMs = VISIBLE_REFRESH_MS) {
  const refreshRef = useRef(refresh);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    let timer: number | undefined;

    const run = () => {
      if (document.visibilityState === "visible") refreshRef.current();
    };

    const stop = () => {
      if (timer) window.clearInterval(timer);
      timer = undefined;
    };

    const start = () => {
      stop();
      if (document.visibilityState !== "visible") return;
      timer = window.setInterval(run, intervalMs);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshRef.current();
        start();
        return;
      }
      stop();
    };

    const onFocus = () => refreshRef.current();
    const onMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === "object" && event.data.type === "sojindam-refresh") {
        refreshRef.current();
      }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    navigator.serviceWorker?.addEventListener("message", onMessage);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [intervalMs]);
}
