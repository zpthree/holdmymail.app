<script lang="ts">
  import { auth, clearAuth } from "$lib/stores/auth";
  import { authApi, billingApi, type ThemePreference } from "$lib/api";
  import {
    formatBillingDate,
    formatIntervalLabel,
    getSubscriptionBadge,
  } from "$lib/billing";
  import { goto, invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import SEO from "$lib/components/SEO.svelte";

  let { data } = $props();

  const uid = $derived($page.params.uid);

  // Redirect if viewing another user's page
  $effect(() => {
    if ($auth.user && uid !== $auth.user.username) {
      goto(`/user/${$auth.user.username}`);
    }
  });

  // Initial values from loaded data
  // eslint-disable-next-line -- intentionally capturing initial load values for form fields
  const loadedUser = data.user;
  const {
    email: initialEmail = "",
    deliveryEmail: initialDeliveryEmail = loadedUser?.deliveryEmail || "",
    digestFrequency: initialDigestFrequency = "none",
    digestDay: initialDigestDay = "monday",
    digestTime: initialDigestTime = "09:00",
    timezone: initialTimezone = "",
    username = "",
    createdAt = 0,
  } = loadedUser ?? {};
  const seoUserId = loadedUser?.id || uid;
  const seoTitle = loadedUser?.username || "Account Settings";

  // Account fields
  let email = $state(initialEmail);
  let currentPassword = $state("");
  let newPassword = $state("");

  // Delivery settings
  let deliveryEmail = $state(initialDeliveryEmail || email);
  let digestFrequency = $state(initialDigestFrequency);
  let digestDay = $state(initialDigestDay);
  let digestTime = $state(initialDigestTime);
  let timezone = $state(
    initialTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  );

  // Shareable links
  let linksPublic = $state(Boolean(loadedUser?.linksPublic));
  let newLinksPublic = $state(loadedUser?.newLinksPublic ?? true);
  let savingSharing = $state(false);
  let copied = $state(false);
  const feedPath = `/feed/${username}`;
  let feedUrl = $state(feedPath);

  $effect(() => {
    feedUrl = `${window.location.origin}${feedPath}`;
  });

  // UI state
  let saving = $state(false);
  let savingDelivery = $state(false);
  let changingPassword = $state(false);
  let deletingAccount = $state(false);
  let openingPortal = $state(false);
  let message = $state("");
  let error = $state("");

  const subscription = $derived(
    data.user?.subscription ?? $auth.user?.subscription ?? null,
  );
  const subscriptionBadge = $derived(getSubscriptionBadge(subscription));

  async function openBillingPortal() {
    if (!$auth.token || !$auth.user) return;
    openingPortal = true;
    error = "";
    try {
      const { url } = await billingApi.createPortal(
        $auth.token,
        `/user/${$auth.user.username}`,
      );
      window.location.href = url;
    } catch (err) {
      showError(
        err instanceof Error ? err.message : "Failed to open billing portal",
      );
      openingPortal = false;
    }
  }

  function showMessage(msg: string) {
    message = msg;
    error = "";
    setTimeout(() => (message = ""), 3000);
  }

  function showError(msg: string) {
    error = msg;
    message = "";
  }

  async function updateEmail() {
    if (!$auth.token || !$auth.user) return;
    if (!email.trim()) return showError("Email is required");

    saving = true;
    error = "";
    try {
      await authApi.updateUser(
        $auth.user.id,
        { email: email.trim() },
        $auth.token,
      );
      showMessage("Email updated");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to update email");
    } finally {
      saving = false;
    }
  }

  async function changePassword() {
    if (!$auth.token || !$auth.user) return;
    if (!currentPassword) return showError("Current password is required");
    if (!newPassword) return showError("New password is required");
    if (newPassword.length < 8)
      return showError("Password must be at least 8 characters");

    changingPassword = true;
    error = "";
    try {
      await authApi.updateUser(
        $auth.user.id,
        { currentPassword, password: newPassword },
        $auth.token,
      );
      currentPassword = "";
      newPassword = "";
      showMessage("Password updated");
    } catch (err) {
      showError(
        err instanceof Error ? err.message : "Failed to update password",
      );
    } finally {
      changingPassword = false;
    }
  }

  async function saveDeliverySettings() {
    if (!$auth.token || !$auth.user) return;

    savingDelivery = true;
    error = "";
    try {
      await authApi.updateUser(
        $auth.user.id,
        {
          deliveryEmail: deliveryEmail.trim(),
          digestFrequency,
          digestDay,
          digestTime,
          timezone,
        },
        $auth.token,
      );
      showMessage("Delivery settings saved");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      savingDelivery = false;
    }
  }

  let savingTheme = $state(false);

  async function saveTheme(select: HTMLSelectElement) {
    if (!$auth.token || !$auth.user) return;
    savingTheme = true;
    try {
      await authApi.updateUser(
        $auth.user.id,
        { theme: select.value as ThemePreference },
        $auth.token,
      );
      await invalidateAll();
      showMessage("Theme saved");
    } catch (err) {
      select.value = data.user?.theme ?? "system";
      showError(err instanceof Error ? err.message : "Failed to save theme");
    } finally {
      savingTheme = false;
    }
  }

  async function saveSharing(setting: "linksPublic" | "newLinksPublic", input: HTMLInputElement) {
    if (!$auth.token || !$auth.user) return;

    const enabled = input.checked;
    savingSharing = true;
    error = "";
    try {
      await authApi.updateUser(
        $auth.user.id,
        { [setting]: enabled },
        $auth.token,
      );
      if (setting === "linksPublic") {
        linksPublic = enabled;
        showMessage(enabled ? "Links feed is now public" : "Links feed is now private");
      } else {
        newLinksPublic = enabled;
        showMessage("Default visibility saved");
      }
      await invalidateAll();
    } catch (err) {
      input.checked = setting === "linksPublic" ? linksPublic : newLinksPublic;
      showError(
        err instanceof Error ? err.message : "Failed to update sharing",
      );
    } finally {
      savingSharing = false;
    }
  }

  async function copyFeedUrl() {
    try {
      await navigator.clipboard.writeText(feedUrl);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      showError("Could not copy link");
    }
  }

  async function deleteAccount() {
    if (!$auth.token || !$auth.user) return;
    if (
      !confirm(
        "Are you sure you want to delete your account? This action cannot be undone.",
      )
    )
      return;
    if (
      !confirm(
        "This will permanently delete all your emails, links, and data. Continue?",
      )
    )
      return;

    deletingAccount = true;
    try {
      await authApi.deleteUser($auth.user.id, $auth.token);
      clearAuth();
      goto("/auth/login");
    } catch (err) {
      showError(
        err instanceof Error ? err.message : "Failed to delete account",
      );
      deletingAccount = false;
    }
  }
</script>

<SEO
  path={`/user/${seoUserId}`}
  data={{
    meta_title: seoTitle,
    meta_description: "Manage your Hold My Mail account settings.",
  }}
/>

<div class="user-page">
  <h1>Account Settings</h1>

  {#if message}
    <div class="toast success">{message}</div>
  {/if}
  {#if error}
    <div class="toast error">{error}</div>
  {/if}

  <div class="settings-layout">
    <nav aria-label="Account settings">
      <a href="#subscription">Subscription</a>
      <a href="#appearance">Appearance</a>
      <a href="#shareable-links">Shareable Links</a>
      <a href="#email-address">Email Address</a>
      <a href="#change-password">Change Password</a>
      <a href="#mail-delivery">Mail Delivery</a>
      <a href="#account-info">Account Info</a>
      <a href="#danger-zone">Danger Zone</a>
      {#if loadedUser?.isAdmin}
        <a href="/admin">Admin tools</a>
      {/if}
      <a href="/auth/logout">Log out</a>
    </nav>
    <div class="settings-content">
      <!-- Subscription & Billing -->
      <section id="subscription" class="card">
        <div class="card-head">
          <h2>Subscription</h2>
          <span class="sub-badge tone-{subscriptionBadge.tone}"
            >{subscriptionBadge.label}</span
          >
        </div>
        <p class="hint">
          {#if subscription?.isAdminBypass && subscription.status === "none"}
            Full access is enabled for your admin account.
          {:else if subscription?.status === "trialing"}
            {formatIntervalLabel(subscription.interval)} plan &middot; Free trial ends
            {formatBillingDate(
              subscription.trialEnd ?? subscription.currentPeriodEnd,
            )}.
          {:else if subscription?.status === "active"}
            {formatIntervalLabel(subscription.interval)} plan &middot;
            {subscription.cancelAtPeriodEnd
              ? `Cancels on ${formatBillingDate(subscription.currentPeriodEnd)}.`
              : `Renews on ${formatBillingDate(subscription.currentPeriodEnd)}.`}
          {:else if subscription?.status === "past_due" || subscription?.status === "unpaid"}
            Payment failed. Update your payment method to restore access.
          {:else if subscription?.status === "canceled"}
            Your subscription has ended. Resubscribe anytime to restore access.
          {:else}
            Choose a monthly or yearly plan to activate your Hold My Mail inbox.
          {/if}
        </p>
        <div class="billing-actions">
          {#if subscription?.hasCustomer}
            <button
              type="button"
              class="btn btn-black"
              onclick={openBillingPortal}
              disabled={openingPortal}
            >
              {openingPortal ? "Opening…" : "Manage Billing"}
            </button>
          {/if}
          {#if !subscription?.hasAccess || subscription?.status === "canceled"}
            <a href="/billing" class="btn btn-accent">Choose a Plan</a>
          {:else if !subscription?.hasCustomer && !subscription?.isAdminBypass}
            <a href="/billing" class="btn btn-white">View Plans</a>
          {/if}
        </div>
      </section>

      <hr />

      <section id="appearance" class="card">
        <h2>Appearance</h2>
        <label>
          <span>Theme</span>
          <select
            value={data.user?.theme ?? "system"}
            disabled={savingTheme}
            onchange={(event) => saveTheme(event.currentTarget)}
          >
            <option value="system">Use device setting</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </section>

      <hr />

      <!-- Shareable Links Section -->
      <section id="shareable-links" class="card">
        <h2>Shareable Links</h2>
        <p class="hint">
          Make your saved links viewable by anyone with the link. You can hide
          individual links from your feed on the Links page.
        </p>
        <label class="toggle">
          <input
            type="checkbox"
            checked={linksPublic}
            disabled={savingSharing}
            onchange={(e) => saveSharing("linksPublic", e.currentTarget)}
          />
          <span>Make my links feed public</span>
        </label>
        <label class="toggle">
          <input
            type="checkbox"
            checked={newLinksPublic}
            disabled={savingSharing}
            onchange={(e) => saveSharing("newLinksPublic", e.currentTarget)}
          />
          <span>Include new links in my public feed by default</span>
        </label>
        {#if linksPublic}
          <div class="share-url">
            <a href={feedPath} target="_blank" rel="noopener noreferrer"
              >{feedUrl}</a
            >
            <button type="button" class="btn btn-white" onclick={copyFeedUrl}>
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        {/if}
      </section>

      <hr />

      <!-- Email Section -->
      <section id="email-address" class="card">
        <h2>Email Address</h2>
        <form
          onsubmit={(e) => {
            e.preventDefault();
            updateEmail();
          }}
        >
          <label>
            <span>Email</span>
            <input type="email" bind:value={email} required />
          </label>
          <button type="submit" class="btn btn-black" disabled={saving}>
            {saving ? "Saving…" : "Update Email"}
          </button>
        </form>
      </section>

      <hr />

      <!-- Password Section -->
      <section id="change-password" class="card">
        <h2>Change Password</h2>
        <form
          onsubmit={(e) => {
            e.preventDefault();
            changePassword();
          }}
        >
          <label>
            <span>Current Password</span>
            <input type="password" bind:value={currentPassword} required />
          </label>
          <label>
            <span>New Password</span>
            <input
              type="password"
              bind:value={newPassword}
              minlength="8"
              required
            />
          </label>
          <button type="submit" class="btn btn-black" disabled={changingPassword}>
            {changingPassword ? "Updating…" : "Change Password"}
          </button>
        </form>
      </section>

      <hr />

      <!-- Delivery Settings Section -->
      <section id="mail-delivery" class="card">
        <h2>Mail Delivery</h2>
        <p class="hint">
          Configure how and when your held emails are delivered to you. If you
          choose a time that has already passed today, held mail is sent right
          away.
        </p>
        <form
          onsubmit={(e) => {
            e.preventDefault();
            saveDeliverySettings();
          }}
        >
          <label>
            <span>Delivery Email</span>
            <input
              type="email"
              bind:value={deliveryEmail}
              placeholder="Where to send digests (defaults to account email)"
            />
          </label>
          <label>
            <span>Digest Frequency</span>
            <select bind:value={digestFrequency}>
              <option value="none">None (manual only)</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
          {#if digestFrequency === "weekly"}
            <label>
              <span>Day of Week</span>
              <select bind:value={digestDay}>
                <option value="monday">Monday</option>
                <option value="tuesday">Tuesday</option>
                <option value="wednesday">Wednesday</option>
                <option value="thursday">Thursday</option>
                <option value="friday">Friday</option>
                <option value="saturday">Saturday</option>
                <option value="sunday">Sunday</option>
              </select>
            </label>
          {/if}
          {#if digestFrequency !== "none"}
            <label>
              <span>Delivery Time</span>
              <input type="time" bind:value={digestTime} />
            </label>
          {/if}
          <label>
            <span>Timezone</span>
            <select bind:value={timezone}>
              {#each Intl.supportedValuesOf("timeZone") as tz}
                <option value={tz}>{tz.replace(/_/g, " ")}</option>
              {/each}
            </select>
            <span class="field-hint">Used for scheduling delivery times</span>
          </label>
          <button type="submit" class="btn btn-black" disabled={savingDelivery}>
            {savingDelivery ? "Saving…" : "Save Delivery Settings"}
          </button>
        </form>
      </section>

      <hr />

      <!-- Account Info -->
      <section id="account-info" class="card">
        <h2>Account Info</h2>
        <dl class="info-grid">
          <dt>Username</dt>
          <dd>{username || "—"}</dd>
          <dt>Mail Address</dt>
          <dd>{username || "user"}@inbox.holdmymail.app</dd>
          <dt>Member Since</dt>
          <dd>
            {createdAt
              ? new Date(createdAt).toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })
              : "—"}
          </dd>
        </dl>
      </section>

      <hr />

      <!-- Danger Zone -->
      <section id="danger-zone" class="card danger-zone">
        <h2>Danger Zone</h2>
        <p>Permanently delete your account and all associated data.</p>
        <button
          class="btn btn-accent"
          onclick={deleteAccount}
          disabled={deletingAccount}
        >
          {deletingAccount ? "Deleting…" : "Delete Account"}
        </button>
      </section>
    </div>
  </div>
</div>

<style>
  .user-page {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: 1000px;
  }

  .settings-layout {
    display: grid;
    grid-template-columns: 12rem minmax(0, 1fr);
    gap: 2rem;
    align-items: start;
  }

  nav {
    display: grid;
    position: sticky;
    top: 5rem;
    gap: 0.25rem;
  }

  nav a {
    padding: 0.5rem 0.75rem;
    border-radius: var(--br-sm);
    color: var(--ink);
    text-decoration: none;
  }

  nav a:hover, nav a:focus-visible {
    background: var(--surface);
    text-decoration: underline;
  }

  section[id] {
    scroll-margin-top: 5rem;
  }

  @media (max-width: 700px) {
    .settings-layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }

    nav {
      position: static;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  h1 {
    margin: 0 0 1.75rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 1rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .toast {
    margin-bottom: 1.25rem;
    border-radius: var(--br-sm);
    padding: 0.75rem 1rem;
    font-weight: 500;
    font-size: var(--fs-sm);
  }

  .toast.success {
    border: 1px solid #b7e4c7;
    background: #edf9f1;
    color: #166534;
  }

  .toast.error {
    border: 1px solid var(--accent-border);
    background: var(--accent-tint);
    color: var(--accent);
  }

  .settings-content > hr {
    margin: 0.75rem 0;
    border: 0;
    border-top: 1px solid var(--border-hairline);
  }

  .card {
    border-radius: var(--br-lg);
    background: var(--surface);
    padding: 1.5rem;
  }

  .card h2 {
    margin: 0;
    font-weight: 700;
    font-size: 1.15rem;
  }

  .card:not(.flex) h2 {
    margin: 0 0 0.85rem;
  }

  .card .hint {
    margin: -0.35rem 0 1.1rem;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    line-height: 1.55;
  }

  .card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 0.85rem;
  }

  .card-head h2 {
    margin: 0 !important;
  }

  .sub-badge {
    display: inline-block;
    border-radius: var(--br-full);
    padding: 0.2rem 0.65rem;
    font-weight: 600;
    font-size: var(--fs-xs);
    white-space: nowrap;
  }

  .sub-badge.tone-success {
    background: #edf9f1;
    color: #166534;
  }

  .sub-badge.tone-warning {
    background: #fef9e7;
    color: #92400e;
  }

  .sub-badge.tone-danger {
    background: var(--accent-tint);
    color: var(--accent);
  }

  .sub-badge.tone-admin {
    background: var(--ink);
    color: var(--surface);
  }

  .sub-badge.tone-neutral {
    background: var(--surface-subtle);
    color: var(--ink-muted);
  }

  .billing-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  label span {
    color: var(--ink);
    font-weight: 600;
    font-size: 0.86rem;
  }

  .field-hint {
    color: var(--ink-subtle);
    font-weight: 400;
    font-size: var(--fs-xs);
  }

  input,
  select {
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.65rem 0.85rem;
    color: var(--ink);
    font: inherit;
    font-size: 0.95rem;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;

    &:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-ring);
    }
  }

  select {
    cursor: pointer;
  }

  label.toggle {
    flex-direction: row;
    align-items: center;
    gap: 0.55rem;
    cursor: pointer;
  }

  label.toggle input {
    width: 1.05rem;
    height: 1.05rem;
    accent-color: var(--accent);
  }

  .share-url {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin-top: 1rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    padding: 0.65rem 0.85rem;
    font-size: var(--fs-sm);
  }

  .share-url a {
    color: var(--ink);
    font-weight: 500;
    overflow-wrap: anywhere;

    &:hover {
      color: var(--accent);
    }
  }

  .share-url .btn {
    padding: 0.35rem 0.75rem;
    font-size: 0.84rem;
  }

  .info-grid {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.6rem 1.5rem;
    margin: 0;
    font-size: var(--fs-sm);
  }

  .info-grid dt {
    color: var(--ink-subtle);
    font-weight: 500;
  }

  .info-grid dd {
    margin: 0;
    color: var(--ink);
    font-weight: 500;
  }

  .btn {
    align-self: start;
    padding-inline: 1.25rem;
  }

  .danger-zone {
    background: oklch(from var(--accent) l c h / 0.02);
  }

  .danger-zone h2 {
    color: var(--accent);
  }

  .danger-zone p {
    margin: 0 0 1rem;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
  }
</style>
