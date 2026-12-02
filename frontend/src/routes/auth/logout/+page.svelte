<script lang="ts">
  import { authApi } from "$lib/api";
  import { clearAuth } from "$lib/stores/auth";
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";

  let { data } = $props();

  onMount(async () => {
    if (data.token) {
      try {
        await authApi.logout(data.token);
      } catch {
        // Ignore logout errors
      }
    }
    clearAuth();
    goto("/auth/login", { invalidateAll: true });
  });
</script>

<p class="status">Logging out…</p>

<style>
  .status {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.94rem;
    text-align: center;
  }
</style>
