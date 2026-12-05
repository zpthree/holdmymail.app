// Keep the tooltip in the trigger's theme and dialog, above clipping ancestors.
export function tooltip(node: HTMLElement, label: string) {
  let bubble: HTMLElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function position() {
    if (!bubble) return;
    const trigger = node.getBoundingClientRect();
    const box = bubble.getBoundingClientRect();
    const gap = 8;
    const above = trigger.top - box.height - gap;
    const left = trigger.left + (trigger.width - box.width) / 2;
    bubble.style.left = Math.max(gap, Math.min(left, document.documentElement.clientWidth - box.width - gap)) + "px";
    bubble.style.top = (above >= gap ? above : trigger.bottom + gap) + "px";
  }

  function dismiss() {
    clearTimeout(timer);
    bubble?.remove();
    bubble = undefined;
    window.removeEventListener("scroll", position, true);
    window.removeEventListener("resize", position);
    document.removeEventListener("keydown", escape);
  }

  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") dismiss();
  }

  function show() {
    if (bubble || !node.isConnected) return;
    bubble = document.createElement("div");
    bubble.className = "action-tooltip";
    bubble.setAttribute("popover", "manual");
    // Each trigger already exposes its accessible name.
    bubble.setAttribute("aria-hidden", "true");
    bubble.textContent = label;
    node.after(bubble);
    bubble.showPopover();
    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    document.addEventListener("keydown", escape);
  }

  function hover(event: PointerEvent) {
    if (event.pointerType !== "touch") timer = setTimeout(show, 250);
  }

  function focus() {
    if (node.matches(":focus-visible")) show();
  }

  const controller = new AbortController();
  const options = { signal: controller.signal };
  node.addEventListener("pointerenter", hover, options);
  node.addEventListener("pointerleave", dismiss, options);
  node.addEventListener("focus", focus, options);
  node.addEventListener("blur", dismiss, options);
  node.addEventListener("click", dismiss, options);

  return {
    update(value: string) {
      label = value;
      if (bubble) {
        bubble.textContent = value;
        position();
      }
    },
    destroy() {
      controller.abort();
      dismiss();
    },
  };
}
