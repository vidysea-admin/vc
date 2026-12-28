"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminApiError } from "./client";

export function messageOf(e: unknown): string {
  return e instanceof AdminApiError ? e.message : "Something went wrong. Try again.";
}

/** What was loaded, stamped with the key it was loaded for. */
export interface Loaded<T> {
  key: string;
  data: T | null;
  error: string | null;
}

/** 28 Dec: data and error are shown only when they belong to the CURRENT key, so a change of site or month never shows the old one's figures for a render; until the new load lands it counts as loading. */
export function viewFor<T>(res: Loaded<T> | null, key: string, fetching: boolean): { data: T | null; error: string | null; loading: boolean } {
  const own = res !== null && res.key === key;
  return { data: own ? res.data : null, error: own ? res.error : null, loading: fetching || !own };
}

/** Loads on mount and whenever `key` changes; `reload()` forces a refresh. A stale response from an older key is dropped, and never shown against a newer key. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [res, setRes] = useState<Loaded<T> | null>(null);
  const [fetching, setFetching] = useState(true);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let cancelled = false;
    setFetching(true);
    loadRef
      .current()
      .then(v => {
        if (!cancelled) setRes({ key, data: v, error: null });
      })
      .catch(e => {
        if (!cancelled) setRes(r => ({ key, data: r !== null && r.key === key ? r.data : null, error: messageOf(e) }));
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, tick]);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const setError = useCallback((error: string | null) => setRes(r => ({ key, data: r !== null && r.key === key ? r.data : null, error })), [key]);
  return { ...viewFor(res, key, fetching), reload, setError };
}

/** Runs one write at a time: busy flag, the fixed-sentence error for a failure, and a callback on success. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}
