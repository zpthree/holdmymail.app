import { describe, expect, test } from "bun:test";
import { extractEmailExcerpt, extractEmailPreviewImage } from "./digestItems";

describe("extractEmailPreviewImage", () => {
  test("skips tracking pixels, logos, signatures, and tiny icons to pick the hero image", () => {
    const html = `
      <img src="https://buttondown-0009.com/o/ZDg4ODYyN2ItOWMzMC00YTc0LThkMzgtMjQyN2M4MmVhMTY0/" />
      <img src="https://cdn.example.com/newsletter/logo.png" width="100" alt="Brand Logo" />
      <img src="https://www.example.com/email/signature.png" />
      <img src="https://cdn.example.com/arrow.png" width="14" height="14" />
      <img src="https://cdn.example.com/featured/hero-photo.jpg?utm_source=email&w=1200" width="600" alt="Hero" />
    `;
    expect(extractEmailPreviewImage(html)).toBe(
      "https://cdn.example.com/featured/hero-photo.jpg?w=1200",
    );
  });

  test("returns undefined when only non-editorial images exist", () => {
    const html = `
      <img src="https://open.convertkit-mail4.com/abc123" />
      <img src="https://cdn.example.com/hidden.jpg" style="display: none" />
      <img src="https://cdn.example.com/tiny.jpg" style="width: 80px" />
    `;
    expect(extractEmailPreviewImage(html)).toBeUndefined();
  });
});

describe("extractEmailExcerpt", () => {
  test("strips preheader junk, URLs, and leading greeting", () => {
    const text =
      "View this email in your browser ( https://example.com/view ) \u034f\u200b Hey Zach, We review code for one reason: to make sure the implementation matches the intent.";
    expect(extractEmailExcerpt(text)).toBe(
      "We review code for one reason: to make sure the implementation matches the intent.",
    );
  });

  test("truncates long excerpts on word boundaries with ellipsis", () => {
    const text =
      "This is a long editorial newsletter paragraph that discusses software architecture, web standards, typography, and thoughtful craft in modern engineering teams around the world today.";
    const excerpt = extractEmailExcerpt(text);
    expect(excerpt).toBeDefined();
    expect(excerpt!.length).toBeLessThanOrEqual(171);
    expect(excerpt!.endsWith("…")).toBe(true);
  });
});
