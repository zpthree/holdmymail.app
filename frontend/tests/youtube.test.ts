import { expect, it } from "bun:test";
import { youtubeEmbedUrl } from "../src/lib/youtube";

const id = "AbC_123-xYz";
const embed = `https://www.youtube-nocookie.com/embed/${id}`;

it("saved video links resolve to a player and keep their start time", () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://m.youtube.com/shorts/${id}`,
    `https://youtube.com/live/${id}`,
    embed,
  ]) expect(youtubeEmbedUrl(url)).toBe(embed);
  expect(youtubeEmbedUrl(`https://youtu.be/${id}?t=2m3s&si=tracking`)).toBe(`${embed}?start=123`);
});

it("only recognized video URLs produce a player", () => {
  for (const url of [
    "invalid", "https://youtube.com/@channel", "https://youtube.com/watch?v=bad",
    `https://youtube.com.example.org/watch?v=${id}`, `ftp://youtu.be/${id}`,
  ]) expect(youtubeEmbedUrl(url)).toBe(null);
});
