import { describe, expect, it } from "bun:test";
import { isTopScrollLockedModal, lockDialogScroll, lockModalScroll } from "../src/lib/modalScrollLock";

function createPage() {
  const properties = new Map<string, { value: string; priority: string }>();
  const style = {
    getPropertyValue: (name: string) => properties.get(name)?.value ?? "",
    getPropertyPriority: (name: string) => properties.get(name)?.priority ?? "",
    setProperty(name: string, value: string, priority = "") {
      this.removeProperty(name);
      if (value) properties.set(name, { value, priority });
    },
    removeProperty(name: string) {
      properties.delete(name);
      if (name === "overflow") {
        properties.delete("overflow-x");
        properties.delete("overflow-y");
      }
    },
  };
  const ownerDocument = { body: { style } };
  return { style, createModal: () => ({ ownerDocument }) as unknown as HTMLElement };
}

describe("modal scroll lock", () => {
  it("restores the previous inline overflow and its priority after the last modal closes", () => {
    const { style, createModal } = createPage();
    style.setProperty("overflow", "auto scroll", "important");
    const first = createModal();
    const second = createModal();
    const firstLock = lockModalScroll(first);
    const secondLock = lockModalScroll(second);

    expect(style.getPropertyValue("overflow")).toBe("hidden");
    expect(isTopScrollLockedModal(first)).toBe(false);
    expect(isTopScrollLockedModal(second)).toBe(true);

    firstLock.destroy();
    expect(style.getPropertyValue("overflow")).toBe("hidden");

    secondLock.destroy();
    expect(style.getPropertyValue("overflow")).toBe("auto scroll");
    expect(style.getPropertyPriority("overflow")).toBe("important");
  });

  it("restores independently declared overflow axes", () => {
    const { style, createModal } = createPage();
    style.setProperty("overflow-x", "clip");
    style.setProperty("overflow-y", "scroll", "important");

    const lock = lockModalScroll(createModal());
    lock.destroy();

    expect(style.getPropertyValue("overflow-x")).toBe("clip");
    expect(style.getPropertyPriority("overflow-x")).toBe("");
    expect(style.getPropertyValue("overflow-y")).toBe("scroll");
    expect(style.getPropertyPriority("overflow-y")).toBe("important");
  });

  it("tracks the native open attribute and releases the lock on removal", () => {
    const { style, createModal } = createPage();
    const dialog = Object.assign(createModal(), { open: false }) as HTMLDialogElement;
    const originalObserver = globalThis.MutationObserver;
    let update: (() => void) | undefined;

    class TestObserver {
      constructor(callback: () => void) {
        update = callback;
      }
      observe() {}
      disconnect() {
        update = undefined;
      }
    }

    globalThis.MutationObserver = TestObserver as unknown as typeof MutationObserver;
    try {
      const action = lockDialogScroll(dialog);
      expect(style.getPropertyValue("overflow")).toBe("");

      dialog.open = true;
      update?.();
      expect(style.getPropertyValue("overflow")).toBe("hidden");

      dialog.open = false;
      update?.();
      expect(style.getPropertyValue("overflow")).toBe("");

      dialog.open = true;
      update?.();
      expect(style.getPropertyValue("overflow")).toBe("hidden");

      action.destroy();
      expect(style.getPropertyValue("overflow")).toBe("");
      expect(update).toBe(undefined);
    } finally {
      globalThis.MutationObserver = originalObserver;
    }
  });
});
