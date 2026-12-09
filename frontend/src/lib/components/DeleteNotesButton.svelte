<script lang="ts">
  import { tooltip } from "$lib/tooltip";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  import { lockDialogScroll } from "$lib/modalScrollLock";

  let {
    count = 1,
    bulk = false,
    deleting,
    onconfirm,
  }: {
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

<button
  type="button"
  class="btn btn-accent"
  class:btn-sm={bulk}
  use:tooltip={bulk ? `Delete ${count} notes` : "Delete note"}
  disabled={deleting}
  onclick={() => dialog.showModal()}
>
  <LinkActionLabel icon="trash" label={deleting ? "Deleting…" : bulk ? `Delete (${count})` : "Delete"} />
</button>

<dialog bind:this={dialog} use:lockDialogScroll aria-label="Confirm note deletion">
  <p>{count === 1 ? "Delete this note?" : `Delete ${count} notes?`}</p>
  <form method="dialog">
    <button class="btn btn-white">Cancel</button>
    <button type="button" class="btn btn-accent" onclick={confirmDelete}>Delete</button>
  </form>
</dialog>
