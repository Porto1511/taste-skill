"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/*
  Forms keep what's been entered.  A draft of the form (text, ticks, photos
  and signatures) is saved on this phone as it's filled in, so going back,
  losing signal or the phone locking doesn't lose anything.  It's cleared once
  the form is signed and sent.  Drafts live only on this device (IndexedDB).
*/

const DB = "msw-drafts";
const STORE = "drafts";
const MAX_AGE = 14 * 24 * 60 * 60 * 1000;

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function loadDraft<T>(key: string): Promise<T | null> {
  try {
    const v = await run<{ at: number; data: T } | undefined>("readonly", (s) => s.get(key));
    if (!v || Date.now() - v.at > MAX_AGE) return null;
    return v.data;
  } catch { return null; }
}
export async function saveDraft<T>(key: string, data: T) {
  try { await run("readwrite", (s) => s.put({ at: Date.now(), data }, key)); } catch { /* private mode etc. */ }
}
export async function clearDraft(key: string) {
  try { await run("readwrite", (s) => s.delete(key)); } catch { /* ignore */ }
}

/**
 * Save `snapshot` as the user types; on first load, hand any saved draft to
 * `restore`.  Returns whether a draft was brought back, and `discard()`.
 */
export function useFormDraft<T>(key: string, snapshot: T, restore: (draft: T) => void) {
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const restoreRef = useRef(restore);
  const stopped = useRef(false);
  useEffect(() => { restoreRef.current = restore; });

  useEffect(() => {
    let live = true;
    loadDraft<T>(key).then((d) => {
      if (!live) return;
      if (d) { restoreRef.current(d); setRestored(true); }
      setReady(true);
    });
    return () => { live = false; };
  }, [key]);

  useEffect(() => {
    if (!ready || stopped.current) return;
    const t = setTimeout(() => { if (!stopped.current) void saveDraft(key, snapshot); }, 400);
    return () => clearTimeout(t);
  }, [key, ready, snapshot]);

  // Leaving the page (or the app being closed) saves straight away, not after the pause.
  const latest = useRef({ snapshot, ready });
  useEffect(() => { latest.current = { snapshot, ready }; });
  useEffect(() => {
    const flush = () => { if (latest.current.ready && !stopped.current) void saveDraft(key, latest.current.snapshot); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [key]);

  /** Throw the draft away (after sending, or "Start again"); nothing more is saved. */
  const discard = useCallback(async () => { stopped.current = true; await clearDraft(key); setRestored(false); }, [key]);
  return { restored, discard, ready };
}

/**
 * Steps inside a form follow the phone's back button: back goes to the
 * previous step instead of leaving the form.  Each step is a "?step=N" entry
 * in the history, which the app's own navigation handles without reloading.
 */
const stepOf = () => Number(new URLSearchParams(window.location.search).get("step")) || 1;
const urlFor = (n: number) => {
  const u = new URL(window.location.href);
  if (n > 1) u.searchParams.set("step", String(n)); else u.searchParams.delete("step");
  return u.pathname + u.search + u.hash;
};

export function useFormSteps<S extends number>(initial: S, onChange?: () => void) {
  const [step, setStepState] = useState<S>(initial);
  const stepRef = useRef(step);
  useEffect(() => { stepRef.current = step; });

  useEffect(() => {
    // Opened straight on a later step with nothing to show: start at the beginning.
    if (stepOf() !== 1 && stepRef.current === 1) window.history.replaceState(null, "", urlFor(1));
    const onPop = () => {
      setStepState(stepOf() as S);
      onChange?.();
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [onChange]);

  /** Go forward (adds a back-button entry) or back (same as the phone's back button). */
  const go = useCallback((n: S) => {
    onChange?.();
    if (n > stepRef.current) {
      for (let s = stepRef.current + 1; s <= n; s++) window.history.pushState(null, "", urlFor(s));
      setStepState(n);
      window.scrollTo({ top: 0 });
    } else if (n < stepRef.current) {
      if (stepOf() === stepRef.current) window.history.go(n - stepRef.current);
      else { setStepState(n); window.scrollTo({ top: 0 }); }
    }
  }, [onChange]);

  return { step, go };
}
