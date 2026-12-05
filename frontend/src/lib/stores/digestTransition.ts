import { createSheetTransition } from "$lib/stores/sheetTransition";

export type DigestTransitionDirection = "open" | "close";

export const digestSheetTransition =
  createSheetTransition<DigestTransitionDirection>("digestTransition");

export const activeDigestTransitionId = digestSheetTransition.activeId;
export const startDigestTransition = digestSheetTransition.start;
export const finishDigestTransition = digestSheetTransition.finish;
