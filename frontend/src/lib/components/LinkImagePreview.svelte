<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import { lockDialogScroll } from "$lib/modalScrollLock";

  let { src, alt, cropped = false }: {
    src: string;
    alt: string;
    cropped?: boolean;
  } = $props();

  let trigger = $state<HTMLButtonElement>();
  let dialog = $state<HTMLDialogElement>();
  let failed = $state(false);
  let naturalWidth = $state(0);
  let naturalHeight = $state(0);
  let aspectRatio = $derived(naturalHeight ? naturalWidth / naturalHeight : 1);
</script>

{#if !failed}
  <button
    bind:this={trigger}
    type="button"
    class="trigger"
    class:cropped
    aria-label="Enlarge link image"
    aria-haspopup="dialog"
    onclick={() => dialog?.showModal()}
  >
    <img
      {src}
      {alt}
      bind:naturalWidth
      bind:naturalHeight
      onerror={() => (failed = true)}
    />
  </button>

  <dialog
    bind:this={dialog}
    use:lockDialogScroll
    class="image-preview"
    aria-label="Enlarged link image"
    onclose={() => trigger?.focus({ preventScroll: true })}
  >
    <div class="preview-content">
      <button
        type="button"
        class="btn btn-white close-btn"
        aria-label="Close enlarged link image"
        onclick={() => dialog?.close()}
      >
        <HeroIcon name="x-mark" size={20} strokeWidth={2} />
      </button>
      <div class="preview-media">
        <img {src} {alt} loading="lazy" style:--image-ratio={aspectRatio} />
      </div>
    </div>
    <button
      type="button"
      class="backdrop"
      tabindex="-1"
      aria-label="Close enlarged link image"
      onclick={() => dialog?.close()}
    ></button>
  </dialog>
{/if}

<style>
  .trigger {
    display: block;
    width: fit-content;
    max-width: min(100%, 42rem, 82vw);
    padding: 0;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface-subtle);
    overflow: hidden;
    cursor: zoom-in;
  }

  .trigger:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }

  .trigger img {
    display: block;
    max-width: 100%;
    max-height: 50dvh;
    object-fit: contain;
  }

  .trigger.cropped {
    width: min(100%, 42rem, 82vw);
  }

  .trigger.cropped img {
    width: 100%;
    aspect-ratio: 120 / 63;
    object-fit: cover;
  }

  .image-preview {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: clamp(0.75rem, 2vw, 1.5rem);
    border: 0;
    background: transparent;
    overflow: hidden;
  }

  .image-preview::backdrop {
    background: rgba(16, 16, 16, 0.82);
  }

  .preview-content {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: 0.5rem;
    height: 100%;
    pointer-events: none;
  }

  .preview-content button {
    justify-self: end;
    pointer-events: auto;
  }

  .close-btn {
    display: grid;
    place-items: center;
    border-radius: var(--br-circle);
    padding: 0;
    width: 2.25rem;
    height: 2.25rem;
  }

  .preview-media {
    display: grid;
    place-items: center;
    container-type: size;
  }

  .preview-media img {
    width: min(100cqw, calc(100cqh * var(--image-ratio)));
    max-height: 100cqh;
    object-fit: contain;
    pointer-events: auto;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    border: 0;
    background: transparent;
    cursor: zoom-out;
  }

  @media (max-width: 767px) {
    .image-preview {
      padding:
        max(0.75rem, env(safe-area-inset-top))
        max(0.75rem, env(safe-area-inset-right))
        max(0.75rem, env(safe-area-inset-bottom))
        max(0.75rem, env(safe-area-inset-left));
    }
  }
</style>
