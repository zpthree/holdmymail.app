import { spawn } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "/home/zach/code/promo-video/node_modules/playwright-core/index.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const outDir = path.join(here, "raw-captures");
mkdirSync(outDir, { recursive: true });

const shellDir = path.join(repoRoot, "promo-video/node_modules/.remotion/chrome-headless-shell");
const ver = readdirSync(shellDir)[0];
const sub = readdirSync(path.join(shellDir, ver, "linux64"))[0];
const executablePath = path.join(shellDir, ver, "linux64", sub, "chrome-headless-shell");
const libDir = path.join(repoRoot, "promo-video/capture/.chrome-libs");

const API = "http://localhost:4010";
const APP = "http://localhost:5199";
const USER_ID = "64f0c0ffee0000000000a11c";

async function waitFor(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const mockProc = spawn("node", [path.join(repoRoot, "promo-video/capture/mock-api.mjs")], {
  env: { ...process.env, MOCK_PORT: "4010" },
  stdio: "ignore",
});

const viteProc = spawn(
  "/home/zach/.bun/bin/bun",
  ["x", "vite", "dev", "--port", "5199", "--host", "127.0.0.1", "--strictPort"],
  {
    cwd: path.join(repoRoot, "frontend"),
    env: {
      ...process.env,
      VITE_API_URL: API,
      INTERNAL_API_URL: API,
    },
    stdio: ["ignore", "pipe", "pipe"],
  }
);
viteProc.stdout.on("data", (d) => process.stdout.write(d));
viteProc.stderr.on("data", (d) => process.stderr.write(d));

function cleanup() {
  try { mockProc.kill(); } catch {}
  try { viteProc.kill(); } catch {}
}

process.on("exit", cleanup);

try {
  await waitFor(`${API}/digest`);
  await waitFor(APP);

  const browser = await chromium.launch({
    executablePath,
    env: { ...process.env, LD_LIBRARY_PATH: `${libDir}:${process.env.LD_LIBRARY_PATH || ""}` },
    args: ["--font-render-hinting=none"],
  });

  const context = await browser.newContext({
    viewport: { width: 1200, height: 860 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    timezoneId: "America/Denver",
  });
  await context.addCookies([
    { name: "hmm_session", value: "mock-session", url: APP },
    { name: "hmm_user_id", value: USER_ID, url: APP },
  ]);

  const page = await context.newPage();

  // 1. Real /inbox page (Confirmations & All mail)
  await page.goto(`${APP}/inbox?filter=all`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, "inbox-all.png") });
  console.log("Captured: inbox-all.png");

  await page.goto(`${APP}/inbox`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, "inbox-confirmations.png") });
  console.log("Captured: inbox-confirmations.png");

  // 2. Real /links page with Tags dropdown open / filtered
  await page.goto(`${APP}/links?tag=Reading`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, "links-tag-filtered.png") });
  console.log("Captured: links-tag-filtered.png");

  // Also open Tags dropdown on /links
  await page.goto(`${APP}/links`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const tagBtn = page.locator("button", { hasText: "Tags" }).first();
  if (await tagBtn.count()) {
    await tagBtn.click();
    await page.waitForTimeout(250);
  }
  await page.screenshot({ path: path.join(outDir, "links-tags-open.png") });
  console.log("Captured: links-tags-open.png");

  // 3. Real /feed/alex as a visitor (shows Follow button!)
  const visitorCtx = await browser.newContext({
    viewport: { width: 1200, height: 860 },
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  const visitorPage = await visitorCtx.newPage();
  await visitorPage.goto(`${APP}/feed/alex`, { waitUntil: "networkidle" });
  await visitorPage.evaluate(() => document.fonts.ready);
  await visitorPage.waitForTimeout(300);
  await visitorPage.screenshot({ path: path.join(outDir, "feed-visitor.png") });
  console.log("Captured: feed-visitor.png");
  await visitorCtx.close();

  // 4. Real /links/[id] with a YouTube video URL embedded
  const links = await (await fetch(`${API}/link`)).json();
  const firstLink = Array.isArray(links) ? links[0] : links.links?.[0];
  if (firstLink?._id) {
    // Intercept youtube-nocookie / youtube embed iframe so it renders cleanly without network flakiness
    await page.route(/youtube(-nocookie)?\.com\/embed/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: `<!DOCTYPE html><html><body style="margin:0;background:#14181e;display:flex;align-items:center;justify-content:center;height:100vh;overflow:hidden;font-family:sans-serif;">
          <svg viewBox="0 0 640 360" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
            <rect width="640" height="360" fill="#182028"/>
            <circle cx="320" cy="175" r="96" fill="none" stroke="#ffdf00" stroke-width="5" stroke-dasharray="16 10" opacity="0.85"/>
            <circle cx="320" cy="175" r="60" fill="none" stroke="#94a3b8" stroke-width="3" opacity="0.55"/>
            <circle cx="205" cy="225" r="42" fill="none" stroke="#cbd5e1" stroke-width="3" stroke-dasharray="10 8" opacity="0.45"/>
            <rect x="278" y="145" width="84" height="60" rx="14" fill="#dc2626"/>
            <polygon points="311,160 311,190 337,175" fill="#fff"/>
          </svg>
          <div style="position:fixed;left:0;right:0;bottom:0;padding:12px 18px;background:linear-gradient(transparent,rgba(0,0,0,.85));display:flex;align-items:center;gap:12px;color:#fff;font-size:13px;">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="#fff"><polygon points="2,1 11,6 2,11"/></svg>
            <div style="flex:1;height:4px;background:rgba(255,255,255,.3);border-radius:2px;"><div style="width:38%;height:100%;background:#ffdf00;border-radius:2px;"></div></div>
            <span style="font-family:monospace;font-size:12px;">5:12 / 14:22</span>
          </div>
        </body></html>`,
      });
    });
    // Intercept API response for this link so its url is a YouTube watch URL
    await page.route(`${API}/link/${firstLink._id}`, async (route) => {
      const resp = await route.fetch();
      const data = await resp.json();
      data.url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
      data.title = "How a mechanical watch escapement works";
      data.description = "A close-up look at how gears and a balance wheel keep time.";
      data.image = null;
      await route.fulfill({ response: resp, body: JSON.stringify(data) });
    });
    await page.goto(`${APP}/links/${firstLink._id}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, "link-youtube.png") });
    console.log("Captured: link-youtube.png");
  }

  await browser.close();
} finally {
  cleanup();
}
