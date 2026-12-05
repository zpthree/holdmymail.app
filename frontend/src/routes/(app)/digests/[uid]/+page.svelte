<script lang="ts">
  import { lockDialogScroll } from "$lib/modalScrollLock";
  import { safeHttpUrl } from "$lib/safeUrl";
  import { auth } from "$lib/stores/auth";
  import { pushState } from "$app/navigation";
  import { page } from "$app/state";
  import { refreshUnread } from "$lib/stores/inbox";
  import { emailApi, type DigestDetail } from "$lib/api";
  import { getCachedEmail, prefetchEmail, updateCachedEmail } from "$lib/stores/emailCache";
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import Logo from "$lib/components/StampLogo.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import { contrastInk } from "$lib/contrastInk";
  import { sourceFavicon } from "$lib/sourceFavicon";
  import InboxUID from "../../inbox/[uid]/+page.svelte";
  import { tagFilterHref } from "$lib/tagFilter";

  type DigestEmail = DigestDetail["emailGroups"][number]["emails"][number];
  type TaggedEmail = DigestEmail & { tag: string | null };

  let {
    data,
  }: {
    data: { digest: DigestDetail | null };
  } = $props();

  let digest = $derived(data.digest);
  const uid = $derived(page.params.uid);
  let requestId = 0;
  let closing = false;
  let trigger: HTMLAnchorElement | null = null;

  function emailHref(emailId: string) {
    return `/inbox/${encodeURIComponent(emailId)}?from=${encodeURIComponent(`/digests/${uid}`)}`;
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
    const link = event.currentTarget as HTMLAnchorElement;
    const currentUrl = page.url.href;
    const token = $auth.token;
    errors[emailId] = "";
    try {
      const email = await getCachedEmail(emailId, token);
      if (id !== requestId || currentUrl !== page.url.href || token !== $auth.token) return;
      trigger = link;
      pushState(emailHref(emailId), { selected: { email, from: `/digests/${uid}` } });
    } catch {
      if (id === requestId) errors[emailId] = "Couldn’t open this email. Please try again.";
    }
  }

  function closeEmail() {
    if (closing || !page.state.selected) return;
    closing = true;
    history.back();
  }

  function hideMedia(img: HTMLImageElement) {
    const figure = img.closest("figure");
    if (figure) {
      figure.setAttribute("hidden", "");
    } else {
      img.setAttribute("hidden", "");
    }
  }

  function handleMediaLoad(event: Event) {
    const img = event.currentTarget as HTMLImageElement;
    // Drop tiny icons, spacers, or undetected tracking pixels that slipped through.
    if (img.naturalWidth < 160 || img.naturalHeight < 80) {
      hideMedia(img);
    }
  }

  function handleMediaError(event: Event) {
    hideMedia(event.currentTarget as HTMLImageElement);
  }

  let editionLabel = $derived.by(() => {
    const subject = digest?.subject || "";
    const match = subject.match(/\b(Daily|Weekly|Monthly|Biweekly)\b/i);
    return match ? `${match[1]} Edition` : "Special Edition";
  });

  let formattedDate = $derived.by(() => {
    if (!digest) return "";
    return new Intl.DateTimeFormat("en-US", {
      dateStyle: "full",
      timeZone: $auth.user?.timezone || "UTC",
    }).format(digest.sentAt);
  });

  function hashSeed(input: string): number {
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededShuffle<T>(items: readonly T[], seed: number): T[] {
    const result = [...items];
    let state = seed >>> 0;
    for (let i = result.length - 1; i > 0; i--) {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      const j = Math.floor(rand * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  // Partition emails into a front-page Featured section (lead + up to 3 rail stories)
  // and remaining categorized subsections so no story is duplicated.
  // Order is deterministically shuffled per digest so alphabetical tags don't always lead.
  let paper = $derived.by(() => {
    if (!digest) {
      return {
        lead: null as TaggedEmail | null,
        secondary: [] as TaggedEmail[],
        railImageId: null as string | null,
        subsections: [] as {
          tag: string | null;
          emails: DigestEmail[];
          illustratedIds: Set<string>;
        }[],
      };
    }

    const baseSeed = hashSeed(digest._id);
    const namedGroups = digest.emailGroups.filter((g) => g.tag !== "Other");
    const otherGroups = digest.emailGroups.filter((g) => g.tag === "Other");
    const orderedGroups = [
      ...seededShuffle(namedGroups, baseSeed),
      ...otherGroups,
    ].map((group) => ({
      ...group,
      emails: seededShuffle(
        group.emails,
        hashSeed(`${digest._id}:${group.tag ?? "untagged"}`),
      ),
    }));

    const allEmails: TaggedEmail[] = orderedGroups.flatMap((group) =>
      group.emails.map((email) => ({ ...email, tag: group.tag })),
    );

    if (allEmails.length === 0) {
      return {
        lead: null,
        secondary: [],
        railImageId: null,
        subsections: [],
      };
    }

    // Interleave across shuffled groups when picking featured candidates so
    // larger tags don't crowd out smaller ones and the first tag doesn't always dominate.
    const interleavedCandidates: TaggedEmail[] = [];
    const maxGroupLen = Math.max(...orderedGroups.map((g) => g.emails.length));
    for (let i = 0; i < maxGroupLen; i++) {
      for (const group of orderedGroups) {
        const email = group.emails[i];
        if (email) interleavedCandidates.push({ ...email, tag: group.tag });
      }
    }

    // Prefer an illustrated story for the front-page lead.
    const lead =
      interleavedCandidates.find(
        (e) => e.read !== true && Boolean(safeHttpUrl(e.previewImage)),
      ) ??
      interleavedCandidates.find((e) => Boolean(safeHttpUrl(e.previewImage))) ??
      interleavedCandidates[0];

    const featuredIds = new Set<string>([lead.id]);
    const secondary: TaggedEmail[] = [];
    const maxSecondary = Math.min(3, Math.max(0, allEmails.length - 1));

    if (maxSecondary > 0) {
      const usedSenders = new Set<string>([lead.sender.toLowerCase()]);
      const usedTags = new Set<string>(lead.tag ? [lead.tag] : []);
      const candidates = interleavedCandidates.filter((e) => !featuredIds.has(e.id));

      // First pass: diversify both tag and sender for a balanced front page.
      for (const email of candidates) {
        if (secondary.length >= maxSecondary) break;
        const senderKey = email.sender.toLowerCase();
        if (usedSenders.has(senderKey)) continue;
        if (email.tag && usedTags.has(email.tag)) continue;
        secondary.push(email);
        featuredIds.add(email.id);
        usedSenders.add(senderKey);
        if (email.tag) usedTags.add(email.tag);
      }

      // Second pass: diversify sender.
      for (const email of candidates) {
        if (secondary.length >= maxSecondary) break;
        if (featuredIds.has(email.id)) continue;
        const senderKey = email.sender.toLowerCase();
        if (usedSenders.has(senderKey)) continue;
        secondary.push(email);
        featuredIds.add(email.id);
        usedSenders.add(senderKey);
      }

      // Fallback pass: fill remaining rail slots.
      for (const email of candidates) {
        if (secondary.length >= maxSecondary) break;
        if (featuredIds.has(email.id)) continue;
        secondary.push(email);
        featuredIds.add(email.id);
      }
    }

    // Show at most one compact image in the featured side rail to keep hierarchy crisp.
    const railImageId =
      secondary.find((e) => Boolean(safeHttpUrl(e.previewImage)))?.id ?? null;

    const subsections = orderedGroups
      .map((group) => {
        const remaining = group.emails.filter((e) => !featuredIds.has(e.id));
        // Show images selectively inside subsections (up to 2 illustrated stories per section).
        const illustratedIds = new Set<string>();
        const maxSectionImages = remaining.length <= 3 ? 1 : 2;
        for (const email of remaining) {
          if (illustratedIds.size >= maxSectionImages) break;
          if (safeHttpUrl(email.previewImage)) {
            illustratedIds.add(email.id);
          }
        }
        return {
          tag: group.tag,
          emails: remaining,
          illustratedIds,
        };
      })
      .filter((group) => group.emails.length > 0);

    return { lead, secondary, railImageId, subsections };
  });

  let savedLinks = $derived(
    digest ? digest.links.filter((link) => !link.followed) : [],
  );
  let followedLinks = $derived(
    digest ? digest.links.filter((link) => Boolean(link.followed)) : [],
  );

  function gridFillers(count: number) {
    const f2 = count % 2;
    const f3 = (3 - (count % 3)) % 3;
    const total = Math.max(f2, f3);
    return Array.from({ length: total }, (_, i) => ({
      tablet: i < f2,
      desktop: i < f3,
    }));
  }
</script>

{#snippet readToggleButton(email: DigestEmail, read: boolean | null)}
  {#if read !== null}
    <button
      type="button"
      class="read-toggle"
      disabled={!$auth.token || pending[email.id]}
      title={read ? "Mark as unread" : "Mark as read"}
      aria-label={`Mark ${email.subject || "this email"} as ${read ? "unread" : "read"}`}
      onclick={() => setRead(email.id, !read)}
    >
      <svg
        aria-hidden="true"
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        {#if read}
          <path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12" />
        {:else}
          <path d="m4 12 5 5L20 6" />
        {/if}
      </svg>
    </button>
  {/if}
{/snippet}

{#snippet sourceAvatar(email: DigestEmail, loading: "eager" | "lazy" = "lazy")}
  {@const color = email.source?.color || "#0066cc"}
  <span
    class="source-avatar"
    aria-hidden="true"
    style:--source-color={color}
    style:color={contrastInk(color)}
  >
    <SourceAvatar
      id={email.source?.id}
      preview={email.source ? undefined : sourceFavicon(email.fromEmail || "")}
      label={email.sender}
      {loading}
    />
  </span>
{/snippet}

{#snippet kickerLabel(tag: string | null)}
  {#if tag}
    <span class="kicker">
      {#if tag === "Other"}
        {tag}
      {:else}
        <a href={tagFilterHref("/inbox", [tag])}>{tag}</a>
      {/if}
    </span>
  {/if}
{/snippet}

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
  <dialog
    class="email-dialog"
    use:showEmailDialog
    use:lockDialogScroll
    closedby="any"
    aria-label={page.state.selected.email?.subject || "Email"}
    oncancel={(event) => {
      event.preventDefault();
      closeEmail();
    }}
  >
    <InboxUID
      data={page.state.selected}
      onRead={(id) => recordRead(id, true)}
      onClose={closeEmail}
      shallow
    />
  </dialog>
{/if}

  <div class="digest-container">

    {#if digest}
      <article class="newspaper">
        <header class="masthead">
          <div class="masthead-top">
            <span class="edition-meta">{editionLabel}</span>
            <div class="digest-logo" role="img" aria-label="Hold My Mail">
              <Logo />
            </div>
            <span class="edition-meta edition-counts">
              {digest.emailCount} {digest.emailCount === 1 ? "Email" : "Emails"}{#if digest.links.length}
                · {digest.links.length} {digest.links.length === 1 ? "Link" : "Links"}{/if}
            </span>
          </div>

          <h1 class="nameplate">
            {digest.subject.split(" – ")[0] || "Hold My Mail Digest"}
          </h1>

          <div class="dateline">
            <span>{formattedDate}</span>
          </div>
        </header>

        {#if paper.lead}
          {@const lead = paper.lead}
          {@const leadRead = overrides[lead.id] ?? lead.read}
          {@const leadImage = safeHttpUrl(lead.previewImage)}
          <section class="featured-section" aria-label="Featured emails">
            <div class="section-bar">
              <span class="section-kicker">Featured</span>
              <span class="section-meta">Front Page</span>
            </div>

            <div class="featured-grid" class:solo={!paper.secondary.length}>
              <article class="lead-story" id={`email-${lead.id}`}>
                <div class="story-eyebrow">
                  {@render kickerLabel(lead.tag)}
                  {@render readToggleButton(lead, leadRead)}
                </div>

                <a
                  class="story-link"
                  aria-haspopup="dialog"
                  href={emailHref(lead.id)}
                  onclick={(event) => openEmail(event, lead.id)}
                  onpointerenter={() =>
                    $auth.token && prefetchEmail(lead.id, $auth.token)}
                  onfocus={() =>
                    $auth.token && prefetchEmail(lead.id, $auth.token)}
                >
                  <h2 class="lead-headline" class:read={leadRead}>
                    {lead.subject || "(No subject)"}
                  </h2>

                  <p class="byline">
                    <span class="sender">
                      {@render sourceAvatar(lead, "eager")}
                      <span>{lead.sender}</span>
                    </span>
                    {#if lead.date}
                      <span class="byline-sep" aria-hidden="true">·</span>
                      <span class="date">{lead.date}</span>
                    {/if}
                  </p>

                  {#if leadImage}
                    <figure class="story-media lead-media">
                      <img
                        src={leadImage}
                        alt=""
                        loading="eager"
                        decoding="async"
                        referrerpolicy="no-referrer"
                        onload={handleMediaLoad}
                        onerror={handleMediaError}
                      />
                    </figure>
                  {/if}

                  {#if lead.excerpt}
                    <p class="lead-excerpt">{lead.excerpt}</p>
                  {/if}
                </a>

                {#if errors[lead.id]}
                  <span class="row-error" role="alert">{errors[lead.id]}</span>
                {/if}
              </article>

              {#if paper.secondary.length}
                <div class="featured-rail">
                  {#each paper.secondary as email (email.id)}
                    {@const read = overrides[email.id] ?? email.read}
                    {@const railImg =
                      email.id === paper.railImageId
                        ? safeHttpUrl(email.previewImage)
                        : null}
                    <article class="rail-story" id={`email-${email.id}`}>
                      <div class="story-eyebrow">
                        {@render kickerLabel(email.tag)}
                        {@render readToggleButton(email, read)}
                      </div>

                      <a
                        class="story-link"
                        aria-haspopup="dialog"
                        href={emailHref(email.id)}
                        onclick={(event) => openEmail(event, email.id)}
                        onpointerenter={() =>
                          $auth.token && prefetchEmail(email.id, $auth.token)}
                        onfocus={() =>
                          $auth.token && prefetchEmail(email.id, $auth.token)}
                      >
                        {#if railImg}
                          <figure class="story-media rail-media">
                            <img
                              src={railImg}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerpolicy="no-referrer"
                              onload={handleMediaLoad}
                              onerror={handleMediaError}
                            />
                          </figure>
                        {/if}

                        <h3 class="rail-headline" class:read>
                          {email.subject || "(No subject)"}
                        </h3>

                        <p class="byline">
                          <span class="sender">
                            {@render sourceAvatar(email)}
                            <span>{email.sender}</span>
                          </span>
                          {#if email.date}
                            <span class="byline-sep" aria-hidden="true">·</span>
                            <span class="date">{email.date}</span>
                          {/if}
                        </p>

                        {#if email.excerpt}
                          <p class="story-excerpt">{email.excerpt}</p>
                        {/if}
                      </a>

                      {#if errors[email.id]}
                        <span class="row-error" role="alert">{errors[email.id]}</span>
                      {/if}
                    </article>
                  {/each}
                </div>
              {/if}
            </div>
          </section>
        {/if}

        {#if paper.subsections.length}
          <div class="subsections">
            {#each paper.subsections as group (group.tag ?? "untagged")}
              <section class="subsection">
                <div class="section-bar">
                  <h2 class="section-heading">
                    {#if !group.tag}
                      More Emails
                    {:else if group.tag === "Other"}
                      {group.tag}
                    {:else}
                      <a href={tagFilterHref("/inbox", [group.tag])}>{group.tag}</a>
                    {/if}
                  </h2>
                  <span class="section-meta">
                    {group.emails.length}
                    {group.emails.length === 1 ? "email" : "emails"}
                  </span>
                </div>

                <ul class="story-grid">
                  {#each group.emails as email (email.id)}
                    {@const read = overrides[email.id] ?? email.read}
                    {@const showImg =
                      group.illustratedIds.has(email.id)
                        ? safeHttpUrl(email.previewImage)
                        : null}
                    <li
                      class="story-card"
                      class:has-media={Boolean(showImg)}
                      id={`email-${email.id}`}
                    >
                      <div class="story-eyebrow">
                        <span class="byline-sender">
                          {@render sourceAvatar(email)}
                          <span>{email.sender}</span>
                        </span>
                        {@render readToggleButton(email, read)}
                      </div>

                      <a
                        class="story-link"
                        aria-haspopup="dialog"
                        href={emailHref(email.id)}
                        onclick={(event) => openEmail(event, email.id)}
                        onpointerenter={() =>
                          $auth.token && prefetchEmail(email.id, $auth.token)}
                        onfocus={() =>
                          $auth.token && prefetchEmail(email.id, $auth.token)}
                      >
                        {#if showImg}
                          <figure class="story-media card-media">
                            <img
                              src={showImg}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerpolicy="no-referrer"
                              onload={handleMediaLoad}
                              onerror={handleMediaError}
                            />
                          </figure>
                        {/if}

                        <strong class="story-headline" class:read>
                          {email.subject || "(No subject)"}
                        </strong>

                        {#if email.excerpt}
                          <p class="story-excerpt">{email.excerpt}</p>
                        {/if}

                        {#if email.date}
                          <small class="date">{email.date}</small>
                        {/if}
                      </a>

                      {#if errors[email.id]}
                        <span class="row-error" role="alert">{errors[email.id]}</span>
                      {/if}
                    </li>
                  {/each}
                  {#each gridFillers(group.emails.length) as filler}
                    <li
                      class="story-card story-filler"
                      class:filler-2={filler.tablet}
                      class:filler-3={filler.desktop}
                      aria-hidden="true"
                    ></li>
                  {/each}
                </ul>
              </section>
            {/each}
          </div>
        {/if}

        {#each [
          { title: "Saved Links", items: savedLinks },
          { title: "From Feeds You Follow", items: followedLinks },
        ] as linkSection}
          {#if linkSection.items.length}
            <section class="subsection links-section">
              <div class="section-bar">
                <h2 class="section-heading">{linkSection.title}</h2>
                <span class="section-meta">
                  {linkSection.items.length}
                  {linkSection.items.length === 1 ? "link" : "links"}
                </span>
              </div>

              <ul class="story-grid links-grid">
                {#each linkSection.items as link}
                  {@const ogImg = safeHttpUrl(link.ogImage)}
                  <li class="story-card link-card">
                    <a
                      class="story-link"
                      href={safeHttpUrl(link.url) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {#if ogImg}
                        <figure class="story-media link-media">
                          <img
                            src={ogImg}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            referrerpolicy="no-referrer"
                            onload={handleMediaLoad}
                            onerror={handleMediaError}
                          />
                        </figure>
                      {/if}
                      <span class="byline-sender">{link.source}</span>
                      <strong class="story-headline">{link.title}</strong>
                      <small class="url">{link.url}</small>
                      {#if link.date}
                        <small class="date">{link.date}</small>
                      {/if}
                    </a>
                  </li>
                {/each}
                {#each gridFillers(linkSection.items.length) as filler}
                  <li
                    class="story-card story-filler"
                    class:filler-2={filler.tablet}
                    class:filler-3={filler.desktop}
                    aria-hidden="true"
                  ></li>
                {/each}
              </ul>
            </section>
          {/if}
        {/each}

        {#if !digest.links.length && !digest.emailGroups.length}
          <p class="empty-digest">This digest has no emails or links.</p>
        {/if}
      </article>
    {:else}
      <div class="error">Digest not found</div>
    {/if}
  </div>

<style>
  .digest-container {
    --rule-heavy: var(--ink);
    --rule-dark: light-dark(#2b2b2b, #8a8a94);
    --rule-soft: light-dark(#b0ada4, #4c4c54);
    margin: 0 auto;
    padding: clamp(1.25rem, 3.5vw, 2.25rem) clamp(0.9rem, 3vw, 2rem) 3.5rem;
    max-width: var(--shell-width);
    background-color: var(--paper-surface);
    background-image: var(--newsprint-texture);
    background-size: 400px 400px;
  }

  /* Broadsheet container */
  .newspaper {
    margin: 0 auto;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  /* Masthead */
  .masthead {
    margin-bottom: 1.75rem;
    text-align: center;
  }

  .masthead-top {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 0.75rem;
    border-top: 3px solid var(--rule-heavy);
    border-bottom: 1px solid var(--rule-dark);
    padding: 0.6rem 0;
  }

  .edition-meta {
    color: var(--ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    text-align: left;
  }

  .edition-counts {
    text-align: right;
  }

  .digest-logo {
    display: grid;
    place-items: center;
  }

  .digest-logo :global(svg) {
    width: 3rem;
    height: auto;
  }

  .nameplate {
    margin: 1rem 0 0.85rem;
    font-family: var(--font-body);
    font-size: clamp(2rem, 4.5vw, 3.35rem);
    font-weight: 700;
    line-height: 1.05;
    letter-spacing: -0.025em;
  }

  .dateline {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.4rem 0.75rem;
    border-top: 1px solid var(--rule-dark);
    border-bottom: 4px double var(--rule-heavy);
    padding: 0.45rem 0;
    color: var(--ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.75rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  /* Section header bars */
  .section-bar {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    margin-bottom: 1.15rem;
    border-bottom: 2px solid var(--rule-heavy);
    padding-bottom: 0.4rem;
  }

  .section-kicker,
  .section-heading {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--ink);

    a {
      color: inherit;
      text-decoration: none;

      &:hover {
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    }
  }

  .section-meta {
    color: var(--ink-subtle);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  /* Featured front-page section */
  .featured-section {
    margin-bottom: 2rem;
    border-bottom: 4px double var(--rule-heavy);
    padding-bottom: 1.75rem;
  }

  .featured-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }

  @media (min-width: 860px) {
    .featured-grid:not(.solo) {
      grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
      gap: 0;
    }

    .featured-grid:not(.solo) .lead-story {
      padding-right: 1.75rem;
    }

    .featured-grid:not(.solo) .featured-rail {
      border-top: 0;
      border-left: 1px solid var(--rule-dark);
      padding-top: 0;
      padding-left: 1.75rem;
    }
  }

  .lead-headline {
    margin: 0.25rem 0 0.5rem;
    font-family: var(--font-body);
    font-size: clamp(1.65rem, 3vw, 2.45rem);
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -0.025em;
  }

  .lead-excerpt {
    margin: 0.75rem 0 0;
    color: var(--ink-muted);
    font-size: 1.05rem;
    line-height: 1.5;
  }

  /* Featured side rail */
  .featured-rail {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--rule-dark);
    padding-top: 1.25rem;
  }

  .rail-story {
    padding: 1rem 0;
    border-top: 1px solid var(--rule-dark);

    &:first-child {
      padding-top: 0;
      border-top: 0;
    }

    &:last-child {
      padding-bottom: 0;
    }
  }

  .rail-headline {
    margin: 0.2rem 0 0.35rem;
    font-family: var(--font-body);
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.015em;
  }

  /* Story eyebrow / kicker / byline */
  .story-eyebrow {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.3rem;
    min-height: 1.375rem;
  }

  .kicker {
    display: inline-block;
    border: 1px solid var(--rule-dark);
    padding: 0.1rem 0.4rem;
    color: var(--ink);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.08em;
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

  .byline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin: 0;
    color: var(--ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.74rem;
    letter-spacing: 0.03em;
  }

  .sender,
  .byline-sender {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    color: var(--ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .source-avatar {
    display: grid;
    flex: none;
    place-items: center;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    background-color: var(--source-color);
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0;

    &:has(:global(img)) {
      border-radius: 0;
      background-color: transparent;
    }
  }

  .source-avatar :global(.avatar-frame) {
    width: 100%;
    height: 100%;
  }

  .byline-sep {
    opacity: 0.6;
  }

  /* Editorial imagery */
  .story-media {
    margin: 0.65rem 0 0.7rem;
    border: 1px solid var(--rule-dark);
    background: var(--surface);
    overflow: hidden;

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  .lead-media {
    aspect-ratio: 16 / 9;
  }

  .rail-media {
    margin-top: 0.35rem;
    margin-bottom: 0.55rem;
    aspect-ratio: 16 / 9;
  }

  .card-media,
  .link-media {
    margin-top: 0.25rem;
    margin-bottom: 0.65rem;
    aspect-ratio: 16 / 10;
  }

  /* Subsections */
  .subsections {
    display: flex;
    flex-direction: column;
    gap: 2.25rem;
  }

  .subsection + .subsection {
    padding-top: 0.25rem;
  }

  .links-section {
    margin-top: 2.25rem;
    border-top: 4px double var(--rule-heavy);
    padding-top: 1.5rem;
  }

  .story-grid {
    display: grid;
    grid-template-columns: 1fr;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .story-card {
    display: flex;
    flex-direction: column;
    padding: 1.1rem 0;
    border-top: 1px solid var(--rule-dark);

    &:first-child {
      padding-top: 0.15rem;
      border-top: 0;
    }
  }

  .story-filler {
    display: none;
    pointer-events: none;
  }

  @media (min-width: 640px) and (max-width: 959px) {
    .story-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .story-filler.filler-2 {
      display: block;
    }

    .story-card {
      padding: 1.15rem 1.25rem;
      border-top: 1px solid var(--rule-dark);
      border-left: 1px solid var(--rule-dark);
    }

    .story-card:nth-child(2n + 1) {
      padding-left: 0;
      border-left: 0;
    }

    .story-card:nth-child(2n) {
      padding-right: 0;
    }

    .story-card:nth-child(-n + 2) {
      padding-top: 0.2rem;
      border-top: 0;
    }
  }

  @media (min-width: 960px) {
    .story-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .story-filler.filler-3 {
      display: block;
    }

    .story-card {
      padding: 1.15rem 1.35rem;
      border-top: 1px solid var(--rule-dark);
      border-left: 1px solid var(--rule-dark);
    }

    .story-card:nth-child(3n + 1) {
      padding-left: 0;
      border-left: 0;
    }

    .story-card:nth-child(3n) {
      padding-right: 0;
    }

    .story-card:nth-child(-n + 3) {
      padding-top: 0.2rem;
      border-top: 0;
    }
  }

  .story-link {
    display: block;
    color: inherit;
    text-decoration: none;
  }

  .story-headline {
    display: block;
    margin: 0.15rem 0 0.35rem;
    font-family: var(--font-body);
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.25;
    letter-spacing: -0.01em;
  }

  .story-link:hover .lead-headline,
  .story-link:focus-visible .lead-headline,
  .story-link:hover .rail-headline,
  .story-link:focus-visible .rail-headline,
  .story-link:hover .story-headline,
  .story-link:focus-visible .story-headline {
    text-decoration: underline;
    text-underline-offset: 0.14em;
  }

  .lead-headline.read,
  .rail-headline.read,
  .story-headline.read {
    text-decoration-line: line-through;
    color: var(--ink-muted);
  }

  .story-link:is(:hover, :focus-visible) :is(.lead-headline, .rail-headline, .story-headline).read {
    text-decoration-line: underline line-through;
  }

  .story-excerpt {
    display: -webkit-box;
    margin: 0.35rem 0 0.45rem;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--ink-muted);
    font-size: 0.92rem;
    line-height: 1.45;
  }

  .date,
  .url {
    display: block;
    color: var(--ink-subtle);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.7rem;
  }

  .url {
    margin: 0.2rem 0 0.25rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .read-toggle {
    position: relative;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 1.375rem;
    height: 1.375rem;
    padding: 0;
    border: 1px solid var(--rule-soft);
    border-radius: 2px;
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
    border-color: var(--rule-heavy);
    color: var(--ink);
  }

  .read-toggle:disabled {
    opacity: 0.55;
  }

  .row-error {
    margin-top: 0.35rem;
    color: var(--accent);
    font-size: 0.78rem;
  }

  .empty-digest,
  .error {
    padding: 2.5rem;
    text-align: center;
    color: var(--ink-muted);
  }

  @media (max-width: 520px) {
    .masthead-top {
      grid-template-columns: 1fr;
      justify-items: center;
      gap: 0.35rem;
    }

    .edition-meta,
    .edition-counts {
      text-align: center;
    }
  }

  .email-dialog {
    position: fixed;
    inset: 0;
    width: min(var(--container-width), calc(100% - 1.5rem));
    max-height: calc(100dvh - 1.5rem);
    margin: auto;
    border: 0;
    padding: 0;
    background: transparent;
    overflow: visible;
  }

  @media (min-width: 768px) {
    .email-dialog {
      width: min(var(--container-width), calc(100% - 7.5rem));
    }
  }

  .email-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  .email-dialog::backdrop {
    background-color: light-dark(rgb(255 255 255 / 72%), rgb(0 0 0 / 72%));
  }

  @media (prefers-reduced-motion: no-preference) {
    .email-dialog[open]::backdrop {
      animation: fade-in 60ms ease-out;
    }
  }

  @keyframes fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
</style>
