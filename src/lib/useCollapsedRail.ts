import { useCallback, useEffect, useState } from "react";

/**
 * Whether a docked sidebar is folded down to icons.
 *
 * The choice is kept on this device per rail (resident, council, admin), and
 * Ctrl/Cmd + B toggles it, as in most editors. On small screens the rail is a
 * drawer and is never folded, so `collapsed` is false there.
 */
export function useCollapsedRail(storageKey: string, docked: boolean) {
  const [preference, setPreference] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "true";
    } catch {
      return false;
    }
  });

  const toggle = useCallback(() => {
    setPreference((current) => {
      try {
        localStorage.setItem(storageKey, String(!current));
      } catch {
        /* private mode: keep it for this visit only */
      }
      return !current;
    });
  }, [storageKey]);

  useEffect(() => {
    if (!docked) return;
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "b") {
        const target = event.target as HTMLElement | null;
        if (target?.closest("input, textarea, [contenteditable='true']")) return;
        event.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [docked, toggle]);

  return { collapsed: docked && preference, toggle };
}
