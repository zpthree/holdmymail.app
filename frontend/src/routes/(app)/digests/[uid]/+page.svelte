<script lang="ts">
  import { tick } from "svelte";
  import { safeHttpUrl } from "$lib/safeUrl";
  import { auth } from "$lib/stores/auth";
  import { pushState, replaceState, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { refreshUnread } from "$lib/stores/inbox";
  import { emailApi, type DigestDetail } from "$lib/api";
  import { getCachedEmail, prefetchEmail, updateCachedEmail } from "$lib/stores/emailCache";
  import Logo from "$lib/components/StampLogo.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import InboxUID from "../../inbox/[uid]/+page.svelte";
  import { tagFilterHref } from "$lib/tagFilter";

  let {
    data,
  }: {
    data: { digest: DigestDetail | null };
  } = $props();

  let digest = $derived(data.digest);
  const uid = $derived(page.params.uid);
  let requestId = 0;
  let transitionId = 0;
  let closing = false;
  let savedScrollY = 0;
  let wasSelected = false;

  function emailHref(emailId: string) {
    return `/inbox/${encodeURIComponent(emailId)}?from=${encodeURIComponent(`/digests/${uid}`)}`;
  }

  $effect(() => {
    const isSelected = Boolean(page.state.selected);
    if (wasSelected && !isSelected && !closing) {
      const target = savedScrollY;
      void tick().then(() => {
        window.scrollTo({ top: target, behavior: "instant" });
      });
    }
    if (!isSelected) {
      closing = false;
    }
    wasSelected = isSelected;
  });

  let overrides = $derived.by((): Record<string, boolean> => {
    // A freshly loaded digest already contains the latest saved states.
    void data.digest;
    return {};
  });
  let pending = $state<Record<string, boolean>>({});
  let errors = $state<Record<string, string>>({});

  function recordRead(id: string, read: boolean) {
    overrides = { ...overrides, [id]: read };
    updateCachedEmail(id, { read });
    void refreshUnread();
  }

  async function setRead(id: string, read: boolean) {
    const token = $auth.token;
    if (!token || pending[id]) return;
    pending[id] = true;
    errors[id] = "";
    try {
      await (read ? emailApi.markRead : emailApi.markUnread)(id, token);
      if ($auth.token === token) recordRead(id, read);
    } catch {
      errors[id] = "Couldn’t update this email. Please try again.";
    } finally {
      pending[id] = false;
    }
  }

  async function runViewTransition(
    update: () => void | Promise<void>,
    afterTick?: () => void,
  ) {
    const apply = async () => {
      await update();
      await tick();
      afterTick?.();
    };

    if (
      typeof document === "undefined" ||
      typeof document.startViewTransition !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      await apply();
      return;
    }

    const currentTransitionId = ++transitionId;
    document.documentElement.dataset.digestTransition = "true";
    const transition = document.startViewTransition(apply);
    transition.finished
      .catch(() => {})
      .finally(() => {
        if (transitionId === currentTransitionId) {
          delete document.documentElement.dataset.digestTransition;
        }
      });

    await transition.updateCallbackDone.catch(() => {});
  }

  async function openEmail(event: MouseEvent, emailId: string) {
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
    const href = emailHref(emailId);
    const currentUrl = page.url.href;
    try {
      const email = await getCachedEmail(emailId, $auth.token);
      if (id !== requestId || currentUrl !== page.url.href) return;
      if (!page.state.selected) {
        savedScrollY = window.scrollY;
      }
      const navigate = page.state.selected ? replaceState : pushState;
      await runViewTransition(
        () => {
          navigate(href, { selected: { email, from: `/digests/${uid}` } });
        },
        () => {
          window.scrollTo({ top: 0, behavior: "instant" });
        },
      );
    } catch {
      if (id === requestId && currentUrl === page.url.href) await goto(href);
    }
  }

  function closeEmail() {
    if (closing || !page.state.selected) return;
    closing = true;
    requestId++;
    const scrollTarget = savedScrollY;
    void runViewTransition(
      () =>
        new Promise<void>((resolve) => {
          let settled = false;
          let timer: ReturnType<typeof setTimeout>;
          const done = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            window.removeEventListener("popstate", done);
            resolve();
          };
          window.addEventListener("popstate", done, { once: true });
          history.back();
          timer = setTimeout(done, 250);
        }),
      () => {
        window.scrollTo({ top: scrollTarget, behavior: "instant" });
      },
    ).finally(() => {
      closing = false;
    });
  }
</script>

{#if !page.state.selected}
  <SEO
    path={`/digests/${uid}`}
    data={{
      meta_title: digest?.subject || "Digest",
      meta_description: "View your email digest",
    }}
  />
{/if}

{#if digest && page.state.selected}
  <InboxUID
    data={page.state.selected}
    onRead={(id) => recordRead(id, true)}
    onBack={closeEmail}
    shallow
  />
{:else}
  <div class="digest-container">
    <nav class="digest-nav">
      <a href="/digests" class="back">← Back to Digests</a>
    </nav>
    {#if digest}
    <article class="items">
      <header class="masthead">
        <div class="digest-logo" role="img" aria-label="Hold My Mail">
          <Logo />
        </div>
        <h1>{digest.subject.split(" – ")[0] || "Hold My Mail Digest"}</h1>
        <p>
          {new Intl.DateTimeFormat("en-US", {
            dateStyle: "full",
            timeZone: $auth.user?.timezone || "UTC",
          }).format(digest.sentAt)} ·
          {digest.emailCount}
          {digest.emailCount === 1
            ? "email"
            : "emails"}{#if digest.links.length}
            · {digest.links.length}
            {digest.links.length === 1 ? "link" : "links"}{/if}
        </p>
      </header>
      {#if digest.emailGroups.length}
        {#each digest.emailGroups as group}
          {#if group.tag}
            <h2 class="tag">
              {#if group.tag === "Other"}
                {group.tag}
              {:else}
                <a href={tagFilterHref("/inbox", [group.tag])}>{group.tag}</a>
              {/if}
            </h2>
          {/if}
          <ul>
            {#each group.emails as email}
              {@const read = overrides[email.id] ?? email.read}
              <li class="email-row" id={`email-${email.id}`}>
                <a
                  href={emailHref(email.id)}
                  onclick={(event) => openEmail(event, email.id)}
                  onpointerenter={() =>
                    $auth.token && prefetchEmail(email.id, $auth.token)}
                  onfocus={() =>
                    $auth.token && prefetchEmail(email.id, $auth.token)}
                >
                  <small>{email.sender}</small>
                  <strong class:read>{email.subject || "(No subject)"}</strong>
                  {#if email.date}<small class="date">{email.date}</small>{/if}
                </a>
                {#if read !== null}
                  <button type="button" class="read-toggle" disabled={!$auth.token || pending[email.id]}
                    title={read ? "Mark as unread" : "Mark as read"}
                    aria-label={`Mark ${email.subject || "this email"} as ${read ? "unread" : "read"}`}
                    onclick={() => setRead(email.id, !read)}>
                    <svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      {#if read}
                        <path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12" />
                      {:else}
                        <path d="m4 12 5 5L20 6" />
                      {/if}
                    </svg>
                  </button>
                  {#if errors[email.id]}<span role="alert">{errors[email.id]}</span>{/if}
                {/if}
              </li>
            {/each}
          </ul>
        {/each}
      {/if}
      {#each [false, true] as followed}
        {@const links = digest.links.filter(
          (link) => Boolean(link.followed) === followed,
        )}
        {#if links.length}
          <section class="links">
            <h2>{followed ? "From feeds you follow" : "Saved Links"}</h2>
            <ul>
              {#each links as link}
                <li>
                  <a href={safeHttpUrl(link.url) ?? undefined} target="_blank" rel="noopener noreferrer">
                    {#if safeHttpUrl(link.ogImage)}
                      <img
                        class="link-preview"
                        src={safeHttpUrl(link.ogImage) ?? undefined}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerpolicy="no-referrer"
                        onerror={(event) =>
                          event.currentTarget.setAttribute("hidden", "")}
                      />
                    {/if}
                    <strong>{link.title}</strong>
                    <small>{link.source}</small>
                    <small class="url">{link.url}</small>
                    {#if link.date}<small class="date">{link.date}</small>{/if}
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {/each}
      {#if !digest.links.length && !digest.emailGroups.length}
        <p>This digest has no emails or links.</p>
      {/if}
    </article>
  {:else}
    <div class="error">Digest not found</div>
  {/if}
  </div>
{/if}

<style>
  .digest-container {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1rem, 4vw, 2rem) 3.5rem;
    max-width: 50rem;
  }

  .items {
    margin: 0 auto;
    border-radius: var(--br-xl);
    background: var(--digest-background);
    padding: 2rem clamp(2rem, 10vw, 6rem);
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .masthead {
    margin-bottom: 1.25rem;
    border-bottom: 2px solid var(--ink);
    padding-bottom: 1.1rem;
  }
  .digest-logo {
    display: grid;
    place-items: center;
    margin: 0 auto 2rem;
    width: fit-content;
  }
  .digest-logo :global(svg) {
    width: 4rem;
    height: auto;
  }
  h1 {
    margin: 0;
    font-size: 1.75rem;
    line-height: 1.15;
    letter-spacing: -0.03em;
  }
  .masthead p {
    margin: 0.55rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
  h2 {
    margin: 0 0 1rem;
    font-size: 1.375rem;
  }
  .tag {
    display: table;
    border-radius: 4px;
    background: var(--ink);
    padding: 0.22rem 0.5rem;
    color: var(--surface);
    font-size: 0.65rem;
    letter-spacing: 0.05em;
    text-transform: uppercase;

    a {
      color: inherit;
      text-decoration: none;

      &:hover {
        text-decoration: underline;
        text-underline-offset: 2px;
      }
    }
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    padding-bottom: 1.5rem;
  }
  .email-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 1rem;
  }
  .email-row [role="alert"] {
    grid-column: 1 / -1;
  }
  .read-toggle {
    position: relative;
    display: grid;
    place-items: center;
    width: 1.375rem;
    height: 1.375rem;
    padding: 0;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
  }
  .read-toggle::after {
    content: "";
    position: absolute;
    inset: -0.6875rem;
  }
  .read-toggle:enabled:hover {
    border-color: var(--ink-muted);
    color: var(--ink);
  }
  .read-toggle:disabled {
    opacity: 0.55;
  }
  li a {
    display: block;
    color: inherit;
    text-decoration: none;
  }
  li strong {
    display: block;
    font-weight: 600;
    font-size: 1.125rem;
    line-height: 1.3;
  }
  li a:hover strong,
  li a:focus-visible strong {
    text-decoration: underline;
    text-underline-offset: 0.15em;
  }
  .email-row strong.read {
    text-decoration-line: line-through;
  }
  .email-row a:is(:hover, :focus-visible) strong.read {
    text-decoration-line: underline line-through;
  }
  small {
    display: block;
    margin: 0.15rem 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }
  .date,
  .url {
    color: var(--ink-subtle);
    font-size: 0.75rem;
  }
  .url {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .links {
    border-top: 1px solid var(--border-strong);
    padding-top: 1.1rem;
  }
  .links li a {
    display: flow-root;
  }
  .link-preview {
    float: right;
    margin-inline-start: 1rem;
    border-radius: var(--br-sm);
    aspect-ratio: 3 / 2;
    width: min(30%, 8rem);
    object-fit: cover;
  }
  .links strong {
    font-size: 1rem;
  }

  .digest-nav {
    display: flex;
    align-items: center;
    margin-bottom: 1.25rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back {
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    text-decoration: none;

    &:hover {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .error {
    padding: 2.5rem;
    text-align: center;
  }

  :global(:root[data-digest-transition]::view-transition-old(root)),
  :global(:root[data-digest-transition]::view-transition-new(root)) {
    animation-duration: 220ms;
    animation-timing-function: ease;
  }
</style>
