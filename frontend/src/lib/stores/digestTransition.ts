import { writable } from "svelte/store";
import { browser } from "$app/environment";

export type DigestTransitionDirection = "open" | "close";

export const activeDigestTransitionId = writable<string | null>(null);

let transitionSeq = 0;

export function startDigestTransition(
  digestId: string,
  direction: DigestTransitionDirection,
): number {
  const seq = ++transitionSeq;
  activeDigestTransitionId.set(digestId);
  if (browser) {
    document.documentElement.dataset.digestTransition = direction;
  }
  return seq;
}

export function finishDigestTransition(seq: number): void {
  if (seq !== transitionSeq) return;
  activeDigestTransitionId.set(null);
  if (browser) {
    delete document.documentElement.dataset.digestTransition;
  }
}
