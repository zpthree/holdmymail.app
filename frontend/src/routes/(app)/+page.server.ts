import { fail, redirect } from "@sveltejs/kit";
import { api } from "$lib/api";
import type { Actions } from "./$types";

export const actions: Actions = {
  claim: async ({ request, fetch }) => {
    const fields = await request.formData();
    const source = fields.get("source") === "cta" ? "cta" : "home";
    const username = String(fields.get("username") ?? "")
      .trim()
      .replace(/@.*$/, "")
      .replace(/\s+/g, "");
    if (!username)
      return fail(400, { source, username, error: "Enter a username." });

    const query = new URLSearchParams({ username });
    try {
      const { available } = await api<{ available: boolean }>(
        `/auth/username-availability?${query}`,
        { cache: "no-store", fetch },
      );
      if (!available) {
        return fail(409, {
          source,
          username,
          error: "That address is taken. Try another username.",
        });
      }
    } catch {
      return fail(503, {
        source,
        username,
        error: "Couldn't check availability. Please try again.",
      });
    }
    redirect(303, `/auth/register?${query}`);
  },
};
