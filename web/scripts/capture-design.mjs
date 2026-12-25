#!/usr/bin/env node
/**
 * Capture the running dashboard, public home, and login view as design
 * reference for coding agents.
 *
 * Writes `design/latest/*.png` + `manifest.json` (gitignored). Tries system
 * Chrome, Edge, known local Chromium binaries, and finally Playwright's
 * bundled Chromium.
 *
 *   npm run design:shots                     # light+dark, desktop+mobile
 *   npm run design:shots -- --base http://nas:8765 --out /tmp/shots
 *   npm run design:shots -- --executable "C:\path\to\chrome.exe"
 *
 * Auth: pass --cookie (the xboard_session value) or XBOARD_SESSION, otherwise
 * the script mints one locally via Python `core.auth.create_token('admin')`.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};

const BASE = (flag("base", "http://127.0.0.1:8765") || "").replace(/\/+$/, "");
const OUT = resolve(ROOT, flag("out", "design/latest"));
const THEMES = (flag("themes", "light,dark") || "").split(",").filter(Boolean);
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

const PAGES = [
  { slug: "board", nav: "看板" },
  { slug: "tags", nav: "标签" },
  { slug: "jobs", nav: "任务" },
  { slug: "settings", nav: "设置" },
];

function sessionCookie() {
  if (flag("cookie")) return flag("cookie");
  if (process.env.XBOARD_SESSION) return process.env.XBOARD_SESSION;

  const candidates = [
    resolve(ROOT, "venv/Scripts/python.exe"),
    resolve(ROOT, ".venv/bin/python"),
    "python3",
    "python",
  ];
  const code = "from core.auth import create_token; print(create_token('admin'))";

  for (const bin of candidates) {
    const isPath = bin.includes("/") || bin.includes("\\");
    if (isPath && !existsSync(bin)) continue;
    const res = spawnSync(bin, ["-c", code], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const token = res.stdout?.trim();
    if (res.status === 0 && token) return token;
  }

  throw new Error(
    "拿不到会话 cookie：服务器不在本机时请用 --cookie <xboard_session 值>",
  );
}

async function launchBrowser() {
  const explicit = flag("executable") || process.env.CHROME_PATH;
  if (explicit) {
    return chromium.launch({ executablePath: explicit, headless: true });
  }

  const attempts = [
    () => chromium.launch({ channel: "chrome", headless: true }),
    () => chromium.launch({ channel: "msedge", headless: true }),
  ];

  const knownPaths = [
    process.env.LOCALAPPDATA
      ? resolve(process.env.LOCALAPPDATA, "Google/Chrome/Bin/chromex.exe")
      : null,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Citro Labs\\ego lite\\Application\\ego.exe",
  ].filter(Boolean);

  for (const executablePath of knownPaths) {
    if (existsSync(executablePath)) {
      attempts.push(() => chromium.launch({ executablePath, headless: true }));
    }
  }
  attempts.push(() => chromium.launch({ headless: true }));

  const errors = [];
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      errors.push(err?.message || String(err));
    }
  }
  throw new Error(`无法启动无头浏览器：\n${errors.join("\n---\n")}`);
}

async function waitForPageLandmark(page, slug) {
  if (slug === "board") {
    await page.locator('[aria-label="标签筛选"]').waitFor({ state: "visible", timeout: 10000 });
  } else if (slug === "tags") {
    await page.getByRole("heading", { name: "标签" }).waitFor({ state: "visible", timeout: 10000 });
  } else if (slug === "jobs") {
    await page.getByRole("heading", { name: "下载任务" }).waitFor({ state: "visible", timeout: 10000 });
  } else if (slug === "settings") {
    await page.getByText("并发下载数").waitFor({ state: "visible", timeout: 10000 });
  }
}

async function clickNav(page, slug, label, viewport) {
  if (viewport === "mobile") {
    await page.getByRole("button", { name: "菜单与账户" }).click();
    await page.waitForTimeout(200);
    await page
      .getByRole("menuitem", { name: new RegExp(`^${label}`) })
      .first()
      .click();
  } else {
    await page
      .locator('nav[aria-label="主导航"] button', { hasText: label })
      .first()
      .click();
  }
  await waitForPageLandmark(page, slug);
  await settle(page);
}

/** Wait for images/fonts/animations so the frame is stable. */
async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter((img) => img.offsetParent !== null)
        .map((img) =>
          img.complete
            ? null
            : new Promise((done) => {
                const timer = setTimeout(done, 3000);
                const finish = () => {
                  clearTimeout(timer);
                  done();
                };
                img.onload = img.onerror = finish;
              }),
        ),
    );
  });
  await page.waitForTimeout(350);
}

async function capture(page, shot, meta, out) {
  const file = `${shot}-${meta.theme}-${meta.viewport}.png`;
  await page.screenshot({ path: resolve(out, file) });
  return { ...meta, shot, file, ...page.viewportSize() };
}

async function openFirstDetail(page) {
  await page.locator("article button").first().click();
  await page.locator('[role="dialog"]').waitFor({ state: "visible", timeout: 10000 });
  await settle(page);
}

async function main() {
  const cookie = sessionCookie();
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const browser = await launchBrowser();
  const entries = [];

  try {
    // 1. Authenticated admin views
    for (const [viewport, size] of Object.entries(VIEWPORTS)) {
      for (const theme of THEMES) {
        if (viewport === "mobile" && theme === "dark") continue;
        const context = await browser.newContext({
          viewport: size,
          deviceScaleFactor: 1,
          reducedMotion: "reduce",
          colorScheme: theme,
        });
        await context.addCookies([
          { name: "xboard_session", value: cookie, url: BASE },
        ]);
        await context.addInitScript(
          (t) => localStorage.setItem("xboard-theme", t),
          theme,
        );
        const page = await context.newPage();
        page.on("dialog", (d) => d.dismiss());
        await page.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
        await waitForPageLandmark(page, "board");
        await settle(page);

        const meta = { theme, viewport };
        for (const { slug, nav } of PAGES) {
          await clickNav(page, slug, nav, viewport);
          entries.push(await capture(page, slug, meta, OUT));
        }

        if (viewport === "desktop" && theme === "light") {
          await clickNav(page, "board", "看板", viewport);

          // 横向列表视图
          await page.getByRole("button", { name: "横向列表视图" }).click();
          await settle(page);
          entries.push(await capture(page, "board-list", meta, OUT));
          await page.getByRole("button", { name: "画廊网格视图" }).click();
          await settle(page);

          // 推文详情 Lightbox
          await openFirstDetail(page);
          entries.push(await capture(page, "detail", meta, OUT));
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);

          // 添加推文弹窗
          await page.getByRole("button", { name: "添加推文" }).first().click();
          await page
            .locator('[data-slot="dialog-content"]')
            .waitFor({ state: "visible", timeout: 10000 });
          await settle(page);
          entries.push(await capture(page, "add-post", meta, OUT));
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
        }

        if (viewport === "desktop" && theme === "dark") {
          await clickNav(page, "board", "看板", viewport);
          await openFirstDetail(page);
          entries.push(await capture(page, "detail", meta, OUT));
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
        }

        await context.close();
      }
    }

    // 2. Unauthenticated public `/` and `/admin` login views
    for (const [viewport, size] of Object.entries(VIEWPORTS)) {
      for (const theme of THEMES) {
        const meta = { theme, viewport };

        // Public home (capture both light & dark on desktop and mobile!)
        const pubCtx = await browser.newContext({
          viewport: size,
          deviceScaleFactor: 1,
          reducedMotion: "reduce",
          colorScheme: theme,
        });
        await pubCtx.addInitScript(
          (t) => localStorage.setItem("xboard-theme", t),
          theme,
        );
        const pubPage = await pubCtx.newPage();
        await pubPage.goto(`${BASE}/`, { waitUntil: "networkidle" });
        await settle(pubPage);
        entries.push(await capture(pubPage, "public", meta, OUT));

        if (viewport === "desktop" && theme === "light") {
          await pubPage.getByRole("button", { name: "搜索藏品" }).click();
          await pubPage.locator('[role="dialog"]').waitFor({ state: "visible", timeout: 10000 });
          await settle(pubPage);
          entries.push(await capture(pubPage, "public-search", meta, OUT));
          await pubPage.keyboard.press("Escape");
          await pubPage.waitForTimeout(250);

          await pubPage.getByRole("button", { name: "切换纯图模式" }).click();
          await settle(pubPage);
          entries.push(await capture(pubPage, "public-wall", meta, OUT));
          await pubPage.getByRole("button", { name: "切换画廊模式" }).click();
          await settle(pubPage);

          await pubPage.locator("article button").first().click();
          await pubPage.locator('[role="dialog"]').waitFor({ state: "visible", timeout: 10000 });
          await settle(pubPage);
          entries.push(await capture(pubPage, "public-detail", meta, OUT));
          await pubPage.keyboard.press("Escape");
          await pubPage.waitForTimeout(250);
        }
        await pubCtx.close();

        if (viewport === "mobile" && theme === "dark") continue;

        // Admin login screen
        const loginCtx = await browser.newContext({
          viewport: size,
          deviceScaleFactor: 1,
          reducedMotion: "reduce",
          colorScheme: theme,
        });
        await loginCtx.addInitScript(
          (t) => localStorage.setItem("xboard-theme", t),
          theme,
        );
        const loginPage = await loginCtx.newPage();
        await loginPage.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
        await loginPage
          .getByRole("heading", { name: "欢迎回到 XBoard" })
          .waitFor({ state: "visible", timeout: 10000 });
        await settle(loginPage);
        entries.push(await capture(loginPage, "login", meta, OUT));
        await loginCtx.close();
      }
    }
  } finally {
    await browser.close();
  }

  await writeFile(
    resolve(OUT, "manifest.json"),
    JSON.stringify(
      { base: BASE, capturedAt: new Date().toISOString(), shots: entries },
      null,
      2,
    ),
  );
  console.log(
    `captured ${entries.length} shots -> ${relative(process.cwd(), OUT)}`,
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
