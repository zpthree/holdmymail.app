<script lang="ts">
  import { page } from "$app/state";
  import { auth } from "$lib/stores/auth";
  import { apiKeyApi, type ApiKey } from "$lib/api";

  let keys = $state<ApiKey[]>([]);
  let loading = $state(true);
  let error = $state("");
  let name = $state("");
  let creating = $state(false);
  let revokingId = $state<string | null>(null);
  let newlyCreatedKeyId = $state<string | null>(null);
  let newlyCreatedToken = $state<string | null>(null);
  let copied = $state(false);
  let copiedSnippet = $state(false);
  let activeAgent = $state<"claude-code" | "claude-desktop" | "codex" | "t3-code">("claude-code");

  const activeToken = $derived($auth.token ?? (page.data.token as string | undefined) ?? null);
  const hasAccess = $derived(
    Boolean(
      $auth.user?.subscription?.hasAccess ??
        page.data.user?.subscription?.hasAccess,
    ),
  );
  const mcpEndpoint = $derived(`${page.url.origin}/mcp`);
  const tokenPlaceholder = $derived(newlyCreatedToken ?? "hmm_your_token_here");

  const agentTabs = [
    { id: "claude-code", label: "Claude Code" },
    { id: "claude-desktop", label: "Claude Desktop" },
    { id: "codex", label: "Codex" },
    { id: "t3-code", label: "T3 Code" },
  ] as const;

  const activeSetup = $derived.by(() => {
    if (activeAgent === "claude-code") {
      return {
        hint: "Run this command in your terminal to add Hold My Mail to Claude Code:",
        code: `claude mcp add --transport http hold-my-mail ${mcpEndpoint} \\\n  --header "Authorization: Bearer ${tokenPlaceholder}"`,
      };
    }
    if (activeAgent === "claude-desktop") {
      return {
        hint: "Add this to claude_desktop_config.json (Settings → Developer → Edit Config), then restart Claude Desktop:",
        code: JSON.stringify(
          {
            mcpServers: {
              "hold-my-mail": {
                type: "http",
                url: mcpEndpoint,
                headers: {
                  Authorization: `Bearer ${tokenPlaceholder}`,
                },
              },
            },
          },
          null,
          2,
        ),
      };
    }
    if (activeAgent === "codex") {
      return {
        hint: "Paste this into ~/.codex/config.toml:",
        code: `[mcp_servers.hold-my-mail]\nurl = "${mcpEndpoint}"\nhttp_headers = { Authorization = "Bearer ${tokenPlaceholder}" }`,
      };
    }
    return {
      hint: "Add a Streamable HTTP MCP server in T3 Code settings with this configuration:",
      code: JSON.stringify(
        {
          "hold-my-mail": {
            type: "http",
            url: mcpEndpoint,
            headers: {
              Authorization: `Bearer ${tokenPlaceholder}`,
            },
          },
        },
        null,
        2,
      ),
    };
  });

  let loadVersion = 0;

  async function loadKeys(token: string) {
    const version = ++loadVersion;
    loading = true;
    error = "";
    try {
      const result = await apiKeyApi.list(token);
      if (version === loadVersion) {
        keys = result;
      }
    } catch (e) {
      if (version === loadVersion) {
        error = e instanceof Error ? e.message : "Failed to load API keys";
      }
    } finally {
      if (version === loadVersion) {
        loading = false;
      }
    }
  }

  $effect(() => {
    const token = activeToken;
    if (!token) {
      loading = false;
      return;
    }
    void loadKeys(token);
  });

  async function handleCreate(event: SubmitEvent) {
    event.preventDefault();
    const token = activeToken;
    if (!token || !name.trim() || !hasAccess) return;
    creating = true;
    error = "";
    try {
      const res = await apiKeyApi.create(name.trim(), token);
      keys = [res.key, ...keys];
      newlyCreatedKeyId = res.key._id;
      newlyCreatedToken = res.token;
      name = "";
    } catch (e) {
      error = e instanceof Error ? e.message : "Failed to create API key";
    } finally {
      creating = false;
    }
  }

  async function handleRevoke(id: string) {
    const token = activeToken;
    if (!token || revokingId) return;
    if (!confirm("Revoke this API key? Connected MCP clients using it will stop working.")) return;
    revokingId = id;
    error = "";
    try {
      await apiKeyApi.revoke(id, token);
      keys = keys.filter((k) => k._id !== id);
      if (newlyCreatedKeyId === id) {
        newlyCreatedKeyId = null;
        newlyCreatedToken = null;
      }
    } catch (e) {
      error = e instanceof Error ? e.message : "Failed to revoke API key";
    } finally {
      revokingId = null;
    }
  }

  async function copyToken() {
    if (!newlyCreatedToken) return;
    try {
      await navigator.clipboard.writeText(newlyCreatedToken);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      error = "Could not copy to clipboard — please copy the key manually.";
    }
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(activeSetup.code);
      copiedSnippet = true;
      setTimeout(() => (copiedSnippet = false), 2000);
    } catch {
      error = "Could not copy snippet — please select and copy it manually.";
    }
  }
</script>

<div class="mcp-keys">
  <h2>MCP &amp; API Keys</h2>
  <p class="hint">
    Connect AI assistants (Codex, Claude, T3 Code) to save links and Markdown notes directly to your account.
  </p>

  {#if error}
    <p class="error">{error}</p>
  {/if}

  {#if hasAccess}
    <form class="create-form" onsubmit={handleCreate}>
      <input
        type="text"
        bind:value={name}
        placeholder="Key name (e.g. T3 Code, Claude Desktop)"
        maxlength="80"
        required
      />
      <button type="submit" class="btn btn-black" disabled={creating}>
        {creating ? "Creating..." : "Create Key"}
      </button>
    </form>
  {:else}
    <p class="hint subscription-note">
      An active subscription is required to create API keys or use MCP. <a href="/billing">View plans</a>.
    </p>
  {/if}

  {#if newlyCreatedToken}
    <div class="token-box">
      <p><strong>Copy your new API key now</strong> — it will not be shown again:</p>
      <div class="token-row">
        <code>{newlyCreatedToken}</code>
        <button type="button" class="btn btn-white" onclick={copyToken}>{copied ? "Copied" : "Copy"}</button>
      </div>
    </div>
  {/if}

  <div class="setup-box">
    <div class="setup-header">
      <div class="agent-tabs" role="tablist" aria-label="Agent setup instructions">
        {#each agentTabs as tab (tab.id)}
          <button
            type="button"
            role="tab"
            class="agent-tab"
            class:active={activeAgent === tab.id}
            aria-selected={activeAgent === tab.id}
            onclick={() => {
              activeAgent = tab.id;
              copiedSnippet = false;
            }}
          >
            {tab.label}
          </button>
        {/each}
      </div>
      <button type="button" class="btn btn-white copy-snippet-btn" onclick={copySnippet}>
        {copiedSnippet ? "Copied" : "Copy"}
      </button>
    </div>
    <p class="hint">{activeSetup.hint}</p>
    <pre class="snippet">{activeSetup.code}</pre>
  </div>

  {#if loading}
    <p class="hint">Loading API keys...</p>
  {:else if keys.length === 0}
    <p class="hint">No active API keys.</p>
  {:else}
    <ul class="key-list">
      {#each keys as key (key._id)}
        <li>
          <div>
            <strong>{key.name}</strong>
            <code>{key.keyPrefix}…</code>
            <span class="meta">
              Created {new Date(key._creationTime).toLocaleDateString()}
              {#if key.lastUsedAt}
                · Last used {new Date(key.lastUsedAt).toLocaleDateString()}
              {/if}
            </span>
          </div>
          <button
            type="button"
            class="btn revoke-btn"
            disabled={revokingId === key._id}
            onclick={() => handleRevoke(key._id)}
          >
            {revokingId === key._id ? "Revoking…" : "Revoke"}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .mcp-keys {
    display: block;
    min-width: 0;
    max-width: 100%;
  }
  .hint, .meta {
    color: var(--ink-subtle, #666);
    font-size: 0.85rem;
  }
  .subscription-note {
    margin: 0.75rem 0 1rem;
  }
  .error {
    color: #dc2626;
    font-size: 0.85rem;
  }
  .create-form {
    display: flex;
    gap: 0.5rem;
    margin: 0.75rem 0 1rem;
  }
  .create-form input {
    flex: 1;
    min-width: 0;
    padding: 0.45rem 0.65rem;
    border: 1px solid var(--border-strong, #ccc);
    border-radius: 6px;
  }
  .token-box {
    padding: 0.9rem;
    border: 1px solid var(--border-hairline, #ccc);
    border-radius: 8px;
    background: var(--surface-subtle, transparent);
    margin-bottom: 1rem;
  }
  .token-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.5rem 0;
    min-width: 0;
  }
  .token-row code {
    min-width: 0;
    overflow-wrap: anywhere;
    word-break: break-all;
  }
  .setup-box {
    margin: 1rem 0 1.25rem;
    padding: 0.9rem;
    border: 1px solid var(--border-hairline, #ccc);
    border-radius: 8px;
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
    overflow: hidden;
  }
  .setup-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-bottom: 0.6rem;
  }
  .agent-tabs {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .agent-tab {
    padding: 0.35rem 0.7rem;
    border: 1px solid var(--border-hairline, #ccc);
    background: transparent;
    color: inherit;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.82rem;
    opacity: 0.75;
  }
  .agent-tab.active {
    opacity: 1;
    border-color: currentColor;
    font-weight: 600;
  }
  .copy-snippet-btn {
    padding: 0.3rem 0.65rem;
    font-size: 0.8rem;
  }
  .snippet {
    font-size: 0.78rem;
    max-width: 100%;
    box-sizing: border-box;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
    overflow-x: auto;
    padding: 0.6rem;
    background: #141414;
    color: #f5f5f5;
    border-radius: 6px;
    margin: 0.5rem 0 0;
  }
  .key-list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.5rem;
  }
  .key-list li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--border-hairline, #e5e5e5);
    border-radius: 6px;
  }
  .revoke-btn {
    border: 1px solid #dc2626;
    background: transparent;
    color: #dc2626;
    padding: 0.3rem 0.65rem;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.8rem;
    flex-shrink: 0;
  }
  .revoke-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
