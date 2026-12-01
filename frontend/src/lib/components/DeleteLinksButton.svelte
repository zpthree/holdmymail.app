<script lang="ts">
  import { lockDialogScroll } from "$lib/modalScrollLock";

  let { count = 1, bulk = false, deleting, onconfirm }: {
    count?: number;
    bulk?: boolean;
    deleting: boolean;
    onconfirm: () => Promise<void>;
  } = $props();

  let dialog: HTMLDialogElement;

  function confirmDelete() {
    dialog.close();
    void onconfirm();
  }
</script>

<button type="button" class="btn btn-accent" disabled={deleting} onclick={() => dialog.showModal()}>
  {deleting ? "Deleting…" : bulk ? `Delete (${count})` : "Delete"}
</button>

<dialog bind:this={dialog} use:lockDialogScroll aria-label="Confirm link deletion">
  <p>{count === 1 ? "Delete this link?" : `Delete ${count} links?`}</p>
  <form method="dialog">
    <button class="btn btn-white">Cancel</button>
    <button type="button" class="btn btn-accent" onclick={confirmDelete}>Delete</button>
  </form>
</dialog>
