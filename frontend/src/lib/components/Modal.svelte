<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import { fly } from "svelte/transition";
  import { trapFocus } from "$lib/trapFocus";
  import { portal } from "$lib/actions.js";
  import { isTopScrollLockedModal, lockModalScroll } from "$lib/modalScrollLock";

  let modal = $state<HTMLDivElement>();

  function handleKeydown(e: KeyboardEvent): void {
    if (!isOpen || !modal || !isTopScrollLockedModal(modal)) return;

    if (e.key === "Escape" && !e.repeat) {
      closeModal();
    } else {
      trapFocus(e, "modal");
    }
  }

  /* close modal */
  function closeModal() {
    isOpen = false;

    if (close) {
      close();
    }
  }

  let {
    isOpen = $bindable(false),
    transition = { x: 200, duration: 150 },
    classes = "",
    children,
    close,
  }: {
    isOpen?: boolean;
    transition?: { y?: number; x?: number; duration?: number };
    classes?: string;
    children?: import("svelte").Snippet;
    close?: () => void;
  } = $props();
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen}
  <div
    role="dialog"
    id="modal"
    class={classes}
    bind:this={modal}
    use:lockModalScroll
    use:portal={"modals"}
  >
    <div id="modal-overlay" aria-hidden="true" onclick={closeModal}></div>

    <div id="modal-children" transition:fly={transition}>
      <div>
        <button type="button" class="btn btn-accent modal-close" aria-label="Close" onclick={closeModal}>
          <HeroIcon name="x-mark" size={20} strokeWidth={2} />
        </button>

        {#if children}
          {@render children()}
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  #modal {
    display: flex;
    position: fixed;
    justify-content: center;
    align-items: start;
    z-index: 50;
    inset: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }

  #modal-overlay {
    position: fixed;
    z-index: 20;
    backdrop-filter: blur(3px);
    inset: 0;
    background-color: var(--modal-backdrop);
  }

  #modal-children {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    border-left: 1px solid var(--border-hairline);
    box-shadow: 0 28px 64px rgba(0, 0, 0, 0.24);
    background: var(--surface);
  }

  @media (max-width: 767px) {
    #modal-children {
      left: 0;
      border-left: 0;
      box-shadow: none;
      width: 100%;
      height: 100%;
      overflow: auto;
      overscroll-behavior: contain;
    }
  }

  .modal-close {
    display: grid;
    place-items: center;
    position: absolute;
    top: 1.5rem;
    left: 1.5rem;
    z-index: 2;
    border-radius: var(--br-circle);
    padding: 0;
    width: 2.25rem;
    height: 2.25rem;
  }
</style>
