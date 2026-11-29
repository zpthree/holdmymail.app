import type { LayoutLoad } from "./$types";

async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// No existence check here: child loads await parent(), so a network round trip
// to Gravatar would delay every page. `d=404` + the <img> onerror fallback in
// Header handles users without an avatar.
export const load: LayoutLoad = async ({ parent }) => {
  const { user } = await parent();
  const email = user?.email;
  if (!email) return { gravatarUrl: null };

  const hash = await sha256(email.trim().toLowerCase());
  return { gravatarUrl: `https://www.gravatar.com/avatar/${hash}?d=404&s=80` };
};
