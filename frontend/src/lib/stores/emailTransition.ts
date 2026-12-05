import { writable } from "svelte/store";
import { browser } from "$app/environment";

export type EmailTransitionDirection = "open" | "close" | "modal-open" | "modal-close";

export const activeEmailTransitionId = writable<string | null>(null);

let transitionSeq = 0;

export function startEmailTransition(
  emailId: string,
  direction: EmailTransitionDirection,
): number {
  const seq = ++transitionSeq;
  activeEmailTransitionId.set(emailId);
  if (browser) {
    document.documentElement.dataset.emailTransition = direction;
  }
  return seq;
}

export function finishEmailTransition(seq: number): void {
  if (seq !== transitionSeq) return;
  activeEmailTransitionId.set(null);
  if (browser) {
    delete document.documentElement.dataset.emailTransition;
  }
}
