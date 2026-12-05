import { flushSync } from "svelte";
import { writable, type Writable } from "svelte/store";
import { browser } from "$app/environment";

export interface SheetTransition<D extends string> {
  activeId: Writable<string | null>;
  start: (id: string, direction: D) => number;
  finish: (seq: number) => void;
}

export function createSheetTransition<D extends string>(
  datasetKey: string,
): SheetTransition<D> {
  const activeId = writable<string | null>(null);
  let transitionSeq = 0;

  function start(id: string, direction: D): number {
    const seq = ++transitionSeq;
    activeId.set(id);
    if (browser) {
      document.documentElement.dataset[datasetKey] = direction;
    }
    return seq;
  }

  function finish(seq: number): void {
    if (seq !== transitionSeq) return;
    activeId.set(null);
    if (browser) {
      delete document.documentElement.dataset[datasetKey];
    }
  }

  return { activeId, start, finish };
}

export function supportsViewTransition(): boolean {
  return (
    browser &&
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function runSheetTransition<D extends string>(
  transition: SheetTransition<D>,
  id: string,
  direction: D,
  update: () => void | Promise<void>,
  onFallback: () => void = () => {
    void update();
  },
): boolean {
  if (!supportsViewTransition()) {
    onFallback();
    return false;
  }

  const seq = transition.start(id, direction);
  flushSync();

  try {
    const vt = document.startViewTransition(async () => {
      await update();
    });
    vt.finished.catch(() => {}).finally(() => {
      transition.finish(seq);
    });
    return true;
  } catch {
    transition.finish(seq);
    onFallback();
    return false;
  }
}
