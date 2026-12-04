import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import * as net from "./fetchPublicUrl";
import {
  candidateFaviconHosts,
  downloadFavicon,
  extractIconLinksFromHtml,
  faviconType,
} from "./sourceFavicon";

const PNG_BYTES = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489",
  "hex",
);

afterEach(() => mock.restore());

describe("candidateFaviconHosts", () => {
  test("walks up mail subdomains to the apex and www", () => {
    expect(candidateFaviconHosts("mail.news.example.com")).toEqual([
      "mail.news.example.com",
      "news.example.com",
      "example.com",
      "www.example.com",
    ]);
  });

  test("preserves multi-part ccTLD registrable domains", () => {
    expect(candidateFaviconHosts("mail.example.co.uk")).toEqual([
      "mail.example.co.uk",
      "example.co.uk",
      "www.example.co.uk",
    ]);
  });

  test("does not duplicate www when already on www", () => {
    expect(candidateFaviconHosts("www.example.com")).toEqual([
      "www.example.com",
      "example.com",
    ]);
  });
});

describe("extractIconLinksFromHtml", () => {
  test("extracts and prioritizes icon links over apple-touch-icon and mask-icon", () => {
    const html = `<!doctype html><html><head>
      <link rel="mask-icon" href="/safari.svg">
      <link rel="apple-touch-icon" href="/apple.png">
      <link rel="shortcut icon" href="https://cdn.example.com/fav.png">
      <link rel="stylesheet" href="/app.css">
    </head></html>`;
    expect(extractIconLinksFromHtml(html, new URL("https://example.com/"))).toEqual([
      "https://cdn.example.com/fav.png",
      "https://example.com/apple.png",
      "https://example.com/safari.svg",
    ]);
  });
});

describe("faviconType", () => {
  test("detects SVG with BOM, XML declaration, and leading comments", () => {
    const svg = Buffer.from(
      '\uFEFF<?xml version="1.0"?><!-- generated --><svg xmlns="http://www.w3.org/2000/svg"></svg>',
    );
    expect(faviconType(svg)).toBe("image/svg+xml");
  });

  test("detects PNG and rejects HTML error pages", () => {
    expect(faviconType(PNG_BYTES)).toBe("image/png");
    expect(faviconType(Buffer.from("<!doctype html><html>404</html>"))).toBeNull();
  });
});

describe("downloadFavicon fallbacks", () => {
  test("falls back from a mail subdomain to parent domain HTML <link rel=icon>", async () => {
    const visited: string[] = [];
    spyOn(net, "fetchPublicUrl").mockImplementation(async (url) => {
      visited.push(url.href);
      if (url.href === "https://example.com/") {
        return {
          url,
          res: new Response(
            `<html><head><link rel="icon" href="/assets/icon.png"></head></html>`,
            { status: 200, headers: { "content-type": "text/html" } },
          ),
        };
      }
      if (url.href === "https://example.com/assets/icon.png") {
        return {
          url,
          res: new Response(PNG_BYTES, {
            status: 200,
            headers: { "content-type": "image/png" },
          }),
        };
      }
      return { url, res: new Response("Not Found", { status: 404 }) };
    });

    const result = await downloadFavicon("https://mail.example.com/favicon.ico");
    expect(result).toEqual({
      image: `data:image/png;base64,${PNG_BYTES.toString("base64")}`,
      url: "https://example.com/assets/icon.png",
    });
    expect(visited).toEqual([
      "https://mail.example.com/favicon.ico",
      "https://mail.example.com/",
      "https://example.com/favicon.ico",
      "https://example.com/",
      "https://example.com/assets/icon.png",
    ]);
  });

  test("does not crawl parent domains for an explicit non-favicon.ico override URL", async () => {
    const visited: string[] = [];
    spyOn(net, "fetchPublicUrl").mockImplementation(async (url) => {
      visited.push(url.href);
      return { url, res: new Response("Not Found", { status: 404 }) };
    });

    const dataUrl = await downloadFavicon("https://cdn.example.com/custom-logo.png");
    expect(dataUrl).toBeNull();
    expect(visited).toEqual(["https://cdn.example.com/custom-logo.png"]);
  });
});
