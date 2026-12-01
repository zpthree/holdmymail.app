const locks = new WeakMap<Document, {
  modals: Set<HTMLElement>;
  restoreOverflow: () => void;
}>();

export function lockModalScroll(modal: HTMLElement) {
  const document = modal.ownerDocument;
  let lock = locks.get(document);

  if (!lock) {
    const { style } = document.body;
    // A shorthand can be empty when only one axis is set or priorities differ.
    const properties = style.getPropertyValue("overflow")
      ? ["overflow"]
      : ["overflow-x", "overflow-y"];
    const previous = properties.map((property) => ({
      property,
      value: style.getPropertyValue(property),
      priority: style.getPropertyPriority(property),
    }));

    style.setProperty("overflow", "hidden", "important");
    lock = {
      modals: new Set(),
      restoreOverflow() {
        style.removeProperty("overflow");
        for (const { property, value, priority } of previous) {
          style.setProperty(property, value, priority);
        }
      },
    };
    locks.set(document, lock);
  }

  const { modals, restoreOverflow } = lock;
  modals.add(modal);

  return {
    destroy() {
      if (modals.delete(modal) && modals.size === 0) {
        restoreOverflow();
        locks.delete(document);
      }
    },
  };
}

export function isTopScrollLockedModal(modal: HTMLElement) {
  const modals = locks.get(modal.ownerDocument)?.modals;
  return modals !== undefined && [...modals].at(-1) === modal;
}

export function lockDialogScroll(dialog: HTMLDialogElement) {
  let lock: ReturnType<typeof lockModalScroll> | undefined;

  function sync() {
    if (dialog.open) {
      lock ??= lockModalScroll(dialog);
    } else {
      lock?.destroy();
      lock = undefined;
    }
  }

  // Native cancel, dialog forms, and close() all update the open attribute.
  const observer = new MutationObserver(sync);
  observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  sync();

  return {
    destroy() {
      observer.disconnect();
      lock?.destroy();
    },
  };
}
