<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import { sourceFavicon } from "$lib/sourceFavicon";
  import { onDestroy, untrack } from "svelte";
  import { auth } from "$lib/stores/auth";
  import { clearEmailCache } from "$lib/stores/emailCache";
  import { senderApi, type Sender } from "$lib/api";
  import { contrastInk } from "$lib/contrastInk";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";

  let { data } = $props();

  let sender = $derived<Sender | null>(data.sender);
  let error = $derived(data.loadError || "");
  let saving = $state(false);
  let saveError = $state("");
  let saveVersion = 0;
  let refreshing = $state(false);
  let faviconStatus = $state("");
  let refreshedImage = $state<string>();

  const initialSender = untrack(() => data.sender);
  let syncedUid = initialSender?._id ?? null;

  // Form fields initialized synchronously for SSR and re-synced only on sender change
  let name = $state(initialSender?.name ?? "");
  let email = $state(initialSender?.email ?? "");
  let faviconUrl = $state(initialSender?.faviconUrl ?? "");
  let savedFaviconUrl = $state(initialSender?.faviconUrl ?? "");
  let color = $state(initialSender?.color || "#0066cc");
  let tags = $state(initialSender ? initialSender.tags.map((t) => t.name).join(", ") : "");
  let digestFrequency = $state(initialSender?.digestFrequency || "");
  let digestDay = $state(initialSender?.digestDay || "monday");
  let digestTime = $state(initialSender?.digestTime || "09:00");

  const iconChanged = $derived(sourceFavicon(email, faviconUrl) !== sourceFavicon(sender?.email ?? "", savedFaviconUrl));

  const uid = $derived($page.params.uid);

  onDestroy(() => {
    saveVersion += 1;
  });

  $effect(() => {
    const s = data.sender;
    if (!s) {
      syncedUid = null;
      saveVersion += 1;
      saving = false;
      saveError = "";
      return;
    }
    if (s._id === syncedUid) return;
    syncedUid = s._id;
    refreshedImage = undefined;
    refreshing = false;
    faviconStatus = "";
    saveVersion += 1;
    saving = false;
    name = s.name;
    email = s.email;
    faviconUrl = s.faviconUrl ?? "";
    savedFaviconUrl = s.faviconUrl ?? "";
    color = s.color || "#0066cc";
    tags = s.tags.map((t) => t.name).join(", ");
    digestFrequency = s.digestFrequency || "";
    digestDay = s.digestDay || "monday";
    digestTime = s.digestTime || "09:00";
    saveError = "";
  });

  async function refreshFavicon() {
    const token = $auth.token || data.token;
    if (!token || !uid || refreshing || saving || iconChanged) return;
    const version = saveVersion;
    refreshing = true;
    faviconStatus = "";
    try {
      const result = await senderApi.favicon(uid, token, true);
      if (version === saveVersion) {
        refreshedImage = result.image ?? undefined;
        if (result.faviconUrl) {
          faviconUrl = result.faviconUrl;
          savedFaviconUrl = result.faviconUrl;
        }
        faviconStatus = "Favicon refreshed.";
      }
    } catch (err) {
      if (version === saveVersion) faviconStatus = err instanceof Error ? err.message : "Favicon refresh failed.";
    } finally {
      if (version === saveVersion) refreshing = false;
    }
  }

  async function handleSave(e: SubmitEvent) {
    e.preventDefault();
    if (saving || refreshing) return;
    const token = $auth.token || data.token;
    const targetUid = uid;
    if (!token || !targetUid) return;

    const version = ++saveVersion;
    saving = true;
    saveError = "";

    try {
      const tagList = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      await senderApi.update(
        targetUid,
        {
          name: name.trim(),
          email: email.trim(),
          faviconUrl: faviconUrl.trim(),
          color,
          tags: tagList,
          digestFrequency: digestFrequency || undefined,
          digestDay: digestFrequency === "weekly" ? digestDay : undefined,
          digestTime:
            digestFrequency && digestFrequency !== "realtime"
              ? digestTime
              : undefined,
        },
        token,
      );

      clearEmailCache();
      if (version === saveVersion) {
        await goto(`/sources/${targetUid}`);
      }
    } catch (err) {
      if (version === saveVersion) {
        saveError = err instanceof Error ? err.message : "Failed to save changes";
      }
    } finally {
      if (version === saveVersion) {
        saving = false;
      }
    }
  }
</script>

<div class="edit-source">
  <nav>
    <a href="/sources/{uid}" class="back"><HeroIcon name="arrow-left" /> Back</a>
  </nav>

  {#if error}
    <div class="error">{error}</div>
  {:else if sender}
    <h1>Edit {sender.name}</h1>

    <form onsubmit={handleSave}>
      <div class="field">
        <label for="name">Name</label>
        <input id="name" type="text" bind:value={name} required />
      </div>

      <div class="field">
        <label for="email">Email address</label>
        <input id="email" type="email" bind:value={email} required />
      </div>

      <div class="field">
        <label for="favicon-url">Favicon URL <span class="label-hint">optional</span></label>
        <input id="favicon-url" type="url" pattern="https?://.+" maxlength="2048"
          bind:value={faviconUrl} placeholder="https://example.com" aria-describedby="favicon-hint" />
        <small id="favicon-hint">Enter a website origin or a direct icon URL. Leave blank to use the email domain.</small>
        <button type="button" class="btn btn-white" disabled={refreshing || saving || iconChanged} onclick={refreshFavicon}>
          {refreshing ? "Refreshing…" : "Refresh favicon"}
        </button>
        <small role="status">{iconChanged ? "Save changes to use the new favicon." : faviconStatus}</small>
      </div>

      <div class="field">
        <label for="tags"
          >Tags <span class="label-hint">comma-separated</span></label
        >
        <input
          id="tags"
          type="text"
          bind:value={tags}
          placeholder="newsletter, tech, weekly"
        />
      </div>

      <div class="field">
        <label for="color">Color</label>
        <div class="color-picker">
          {#each ["#0066cc", "#3b82f6", "#8b5cf6", "#a855f7", "#FFDF00", "#807000", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#64748b", "#78716c"] as swatch}
            <button
              type="button"
              class="color-swatch"
              class:active={color === swatch}
              style="background: {swatch}"
              onclick={() => (color = swatch)}
              aria-label="Select color {swatch}"
            ></button>
          {/each}
        </div>
        <div class="color-preview">
          <input
            id="color"
            type="color"
            bind:value={color}
            class="hidden-visually color-input"
            title="Pick a custom color"
          />
          <label
            for="color"
            class="preview-avatar"
            style:--source-color={color}
            style:--fallback-ink={contrastInk(color)}
          >
            <SourceAvatar id={sender._id} preview={iconChanged ? sourceFavicon(email, faviconUrl) : refreshedImage} label={name || "?"} />
          </label>
          <span class="color-value">{color}</span>
        </div>
      </div>

      <!-- Schedule section -->
      <fieldset class="schedule">
        <legend>Delivery Schedule</legend>
        <p class="schedule-hint">
          Control when emails from this sender get delivered. Leave as "Use
          default" to inherit your account-level delivery settings.
        </p>

        <div class="field">
          <label for="frequency">Frequency</label>
          <select id="frequency" bind:value={digestFrequency}>
            <option value="">Use default</option>
            <option value="realtime">Real-time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>

        {#if digestFrequency === "weekly"}
          <div class="field">
            <label for="digest-day">Delivery day</label>
            <select id="digest-day" bind:value={digestDay}>
              <option value="monday">Monday</option>
              <option value="tuesday">Tuesday</option>
              <option value="wednesday">Wednesday</option>
              <option value="thursday">Thursday</option>
              <option value="friday">Friday</option>
              <option value="saturday">Saturday</option>
              <option value="sunday">Sunday</option>
            </select>
          </div>
        {/if}

        {#if digestFrequency && digestFrequency !== "realtime"}
          <div class="field">
            <label for="delivery-time">Delivery time</label>
            <input id="delivery-time" type="time" bind:value={digestTime} />
          </div>
        {/if}
      </fieldset>

      {#if saveError}
        <p class="save-error">{saveError}</p>
      {/if}

      <div class="form-actions">
        <a href="/sources/{uid}" class="btn btn-white">Cancel</a>
        <button type="submit" disabled={saving || refreshing} class="btn btn-black">
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </form>
  {:else}
    <div class="error">Source not found</div>
  {/if}
</div>

<style>
  .edit-source {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: 640px;
  }

  nav {
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back {
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    text-decoration: none;
  }

  .back:hover {
    color: var(--ink);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  h1 {
    margin: 0 0 1.5rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .field {
    margin-bottom: 1.25rem;
  }

  label {
    display: block;
    margin-bottom: 0.4rem;
    color: var(--ink);
    font-weight: 600;
    font-size: 0.88rem;
  }

  .label-hint {
    color: var(--ink-subtle);
    font-weight: 400;
    font-size: 0.82rem;
  }

  input,
  select {
    box-sizing: border-box;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.65rem 0.85rem;
    width: 100%;
    color: var(--ink);
    font-size: 0.95rem;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
  }

  input:focus,
  select:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-ring);
  }

  input:disabled,
  select:disabled {
    cursor: not-allowed;
    background: var(--surface-subtle);
    color: var(--ink-subtle);
  }

  .schedule {
    margin: 1.75rem 0;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface-subtle);
    padding: 1.35rem;
  }

  .schedule legend {
    padding: 0 0.45rem;
    color: var(--ink);
    font-weight: 700;
    font-size: 0.98rem;
  }

  .schedule-hint {
    margin: 0 0 1.15rem;
    color: var(--ink-muted);
    font-size: 0.86rem;
    line-height: 1.55;
  }

  .color-picker {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .color-swatch {
    transition:
      border-color 150ms ease,
      transform 150ms ease;
    cursor: pointer;
    border: 2px solid transparent;
    border-radius: 50%;
    padding: 0;
    width: 28px;
    height: 28px;
  }

  .color-swatch:hover {
    transform: scale(1.12);
  }

  .color-swatch.active {
    box-shadow:
      0 0 0 2px #ffffff,
      0 0 0 4px var(--ink);
  }

  .color-input {
    cursor: pointer;
    border: 1px solid var(--border-strong);
    border-radius: 50%;
    padding: 0;
    width: 28px;
    height: 28px;
    overflow: hidden;
  }

  .color-input::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  .color-input::-webkit-color-swatch {
    border: none;
    border-radius: 50%;
  }

  .color-preview {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }

  .preview-avatar :global(.avatar-frame) {
    width: 100%;
    height: 100%;
  }

  .preview-avatar {
    display: flex;
    justify-content: center;
    align-items: center;
    cursor: pointer;
    margin: 0;
    border-radius: 50%;
    --source-ink: var(--fallback-ink);
    background-color: var(--source-color);
    width: 36px;
    height: 36px;
    color: var(--source-ink);
    font-weight: 700;
    font-size: 0.95rem;

    @supports (color: contrast-color(white)) {
      --source-ink: contrast-color(var(--source-color));
    }

    &:has(:global(img)) {
      border-radius: 0;
      background-color: transparent;
    }
  }

  .color-value {
    color: var(--ink-subtle);
    font-size: 0.82rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .save-error {
    margin-bottom: 1rem;
    border: 1px solid var(--accent-border);
    border-radius: var(--br-sm);
    background: var(--accent-tint);
    padding: 0.65rem 0.9rem;
    color: var(--accent);
    font-size: 0.86rem;
  }

  .error {
    padding: 2.5rem;
    color: var(--ink-muted);
    text-align: center;
  }

  .form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.65rem;
    border-top: 1px solid var(--border-hairline);
    padding-top: 1.25rem;
  }
</style>
