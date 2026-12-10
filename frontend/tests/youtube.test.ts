import { expect, it } from "bun:test";
import { linkCardImageUrl, youtubeEmbedUrl } from "../src/lib/youtube";

const id = "AbC_123-xYz";
const embed = `https://www.youtube-nocookie.com/embed/${id}`;
const thumbnail = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const ogImage = "https://example.org/preview.jpg";
const screenshot = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

it("saved video links resolve to a player and keep their start time", () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://m.youtube.com/shorts/${id}`,
    `https://youtube.com/live/${id}`,
    embed,
  ]) {
    expect(youtubeEmbedUrl(url)).toBe(embed);
    expect(linkCardImageUrl({ url })).toBe(thumbnail);
  }
  expect(youtubeEmbedUrl(`https://youtu.be/${id}?t=2m3s&si=tracking`)).toBe(`${embed}?start=123`);
});

it("prefers the video's thumbnail even when a timestamp and preview image are present", () => {
  expect(linkCardImageUrl({ url: `https://youtu.be/${id}?t=2m3s`, ogImage })).toBe(thumbnail);
});

it("only recognized video URLs produce a player", () => {
  for (const url of [
    "invalid", "https://youtube.com/@channel", "https://youtube.com/watch?v=bad",
    `https://youtube.com.example.org/watch?v=${id}`, `ftp://youtu.be/${id}`,
  ]) {
    expect(youtubeEmbedUrl(url)).toBe(null);
    expect(linkCardImageUrl({ url, ogImage })).toBe(ogImage);
    expect(linkCardImageUrl({ url, ogImage: "javascript:void(0)" })).toBe(null);
  }
});

it("prefers the screenshot over OG image, featured image, or YouTube thumbnail", () => {
  const url = "https://example.org/article";
  expect(linkCardImageUrl({ url, ogImage, screenshot })).toBe(screenshot);
  expect(linkCardImageUrl({ url, screenshot })).toBe(screenshot);
  expect(linkCardImageUrl({ url: `https://youtu.be/${id}?t=2m3s`, ogImage, screenshot })).toBe(screenshot);
  expect(linkCardImageUrl({ url, ogImage: "javascript:void(0)", screenshot })).toBe(screenshot);
  expect(linkCardImageUrl({ url, ogImage, screenshot: "data:image/png;base64,abc" })).toBe(ogImage);
  expect(linkCardImageUrl({ url, screenshot: "data:image/png;base64,abc" })).toBe(null);
});
