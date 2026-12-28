/**
 * Reports a resident has saved (the bookmark on a post), kept on this
 * device only. Nothing about it is sent to the server.
 */
const KEY = "kili_saved_issue_ids";
const EVENT = "kili-saved-change";

export function getSavedIds(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

export function isSaved(id: string): boolean {
  return getSavedIds().includes(String(id));
}

export function toggleSaved(id: string): boolean {
  const ids = getSavedIds();
  const key = String(id);
  const next = ids.includes(key) ? ids.filter((x) => x !== key) : [key, ...ids].slice(0, 200);
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
  return next.includes(key);
}

export function onSavedChange(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
