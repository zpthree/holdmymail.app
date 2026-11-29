import { describe, expect, it } from "bun:test";
import { prepareEmailHtml, stripConditionalComments } from "../src/lib/emailHtml";

describe("prepareEmailHtml", () => {
  it("wraps bare HTML fragments with head boilerplate, CSP, base target, and non-blocking defaults", () => {
    const out = prepareEmailHtml('<div dir="ltr"><p>Hello world</p></div>');
    expect(out.startsWith("<!doctype html><html><head>")).toBe(true);
    expect(out).toContain('<meta name="hmm-rendered" content="1">');
    expect(out).toContain("script-src 'none'");
    expect(out).toContain('<base target="_blank">');
    expect(out).toContain("overflow:hidden!important");
    expect(out).toContain("<body><div dir=\"ltr\"><p>Hello world</p></div></body>");
  });

  it("defers external stylesheet links without losing their original media attribute", () => {
    const input = `<!doctype html><html><head>
      <link href="https://fonts.googleapis.com/css2?family=Rubik" rel="stylesheet" />
      <link href="https://cdn.example.com/screen.css" rel="stylesheet" media="screen" />
      <link rel="icon" href="/favicon.png" />
    </head><body><p>Body</p></body></html>`;

    const out = prepareEmailHtml(input);
    expect(out).toContain(
      'href="https://fonts.googleapis.com/css2?family=Rubik" rel="stylesheet" media="print" data-hmm-deferred-css="1" data-hmm-media="all" />',
    );
    expect(out).toContain(
      'href="https://cdn.example.com/screen.css" rel="stylesheet" media="print" data-hmm-deferred-css="1" data-hmm-media="screen" />',
    );
    // Non-stylesheet link is untouched
    expect(out).toContain('<link rel="icon" href="/favicon.png" />');
  });

  it("resolves sender styles to the reader preference and preserves other media conditions", () => {
    const html = '<style>@media (prefers-color-scheme: dark) and (min-width: 400px){body{background:#222}}</style>' +
      '<link rel="stylesheet" media="(prefers-color-scheme: light)" href="light.css">' +
      '<p>(prefers-color-scheme: dark)</p>';
    const light = prepareEmailHtml(html, "light");
    const dark = prepareEmailHtml(html, "dark");
    expect(light).toContain("@media (width < 0px) and (min-width: 400px)");
    expect(light).toContain('data-hmm-media="(min-width: 0px)"');
    expect(dark).toContain("@media (min-width: 0px) and (min-width: 400px)");
    expect(dark).toContain('data-hmm-media="(width < 0px)"');
    expect(dark).toContain("<p>(prefers-color-scheme: dark)</p>");
  });

  it("keeps first 2 images eager and lazy-loads subsequent images with async decoding", () => {
    const input = `<div>
      <img src="https://example.com/1.png">
      <img src="https://example.com/2.png" />
      <img src="https://example.com/3.png">
      <img src="https://example.com/4.png" loading="eager" decoding="sync">
    </div>`;

    const out = prepareEmailHtml(input);
    const imgs = out.match(/<img\b[^>]*>/gi) ?? [];
    expect(imgs.length).toBe(4);
    expect(imgs[0]).toContain('decoding="async"');
    expect(imgs[0]).toContain('referrerpolicy="no-referrer"');
    expect(imgs[0]).not.toContain('loading="lazy"');
    expect(imgs[1]).not.toContain('loading="lazy"');
    expect(imgs[2]).toContain('loading="lazy"');
    expect(imgs[2]).toContain('decoding="async"');
    // Preserves explicit attributes already set
    expect(imgs[3]).toContain('loading="eager"');
    expect(imgs[3]).toContain('decoding="sync"');
  });

  it("strips Outlook MSO comments while preserving downlevel-revealed content", () => {
    const input =
      '<!--[if mso]><table>MSO</table><![endif]--><!--[if !mso]><!--><p>Keep</p><!--<![endif]-->';
    expect(stripConditionalComments(input)).toBe("<p>Keep</p>");
  });

  it("strips residual scripts and meta refresh tags", () => {
    const input =
      '<html><head><meta http-equiv="refresh" content="0;url=x"><script>alert(1)</script></head><body><p>Ok</p></body></html>';
    const out = prepareEmailHtml(input);
    expect(out).not.toContain("<script");
    expect(out).not.toContain('http-equiv="refresh"');
    expect(out).toContain("<p>Ok</p>");
  });

  it("processes a large 250KB newsletter in just a few milliseconds", () => {
    const block =
      '<!--[if mso]><table><tr><td>MSO</td></tr></table><![endif]--><tr><td><img src="https://cdn.example.com/img.jpg" width="600"><p>Newsletter paragraph content here.</p></td></tr>';
    const bigHtml = `<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head><body><table>${block.repeat(1200)}</table></body></html>`;

    const start = performance.now();
    const out = prepareEmailHtml(bigHtml);
    const elapsedMs = performance.now() - start;

    expect(out).not.toContain("<!--[if mso]>");
    expect(out).toContain('loading="lazy"');
    expect(elapsedMs).toBeLessThan(50);
  });
});
