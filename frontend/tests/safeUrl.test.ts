import { expect, it } from "bun:test";
import { displayUrl } from "../src/lib/safeUrl";

it("strips Hold My Mail pin markers from display URLs", () => {
  expect(
    displayUrl(
      "https://developers.google.com/my-business/content/prereqs#|hml-pin=%7B%22id%22%3A%22intro%22%2C%22path%22%3A%5B0%2C1%5D%7D",
    ),
  ).toBe("https://developers.google.com/my-business/content/prereqs");

  expect(
    displayUrl(
      "https://developers.google.com/my-business/content/prereqs#overview|hml-pin=%7B%22id%22%3A%22intro%22%7D",
    ),
  ).toBe("https://developers.google.com/my-business/content/prereqs#overview");
});

it("strips browser text-fragment directives from display URLs", () => {
  expect(
    displayUrl("https://example.com/article#:~:text=some%20highlighted%20passage"),
  ).toBe("https://example.com/article");

  expect(
    displayUrl("https://example.com/article#intro:~:text=some%20highlighted%20passage"),
  ).toBe("https://example.com/article#intro");
});

it("preserves normal query parameters and hashes", () => {
  expect(displayUrl("https://example.com/article?page=2#details")).toBe(
    "https://example.com/article?page=2#details",
  );
});
