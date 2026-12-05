import { safeHttpUrl } from "./safeUrl";

export function youtubeEmbedUrl(raw: string): string | null {
  const href = safeHttpUrl(raw);
  if (!href) return null;

  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, "");
  const path = url.pathname.replace(/\/$/, "");
  let id: string | null | undefined;
  if (host === "youtu.be") {
    id = path.slice(1);
  } else if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
    id = path === "/watch"
      ? url.searchParams.get("v")
      : /^\/(?:shorts|live|embed)\/([^/]+)$/.exec(path)?.[1];
  } else if (host === "youtube-nocookie.com") {
    id = /^\/embed\/([^/]+)$/.exec(path)?.[1];
  }

  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
  const time = url.searchParams.get("t") || url.searchParams.get("start") || "";
  const duration = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time);
  if (duration) {
    const seconds = Number(duration[1] || 0) * 3600 + Number(duration[2] || 0) * 60 + Number(duration[3] || 0);
    if (Number.isSafeInteger(seconds) && seconds > 0) embed.searchParams.set("start", String(seconds));
  }
  return embed.href;
}
