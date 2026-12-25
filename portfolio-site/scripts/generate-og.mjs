/**
 * Photographs the home page for link previews: public/og-image.png, 1200x630.
 *
 *   npm run build && npm run preview
 *   node scripts/generate-og.mjs [--base http://localhost:4321]
 *
 * The picture is the site's own opening scene (dark theme, reduced motion, so
 * it comes out the same every time) with larger type. Requires a Chromium
 * binary; set CHROMIUM_PATH to override discovery. No GPU needed.
 */
import { chromium } from "playwright-core";
import sharp from "sharp";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const i = process.argv.indexOf("--base");
const base = i > -1 ? process.argv[i + 1] : "http://localhost:4321";
const out = fileURLToPath(new URL("../public/og-image.png", import.meta.url));

const executablePath =
  process.env.CHROMIUM_PATH ??
  ["/opt/pw-browsers/chromium", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].find(existsSync);

const browser = await chromium.launch({
  executablePath,
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: 2,
  colorScheme: "dark",
  reducedMotion: "reduce",
});
await context.addInitScript(() => {
  localStorage.setItem("theme", "dark");
  // Without a GPU the stage would draw at a lower resolution. Not for this picture.
  WebGL2RenderingContext.prototype.getParameter = () => "GPU";
});
const page = await context.newPage();
await page.goto(base, { waitUntil: "networkidle" });
await page.addStyleTag({
  content: `
    header, .hero .btn, .hero-words > :last-child { display: none !important; }
    .hero { min-height: 100svh !important; padding: 0 0 44px !important; }
    .hero-words { display: block !important; max-width: none !important; padding-inline: 48px !important; }
    .hero-title { max-width: none !important; font-size: 55px !important; }
    .hero .lede { max-width: none !important; margin-top: 16px !important; font-size: 30px !important; }
  `,
});
await page.evaluate(() => {
  document.querySelector(".hero .lede").textContent = "Alex Huggler, senior data engineer in Dallas";
});
await page.waitForFunction(() => document.documentElement.dataset.stage === "on", null, { timeout: 60_000 });
await page.waitForTimeout(2500);
const shot = await page.screenshot({ type: "png" });
await browser.close();

// Some apps skip preview pictures over a few hundred kilobytes.
const info = await sharp(shot).png({ palette: true, colours: 128, dither: 0.6, effort: 10 }).toFile(out);
console.log(`wrote ${out} (${Math.round(info.size / 1024)} KB)`);
