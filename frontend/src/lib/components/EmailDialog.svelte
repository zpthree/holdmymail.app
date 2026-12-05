<script lang="ts">
  import { tick } from "svelte";
  import { pushState } from "$app/navigation";
  import { page } from "$app/state";
  import { auth } from "$lib/stores/auth";
  import { emailSheetTransition } from "$lib/stores/emailTransition";
  import { runSheetTransition } from "$lib/stores/sheetTransition";
  import { getCachedEmail } from "$lib/stores/emailCache";
  import { lockDialogScroll } from "$lib/modalScrollLock";
  import InboxUID from "../../routes/(app)/inbox/[uid]/+page.svelte";

  let {
    from,
    enabled = true,
    onRead,
    onError,
  }: {
    from: string;
    enabled?: boolean;
    onRead?: (id: string) => void;
    onError?: (emailId: string, message: string) => void;
  } = $props();

  let requestId = 0;
  let closing = false;
  let trigger: HTMLAnchorElement | null = null;

  function emailHref(emailId: string) {
    return `/inbox/${encodeURIComponent(emailId)}?from=${encodeURIComponent(from)}`;
  }

  function showEmailDialog(dialog: HTMLDialogElement) {
    closing = false;
    dialog.showModal();
    return {
      destroy() {
        dialog.close();
        trigger?.focus({ preventScroll: true });
      },
    };
  }

  export async function open(event: MouseEvent, emailId: string) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !$auth.token
    )
      return;
    event.preventDefault();
    const id = ++requestId;
    const link = event.currentTarget as HTMLAnchorElement;
    const currentUrl = page.url.href;
    const token = $auth.token;
    onError?.(emailId, "");
    try {
      const email = await getCachedEmail(emailId, token);
      if (id !== requestId || currentUrl !== page.url.href || token !== $auth.token) return;
      const openModal = () => {
        trigger = link;
        pushState(emailHref(emailId), { selected: { email, from } });
      };
      runSheetTransition(
        emailSheetTransition,
        emailId,
        "modal-open",
        async () => {
          openModal();
          await tick();
        },
        openModal,
      );
    } catch {
      if (id === requestId) onError?.(emailId, "Couldn’t open this email. Please try again.");
    }
  }

  export function close() {
    if (closing || !page.state.selected) return;
    closing = true;
    const emailId = page.state.selected.email?._id;
    if (!emailId) {
      history.back();
      return;
    }
    runSheetTransition(
      emailSheetTransition,
      emailId,
      "modal-close",
      async () => {
        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(() => {
            window.removeEventListener("popstate", onPopState);
            resolve();
          }, 500);
          const onPopState = () => {
            window.clearTimeout(timeout);
            resolve();
          };
          window.addEventListener("popstate", onPopState, { once: true });
          history.back();
        });
        await tick();
      },
      () => history.back(),
    );
  }
</script>

{#if enabled && page.state.selected}
  <dialog
    class="email-dialog"
    use:showEmailDialog
    use:lockDialogScroll
    closedby="any"
    aria-label={page.state.selected.email?.subject || "Email"}
    oncancel={(event) => {
      event.preventDefault();
      close();
    }}
  >
    <InboxUID
      data={page.state.selected}
      {onRead}
      onClose={close}
      shallow
    />
  </dialog>
{/if}

<style>
  .email-dialog {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    border: 0;
    padding: 0;
    background: transparent;
    overflow: visible;
  }

  @media (min-width: 768px) {
    .email-dialog {
      width: min(var(--container-width), calc(100% - 7.5rem));
      height: auto;
      max-height: calc(100dvh - 1.5rem);
      margin: auto;
    }
  }

  .email-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  .email-dialog::backdrop {
    background-color: light-dark(rgb(255 255 255 / 72%), rgb(0 0 0 / 72%));
  }

  @supports not (view-transition-name: none) {
    @media (prefers-reduced-motion: no-preference) {
      .email-dialog[open]::backdrop {
        animation: fade-in 60ms ease-out;
      }
    }
  }

  @keyframes fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
</style>
