export function createSelection() {
  let active = $state(false);
  let selected = $state<Set<string>>(new Set());

  function enter() {
    active = true;
  }

  function exit() {
    active = false;
    selected = new Set();
  }

  function clear() {
    selected = new Set();
  }

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected = next;
  }

  function toggleAll(ids: readonly string[]) {
    if (selected.size === ids.length) {
      selected = new Set();
    } else {
      selected = new Set(ids);
    }
  }

  function remove(ids: Iterable<string>) {
    const next = new Set(selected);
    for (const id of ids) next.delete(id);
    selected = next;
  }

  return {
    get active() {
      return active;
    },
    get selected() {
      return selected;
    },
    get size() {
      return selected.size;
    },
    get hasAny() {
      return selected.size > 0;
    },
    has(id: string) {
      return selected.has(id);
    },
    ids() {
      return [...selected];
    },
    enter,
    exit,
    clear,
    toggle,
    toggleAll,
    remove,
  };
}
