/**
 * Mobile-web Subdivide sheet demo recording (Playwright).
 * Output: Project media/archie-subdivide-sheet/
 */
import { chromium, devices } from "playwright";
import { mkdirSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const BASE = process.env.DEMO_BASE_URL || "http://127.0.0.1:3000";
const OUT_DIR =
  process.env.DEMO_OUT_DIR ||
  "/cursor/stores/bc-907813ca-a479-4ef9-8877-67c1b2eb002a/media/archie-subdivide-sheet";
const ARTIFACTS = "/opt/cursor/artifacts";
mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(ARTIFACTS, { recursive: true });

function saveBoth(srcName, destName) {
  const src = join(ARTIFACTS, srcName);
  if (!existsSync(src)) return;
  copyFileSync(src, join(OUT_DIR, destName));
  // walkthrough upload copy keeps snake_case name under artifacts
}

const phone = devices["iPhone 13"];
const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader"],
});
const context = await browser.newContext({
  ...phone,
  recordVideo: { dir: ARTIFACTS, size: { width: 390, height: 844 } },
  locale: "en-US",
});
const page = await context.newPage();

async function shot(name) {
  const p = join(ARTIFACTS, name);
  await page.screenshot({ path: p, fullPage: false });
  return p;
}

async function expandSheet(times = 1) {
  const expand = page.locator("[data-sheet-expand]");
  for (let i = 0; i < times; i++) {
    if ((await expand.count()) === 0) break;
    await expand.first().click();
    await page.waitForTimeout(650);
  }
}

/** Click through sticky Generate CTA that can intercept mid-panel controls. */
async function tap(selector) {
  const loc = page.locator(selector).first();
  await loc.waitFor({ state: "attached", timeout: 15000 });
  await loc.evaluate((el) => {
    el.scrollIntoView({ block: "center", inline: "nearest" });
  });
  await page.waitForTimeout(200);
  try {
    await loc.click({ timeout: 4000 });
  } catch {
    await loc.click({ force: true, timeout: 4000 });
  }
}

try {
  await page.goto(`${BASE}/login`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(600);

  const email =
    process.env.DEMO_EMAIL || "subdivide.demo.1796055671448@storyhome.test";
  const password =
    process.env.DEMO_PASSWORD || "StoryHomeDemo-Subdivide-2026!";

  const emailInput = page
    .locator('input[type="email"], input[name="email"]')
    .first();
  const passInput = page
    .locator('input[type="password"], input[name="password"]')
    .first();
  await emailInput.waitFor({ timeout: 15000 });
  await emailInput.fill(email);
  await passInput.fill(password);
  await page.locator('button[type="submit"]').filter({ hasText: /^Sign in$/i }).click();

  await page.waitForURL(/portal|home|marketplace|account|intelligence/i, {
    timeout: 60000,
  });
  await page.waitForTimeout(1200);

  await page.goto(`${BASE}/portal/intelligence`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(3500);

  const tools = page.locator('[data-map-chrome="tools"]');
  if (await tools.count()) {
    await tools.first().click();
    await page.waitForTimeout(500);
  }

  const subdivide = page.locator('[data-map-tool="subdivide"]');
  await subdivide.first().waitFor({ timeout: 20000 });
  await subdivide.first().click();
  await page.waitForTimeout(1200);

  // peek → expanded → full so Land|Layout|Options|Results are visible
  await expandSheet(2);
  await page.locator("[data-subdivide-sections]").first().waitFor({
    timeout: 15000,
  });
  await page
    .locator('[data-subdivide-section="land"]')
    .first()
    .waitFor({ state: "visible", timeout: 10000 });
  await shot("demo_subdivide_sheet.png");
  saveBoth("demo_subdivide_sheet.png", "subdivide-sheet-sections.png");

  // Land → Select parcels (sheet collapses; Done/Cancel shown)
  await page.locator('[data-subdivide-section="land"]').first().click();
  await page.waitForTimeout(350);
  await page.locator("[data-subdivide-select-parcels]").first().click();
  await page.waitForTimeout(900);
  await page
    .locator("[data-subdivide-map-action-done]")
    .first()
    .waitFor({ state: "visible", timeout: 8000 });
  await shot("demo_select_parcels_action.png");
  saveBoth(
    "demo_select_parcels_action.png",
    "subdivide-map-action-done-cancel.png",
  );

  const canvas = page
    .locator(".maplibregl-canvas, .mapboxgl-canvas")
    .first();
  if (await canvas.count()) {
    const box = await canvas.boundingBox();
    if (box) {
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.38);
      await page.waitForTimeout(1100);
      await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.44);
      await page.waitForTimeout(1100);
    }
  }
  await page.locator("[data-subdivide-map-action-done]").first().click();
  await page.waitForTimeout(900);
  await shot("demo_parcels_selected.png");

  // Back to expanded sections for Layout
  await expandSheet(2);
  await tap('[data-subdivide-section="layout"]');
  await page.waitForTimeout(450);
  await tap('[data-subdivide-goal="mixed"]');
  await page.waitForTimeout(350);
  await tap(
    '[data-subdivide-lot-role="target"][data-subdivide-lot-preset="2"]',
  );
  await page.waitForTimeout(400);
  await shot("demo_layout_mixed.png");
  saveBoth("demo_layout_mixed.png", "subdivide-layout-mixed-use.png");

  // Frontage map action → Cancel
  if ((await page.locator('[data-subdivide-commercial-mode="frontage"]').count()) > 0) {
    await tap('[data-subdivide-commercial-mode="frontage"]');
    await page.waitForTimeout(300);
  }
  if ((await page.locator("[data-subdivide-frontage-pick]").count()) > 0) {
    await tap("[data-subdivide-frontage-pick]");
    await page.waitForTimeout(900);
    await shot("demo_frontage_action.png");
    await tap("[data-subdivide-map-action-cancel]");
    await page.waitForTimeout(700);
  }

  await expandSheet(2);
  await tap('[data-subdivide-section="layout"]');
  await page.waitForTimeout(350);

  const generate = page.locator("[data-subdivide-generate]").first();
  if (await generate.count()) {
    if (!(await generate.isDisabled())) {
      await generate.click();
      await page.waitForTimeout(1800);
    }
  }

  await tap('[data-subdivide-section="results"]');
  await page.waitForTimeout(900);
  await shot("demo_results.png");
  saveBoth("demo_results.png", "subdivide-results.png");

  // Toggle lot size to surface Needs updating when a concept exists
  await tap('[data-subdivide-section="layout"]');
  await page.waitForTimeout(300);
  if (
    (await page
      .locator(
        '[data-subdivide-lot-role="target"][data-subdivide-lot-preset="5"]',
      )
      .count()) > 0
  ) {
    await tap(
      '[data-subdivide-lot-role="target"][data-subdivide-lot-preset="5"]',
    );
    await page.waitForTimeout(450);
  }
  await tap('[data-subdivide-section="results"]');
  await page.waitForTimeout(900);
  await shot("demo_needs_updating.png");
  saveBoth("demo_needs_updating.png", "subdivide-needs-updating.png");

  await page.waitForTimeout(1400);
  console.log("DEMO_OK");
} catch (err) {
  console.error("demo failed:", err);
  await shot("demo_error.png");
  throw err;
} finally {
  const video = page.video();
  await page.close();
  await context.close();
  await browser.close();
  if (video) {
    const src = await video.path();
    const webm = join(OUT_DIR, "subdivide-sheet-mobile-workflow.webm");
    const mp4 = join(OUT_DIR, "subdivide-sheet-mobile-workflow.mp4");
    if (existsSync(src)) {
      copyFileSync(src, webm);
      copyFileSync(src, join(ARTIFACTS, "subdivide_sheet_mobile_workflow.webm"));
      const ff = spawnSync(
        "ffmpeg",
        [
          "-y",
          "-i",
          webm,
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-movflags",
          "+faststart",
          mp4,
        ],
        { encoding: "utf8" },
      );
      if (ff.status === 0 && existsSync(mp4)) {
        copyFileSync(mp4, join(ARTIFACTS, "subdivide_sheet_mobile_workflow.mp4"));
        console.log("DEMO_VIDEO_MP4", mp4);
      } else {
        console.error("ffmpeg failed", ff.stderr?.slice(-400));
      }
      console.log("DEMO_VIDEO_WEBM", webm);
    }
  }
}
