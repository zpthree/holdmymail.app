<script lang="ts">
  import { onMount, untrack } from "svelte";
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
  const loadedUser = untrack(() => data.user);
  const {
    email: initialEmail = "",
    name: initialName = "",
    deliveryEmail: initialDeliveryEmail = loadedUser?.deliveryEmail || "",
    digestFrequency: initialDigestFrequency = "none",
    digestDay: initialDigestDay = "monday",
    digestTime: initialDigestTime = "09:00",
    timezone: initialTimezone = "",
    username = "",
    createdAt = 0,
  } = loadedUser ?? {};
  const mailAddress = username ? `${username}@inbox.holdmymail.app` : "";
  const seoUserId = $derived(data.user?.id || uid);
  const seoTitle = loadedUser?.username || "Account Settings";

  const groups = [
    { label: "Profile settings", items: [
      { id: "account-info", label: "Profile", icon: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 8 0 0 1 16 0" },
      { id: "appearance", label: "Appearance", icon: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" },
    ] },
    { label: "Mail and links", items: [
      { id: "mail-delivery", label: "Mail delivery", icon: "M3 5h18v14H3z M3 6l9 7 9-7" },
      { id: "shareable-links", label: "Shareable links", icon: "m10 13 4-4m-6 2-2 2a4 4 0 0 0 6 6l3-3m1-3 2-2a4 4 0 0 0-6-6L9 8" },
    ] },
    { label: "Account settings", items: [
      { id: "email-address", label: "Email address", icon: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm0-4v6c0 4 6 2 6-2a10 10 0 1 0-5 8" },
      { id: "change-password", label: "Password", icon: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3" },
      { id: "subscription", label: "Subscription", icon: "M2 5h20v14H2z M2 10h20" },
      { id: "danger-zone", label: "Delete account", icon: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" },
    ] },
  ];
  let settingsContent: HTMLDivElement;
  let activeSection = $state("account-info");

  onMount(() => {
    const sections = Array.from(settingsContent.querySelectorAll("section[id]"));
    const legacySetting = new URLSearchParams(location.search).get("setting");
    if (!location.hash && legacySetting) {
      sections.find(section => section.id === legacySetting)?.scrollIntoView();
    }

    function updateActiveSection() {
      const page = document.documentElement;
      if (window.scrollY > 0 && window.scrollY + page.clientHeight >= page.scrollHeight - 1) {
        activeSection = sections[sections.length - 1].id;
        return;
      }
      const top = parseFloat(getComputedStyle(sections[0]).scrollMarginTop) + 1;
      let current = sections[0];
      for (const section of sections) {
        if (section.getBoundingClientRect().top > top) break;
        current = section;
      }
      activeSection = current.id;
    }

    updateActiveSection();
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection);
    const observer = new ResizeObserver(updateActiveSection);
    sections.forEach(section => observer.observe(section));
    return () => {
      window.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("resize", updateActiveSection);
      observer.disconnect();
      clearTimeout(noticeTimer);
    };
  });

  let avatarFailed = $state(false);
  let noticeTimer: ReturnType<typeof setTimeout>;
  const profileEmail = $derived(data.user?.email ?? "");
  const profileName = $derived(data.user?.name?.trim() || username);
  const avatarInitial = $derived((profileName || username).slice(0, 1).toUpperCase());

  // Account fields
  let name = $state(initialName);
  let email = $state(initialEmail);
  let emailPassword = $state("");
  let currentPassword = $state("");
  let newPassword = $state("");

  // Delivery settings
  let deliveryEmail = $state(initialDeliveryEmail || initialEmail);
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
  const feedPath = `/feed/${username}`;
  let feedUrl = $state(feedPath);

  $effect(() => {
    feedUrl = `${window.location.origin}${feedPath}`;
  });

  // UI state
  let savingProfile = $state(false);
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
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (message = ""), 3000);
  }

  function showError(msg: string) {
    error = msg;
    message = "";
  }

  async function saveProfile() {
    if (!$auth.token || !$auth.user) return;
    const normalized = name.trim().replace(/\s+/g, " ");
    if (normalized.length > 100) {
      return showError("Name must be at most 100 characters");
    }

    savingProfile = true;
    error = "";
    try {
      const updated = await authApi.updateUser(
        $auth.user.id,
        { name: normalized },
        $auth.token,
      );
      name = updated.name;
      await invalidateAll();
      showMessage("Profile saved");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      savingProfile = false;
    }
  }

  async function updateEmail() {
    if (!$auth.token || !$auth.user) return;
    if (!email.trim()) return showError("Email is required");

    saving = true;
    error = "";
    try {
      await authApi.updateUser(
        $auth.user.id,
        { email: email.trim(), currentPassword: emailPassword },
        $auth.token,
      );
      emailPassword = "";
      showMessage("Check your new email address to confirm the change.");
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

  const themes = [
    { value: "system", label: "Auto" },
    { value: "dark", label: "Dark" },
    { value: "light", label: "Light" },
  ] as const;
  let selectedTheme: ThemePreference = $derived(data.user?.theme ?? "system");

  async function saveTheme(theme: ThemePreference) {
    if (!$auth.token || !$auth.user) return;
    savingTheme = true;
    try {
      await authApi.updateUser(
        $auth.user.id,
        { theme },
        $auth.token,
      );
      await invalidateAll();
      showMessage("Theme saved");
    } catch (err) {
      selectedTheme = data.user?.theme ?? "system";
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

  async function copyMailAddress() {
    try {
      await navigator.clipboard.writeText(mailAddress);
      showMessage("Copied to clipboard");
    } catch {
      showError("Could not copy email address");
    }
  }

  async function copyFeedUrl() {
    try {
      await navigator.clipboard.writeText(feedUrl);
      showMessage("Link copied to clipboard");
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
      goto("/auth/login", { invalidateAll: true });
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

  <div class="toast" class:visible={Boolean(message || error)} class:failure={Boolean(error)}>
    <span role="status">{message}</span>
    <span role="alert">{error}</span>
    {#if error}
      <button type="button" aria-label="Dismiss notification" onclick={() => (error = "")}>×</button>
    {/if}
  </div>

  <div class="settings-layout">
    <nav aria-label="Account settings">
      <div class="identity">
        <span class="profile-avatar">
          {#if data.gravatarUrl && !avatarFailed}
            <img src={data.gravatarUrl} alt="" onerror={() => (avatarFailed = true)} />
          {:else}
            {avatarInitial}
          {/if}
        </span>
        <div><strong>{profileName}</strong><span>{profileEmail}</span></div>
      </div>
      {#each groups as group}
        <div class="nav-group">
          <h2>{group.label}</h2>
          {#each group.items as item}
            <a href={`#${item.id}`} aria-current={activeSection === item.id ? "location" : undefined}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d={item.icon} />
              </svg>
              {item.label}
            </a>
          {/each}
        </div>
      {/each}
      {#if loadedUser?.isAdmin}
        <a href="/admin">Admin tools</a>
      {/if}
      <a href="/auth/logout" data-sveltekit-preload-data="off">Log out</a>
    </nav>
    <div class="settings-content" bind:this={settingsContent}>
        <section id="account-info" class="card">
          <h2>Profile</h2>
          <form
            class="profile-form"
            onsubmit={(e) => {
              e.preventDefault();
              saveProfile();
            }}
          >
            <label>
              <span>Name</span>
              <input
                type="text"
                bind:value={name}
                maxlength="100"
                autocomplete="name"
                placeholder="Your name"
              />
            </label>
            <button type="submit" class="btn btn-black" disabled={savingProfile}>
              {savingProfile ? "Saving…" : "Save Profile"}
            </button>
          </form>
          <dl class="info-grid">
            <dt>Username</dt>
            <dd>{username || "—"}</dd>
            <dt>Mail Address</dt>
            <dd class="mail-address">
              {#if mailAddress}
                <button
                  type="button"
                  class="copy-address"
                  onclick={copyMailAddress}
                  aria-label={`Copy email address ${mailAddress}`}
                  title="Copy email address"
                >
                  <span>{mailAddress}</span>
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24"
                    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
                    <path d="M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                    <rect x="8" y="2" width="8" height="6" rx="2" />
                  </svg>
                </button>
              {:else}
                —
              {/if}
            </dd>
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
        <section id="appearance" class="card">
          <h2>Appearance</h2>
          <fieldset class="theme-picker" disabled={savingTheme}>
            <legend>Theme</legend>
            <div class="theme-options">
              {#each themes as theme}
                <label class="theme-card" data-preview={theme.value}>
                  <input type="radio" name="theme" value={theme.value} bind:group={selectedTheme}
                    onchange={() => saveTheme(theme.value)} />
                  <span class="preview" aria-hidden="true">
                    {#each (theme.value === "system" ? ["dark", "light"] : [theme.value]) as mode}
                      <svg class:night={mode === "dark"} viewBox="0 0 180 96" preserveAspectRatio="none">
                        <rect width="180" height="17" fill="var(--chrome)" />
                        <path d="M10 8h11m7 0h11m7 0h11M40 29h24" stroke="var(--text)" stroke-width="4" stroke-linecap="round" />
                        <circle cx="168" cy="8" r="3" fill="#40ca78" />
                        <path d="M40 96V38h100v58M40 48h100M40 61h100M40 74h100M40 87h100" fill="none" stroke="var(--line)" />
                        <path d="M46 54h22m-22 13h22m-22 13h22m-22 13h22" stroke="var(--muted)" stroke-width="4" stroke-linecap="round" />
                      </svg>
                    {/each}
                  </span>
                  <span class="theme-label">{theme.label}</span>
                </label>
              {/each}
            </div>
          </fieldset>
        </section>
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
                <option value="UTC">UTC</option>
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
                Copy link
              </button>
            </div>
          {/if}
        </section>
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
            <label>
              <span>Current password</span>
              <input type="password" autocomplete="current-password" bind:value={emailPassword} required />
            </label>
            <button type="submit" class="btn btn-black" disabled={saving}>
              {saving ? "Saving…" : "Update Email"}
            </button>
          </form>
        </section>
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
        <section id="danger-zone" class="card danger-zone">
          <h2>Delete account</h2>
          <p>Permanently delete your account and all associated data.</p>
          <button
            class="btn delete-button"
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

  .theme-picker { min-width: 0; padding: 0; margin: 0; border: 0; }
  .theme-picker legend { padding: 0; margin-bottom: .7rem; font-weight: 550; }
  .theme-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(.4rem, 1vw, .85rem); }
  label.theme-card { position: relative; display: block; overflow: hidden; border: 1px solid #aaaab055; border-radius: 6px; background: #fafafa; color: #171719; cursor: pointer; }
  .theme-card[data-preview="dark"] { background: #0d0d10; color: white; }
  .theme-card[data-preview="system"] { background: linear-gradient(90deg, #0d0d10 50%, #fafafa 50%); color: white; }
  .theme-card:has(:checked) { outline: 2px solid #387aff; }
  .theme-card:has(:focus-visible) { outline: 3px solid #387aff; outline-offset: 3px; }
  .theme-card input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  .preview { position: relative; display: block; aspect-ratio: 180 / 96; border-bottom: 1px solid #aaaab055; }
  .preview svg { --chrome: #f0f0f2; --text: #26262a; --line: #dedee2; --muted: #a0a0aa; position: absolute; inset: 0; width: 100%; height: 100%; background: #fafafa; }
  .preview svg.night { --chrome: #202024; --text: #e7e7ea; --line: #303036; --muted: #51515a; background: #0d0d10; }
  .preview svg + svg { clip-path: inset(0 0 0 50%); }
  .theme-card .theme-label { display: block; padding: .4rem clamp(.3rem, 1vw, .7rem); color: inherit; font-weight: 500; }

  .settings-layout {
    --anchor-offset: 5rem;
    display: grid;
    grid-template-columns: minmax(13rem, 16rem) minmax(0, 1fr);
    gap: 2rem;
    align-items: start;
  }

  nav, .nav-group {
    display: grid;
    gap: 0.2rem;
  }

  .identity, nav a {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.55rem 0.75rem;
  }

  .identity div {
    display: flex;
    flex-direction: column;
    gap: 0.05rem;
    min-width: 0;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .identity div strong { display: block; line-height: 1.15; }
  .identity div span { display: block; color: var(--ink-muted); font-size: var(--fs-sm); line-height: 1.2; }
  .profile-avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.25rem;
    height: 2.25rem;
    overflow: hidden;
    border-radius: var(--br-circle);
    background: var(--surface-subtle);
  }
  .profile-avatar img { width: 100%; height: 100%; object-fit: cover; }
  .nav-group h2 {
    margin: 1rem 0 0.3rem;
    padding-inline: 0.75rem;
    font-size: var(--fs-sm);
    color: var(--ink-subtle);
  }
  nav a {
    position: relative;
    border-radius: var(--br-md);
    color: var(--ink-muted);
    text-decoration: none;
  }
  nav a svg { width: 1.1rem; height: 1.1rem; flex: none; }
  nav a:hover, nav a:focus-visible { background: var(--surface-subtle); }
  nav a[aria-current] {
    color: #fff;
    background: #000;
    border: 0;
    font-weight: 700;
  }

  @media (min-width: 701px) {
    nav {
      position: sticky;
      top: var(--anchor-offset);
      max-height: calc(100dvh - var(--anchor-offset));
      overflow-y: auto;
    }
  }

  @media (max-width: 700px) {
    .settings-layout { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
    nav { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
    .identity { grid-column: 1 / -1; }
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
    position: fixed;
    z-index: 100;
    right: 1rem;
    bottom: max(1rem, env(safe-area-inset-bottom));
    max-width: calc(100% - 2rem);
    display: flex;
    align-items: center;
    font-size: var(--fs-sm);
  }

  .toast.visible {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--accent-fill);
    color: var(--on-accent);
    box-shadow: 0 4px 18px rgb(0 0 0 / 18%);
    padding: 0.75rem 1rem;
  }

  .toast.failure {
    border-color: var(--accent-border);
  }

  .toast button {
    margin-left: 0.75rem;
    background: transparent;
    border: 0;
    color: inherit;
    font-size: 1.25rem;
    cursor: pointer;
  }

  .settings-content { display: grid; gap: 1.5rem; min-width: 0; }
  .settings-content section { scroll-margin-top: var(--anchor-offset); }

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
    accent-color: var(--accent-fill);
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

  .mail-address {
    overflow-wrap: anywhere;
  }

  .copy-address {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
    border: 0;
    background: transparent;
    padding: 0;
    color: inherit;
    font: inherit;
    text-align: left;
    overflow-wrap: anywhere;

    &:hover {
      text-decoration-line: underline;
      text-decoration-style: wavy;
      text-decoration-color: var(--accent-fill);
    }

    svg {
      flex: none;
    }
  }

  .share-url .btn {
    padding: 0.35rem 0.75rem;
    font-size: 0.84rem;
  }

  .profile-form {
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 1.5rem;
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

  .delete-button {
    color: light-dark(#a32121, #ffabab);
    border-color: currentColor;
    background: transparent;
  }

  .delete-button:hover:not(:disabled) {
    background: light-dark(#fff1f1, #412424);
  }

  .danger-zone {
    background: color-mix(in srgb, red 5%, var(--surface));
  }

  .danger-zone p {
    margin: 0 0 1rem;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
  }
</style>
