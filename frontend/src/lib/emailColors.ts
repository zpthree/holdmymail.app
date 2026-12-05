// Read sender colors before writing overrides so inherited styles and nested
// table backgrounds are evaluated together, without a layout pass per write.
export function adaptEmailColors(doc: Document): () => void {
  const view = doc.defaultView;
  if (!view || !doc.body) return () => {};

  const lightBackdrop = new Map<Element, boolean>();
  const edits: [HTMLElement, string, string][] = [];
  for (const el of [doc.documentElement, doc.body, ...doc.body.querySelectorAll<HTMLElement>("*")]) {
    if (!(el instanceof view.HTMLElement)) continue;
    const css = view.getComputedStyle(el);
    const background = brightness(css.backgroundColor);
    const inherited = el.parentElement ? lightBackdrop.get(el.parentElement) : true;
    // The contrast of text over artwork depends on the image itself.
    const light = css.backgroundImage === "none" &&
      (background === null ? inherited === true : background > 0.45);
    lightBackdrop.set(el, light);
    if (light && (el === doc.documentElement || background !== null)) {
      edits.push([el, "background-color", background !== null && background < 0.9 ? "#303034" : "#212125"]);
    }
    if (light) {
      const ink = brightness(css.color);
      if (ink !== null && ink < 0.65) {
        edits.push([el, "color", el.closest("a[href]") ? "#9ec8ff" : "#eeeeef"]);
      }
    } else if (el.parentElement && lightBackdrop.get(el.parentElement)) {
      // Keep the sender's foreground when entering a dark or illustrated panel.
      edits.push([el, "color", css.color]);
    }
  }

  const restore = edits.map(([el, property, value]) => {
    const old = el.style.getPropertyValue(property);
    const priority = el.style.getPropertyPriority(property);
    el.style.setProperty(property, value, "important");
    return () => el.style.setProperty(property, old, priority);
  });
  return () => restore.forEach(undo => undo());
}

function brightness(color: string): number | null {
  const rgb = color.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
  if (!rgb || Number(rgb[4] ?? 1) < 0.5) return null;
  return (0.2126 * Number(rgb[1]) + 0.7152 * Number(rgb[2]) + 0.0722 * Number(rgb[3])) / 255;
}
