import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import path from "node:path";
import { normalizeUrl as backendNormalizeUrl } from "./db/links";
import { sourceFavicon as backendSourceFavicon } from "./sourceFavicon";

const require = createRequire(import.meta.url);
const extensionShared = require(
  path.resolve(import.meta.dir, "../../chrome-extension/shared.js"),
) as {
  normalizeUrl: (raw: string) => string;
};

const { sourceFavicon: frontendSourceFavicon } = (await import(
  path.resolve(import.meta.dir, "../../frontend/src/lib/sourceFavicon.ts")
)) as {
  sourceFavicon: (email: string, override?: string) => string | null;
};

describe("cross-package parity", () => {
  test("backend and Chrome extension normalizeUrl produce identical results", () => {
    const cases = [
      "",
      "   ",
      "not a url",
      "https://Example.COM/path/",
      "https://example.com:443/path///",
      "http://example.com:80/",
      "https://example.com/article#section-2",
      "https://example.com/article#|hml-pin=%7B%22x%22%3A1%7D",
      "https://example.com/app/#/route/1|hml-pin=%7B%22x%22%3A1%7D",
      "https://example.com/app/#!/posts?id=2|hml-pin=abc",
      "https://example.com/app/#/route/1",
      "https://example.com/post?a=1&b=2#comments",
    ];

    for (const input of cases) {
      expect(extensionShared.normalizeUrl(input)).toBe(
        backendNormalizeUrl(input),
      );
    }
  });

  test("backend and frontend sourceFavicon produce identical results", () => {
    const cases: Array<[string, string | undefined]> = [
      ["news@example.com", undefined],
      ["  hello@sub.example.co.uk  ", undefined],
      ["invalid-email", undefined],
      ["news@example.com", "https://cdn.example.com/icon.png"],
      ["news@example.com", "https://cdn.example.com"],
      ["news@example.com", "https://cdn.example.com/"],
      ["news@example.com", "javascript:alert(1)"],
      ["news@example.com", "https://user:pass@example.com/icon.png"],
      ["news@example.com", "not-a-url"],
    ];

    for (const [email, override] of cases) {
      expect(frontendSourceFavicon(email, override)).toBe(
        backendSourceFavicon(email, override),
      );
    }
  });
});
