import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { compress } from "hono/compress";
import {
  sanitizeEmailHtml,
  stripConditionalComments,
} from "./sanitizeEmailHtml";

describe("stripConditionalComments", () => {
  it("strips Outlook MSO downlevel-hidden blocks", () => {
    const input =
      '<!--[if mso]><table width="600"><tr><td>MSO only</td></tr></table><![endif]--><div>Visible</div>';
    expect(stripConditionalComments(input)).toBe("<div>Visible</div>");
  });

  it("preserves content inside downlevel-revealed conditionals", () => {
    const input =
      "<!--[if !mso]><!--><p>Modern content</p><!--<![endif]-->";
    expect(stripConditionalComments(input)).toBe("<p>Modern content</p>");
  });

  it("handles nested MSO hidden comments inside downlevel-revealed blocks", () => {
    const input =
      "<!--[if !mso]><!--><div>Keep<!--[if mso]>Drop<![endif]-->Me</div><!--<![endif]-->";
    expect(stripConditionalComments(input)).toBe("<div>KeepMe</div>");
  });
});

describe("sanitizeEmailHtml", () => {
  it("removes dangerous tags, meta refresh, inline event handlers, and javascript URLs", () => {
    const input = `
      <html>
        <head>
          <meta http-equiv="refresh" content="0;url=https://evil.example" />
          <base href="https://evil.example/" />
          <script>alert(1)</script>
        </head>
        <body onload="evil()">
          <iframe src="https://evil.example"></iframe>
          <object data="x"></object>
          <embed src="y" />
          <a href="javascript:alert(1)" onclick="steal()">Bad Link</a>
          <p onmouseover="x()">Safe Text</p>
        </body>
      </html>
    `;
    const output = sanitizeEmailHtml(input);
    expect(output).not.toContain("<script");
    expect(output).not.toContain("<iframe");
    expect(output).not.toContain("<object");
    expect(output).not.toContain("<embed");
    expect(output).not.toContain("<base");
    expect(output).not.toContain('http-equiv="refresh"');
    expect(output).not.toContain("onload=");
    expect(output).not.toContain("onclick=");
    expect(output).not.toContain("onmouseover=");
    expect(output).not.toContain("javascript:");
    expect(output).toContain("Safe Text");
  });

  it("unwraps redirects, strips tracking params, and preserves anchor/mailto/tel links", () => {
    const input = `
      <div>
        <a href="https://clicks.example.com/r?u=https%3A%2F%2Ftarget.example%2Fpost%3Futm_source%3Dnews%26id%3D42">Article</a>
        <a href="#section-2">Jump</a>
        <a href="mailto:hello@example.com">Email</a>
        <a href="tel:+15551234567">Call</a>
      </div>
    `;
    const output = sanitizeEmailHtml(input);
    expect(output).toContain('href="https://target.example/post?id=42"');
    expect(output).toContain('rel="noopener noreferrer nofollow"');
    expect(output).not.toContain("utm_source");
    expect(output).toContain('href="#section-2"');
    expect(output).toContain('href="mailto:hello@example.com"');
    expect(output).toContain('href="tel:+15551234567"');
  });

  it("removes tracking pixels and optimizes kept images with async decoding and lazy loading after first two", () => {
    const input = `
      <div>
        <img src="https://tracking.example.com/open.gif" width="1" height="1" />
        <img src="https://cdn.example.com/hidden.png" style="display: none" />
        <img src="https://cdn.example.com/hero1.jpg?utm_medium=email" width="600" />
        <img src="https://cdn.example.com/hero2.jpg" width="600" />
        <img src="https://cdn.example.com/below1.jpg" width="600" />
        <img src="https://cdn.example.com/below2.jpg" width="600" />
      </div>
    `;
    const output = sanitizeEmailHtml(input);
    expect(output).not.toContain("open.gif");
    expect(output).not.toContain("hidden.png");
    expect(output).not.toContain("utm_medium");

    const imgTags = output.match(/<img\b[^>]*>/gi) ?? [];
    expect(imgTags.length).toBe(4);
    expect(imgTags[0]).toContain('decoding="async"');
    expect(imgTags[0]).toContain('referrerpolicy="no-referrer"');
    expect(imgTags[0]).not.toContain('loading="lazy"');
    expect(imgTags[1]).not.toContain('loading="lazy"');
    expect(imgTags[2]).toContain('loading="lazy"');
    expect(imgTags[3]).toContain('loading="lazy"');
  });

  it("sanitizes tracking URLs inside inline styles and style tags", () => {
    const input = `
      <style>
        .bg { background-image: url("https://tracking.example.com/pixel.png"); }
        .ok { background-image: url("https://cdn.example.com/bg.png?utm_campaign=x&v=1"); }
      </style>
      <div style="background: url('https://cdn.example.com/a.png?fbclid=123')">Hi</div>
    `;
    const output = sanitizeEmailHtml(input);
    expect(output).not.toContain("tracking.example.com");
    expect(output).not.toContain("utm_campaign");
    expect(output).not.toContain("fbclid");
    expect(output).toContain("https://cdn.example.com/bg.png?v=1");
    expect(output).toContain("https://cdn.example.com/a.png");
  });

  it("preserves legitimate editorial images on open.* subdomains", () => {
    const input = `<img src="https://open.substack.com/img/cover.jpg" width="600" />`;
    const output = sanitizeEmailHtml(input);
    expect(output).toContain("https://open.substack.com/img/cover.jpg");
  });
});

describe("hono compress middleware compatibility", () => {
  it("compresses large JSON responses and leaves 204 responses intact", async () => {
    const app = new Hono();
    app.use("*", compress());
    app.get("/ping", (c) => c.body(null, 204));
    app.get("/big", (c) =>
      c.json({ htmlBody: "<p>newsletter content</p>".repeat(500) }),
    );

    const pingRes = await app.request("/ping", {
      headers: { "Accept-Encoding": "gzip" },
    });
    expect(pingRes.status).toBe(204);

    const bigRes = await app.request("/big", {
      headers: { "Accept-Encoding": "gzip" },
    });
    expect(bigRes.status).toBe(200);
    expect(bigRes.headers.get("content-encoding")).toBe("gzip");
  });
});

it("preserves fragment siblings and embedded raster images", () => {
  const fragment = '<div title="<html>">First</div><p>Second</p><img src="data:image/png;base64,aGVsbG8=">';
  const result = sanitizeEmailHtml(fragment);
  expect(result).toContain("First");
  expect(result).toContain("Second");
  expect(result).toContain("data:image/png;base64,aGVsbG8=");
});

it("cleans protocol-relative tracking resources and compact CSS imports", () => {
  const result = sanitizeEmailHtml('<style>@import"theme.css";</style><img src="//cdn.example.org/photo.png?utm_source=mail" srcset="//tracking.example.org/open 1x">');
  expect(result).toContain('src="https://cdn.example.org/photo.png"');
  expect(result).not.toContain("theme.css");
  expect(result).not.toContain("tracking.example.org");
});
