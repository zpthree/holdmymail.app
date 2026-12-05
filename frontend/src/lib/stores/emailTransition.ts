import { createSheetTransition } from "$lib/stores/sheetTransition";

export type EmailTransitionDirection =
  | "open"
  | "close"
  | "modal-open"
  | "modal-close";

export const emailSheetTransition =
  createSheetTransition<EmailTransitionDirection>("emailTransition");

export const activeEmailTransitionId = emailSheetTransition.activeId;
export const startEmailTransition = emailSheetTransition.start;
export const finishEmailTransition = emailSheetTransition.finish;
