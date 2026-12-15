import { expect, test } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { FIXED_NOW_ISO } from "../src/fixtures/product-fixtures";
import { manifest } from "./manifest";

for (const entry of manifest) {
  test(`[${entry.group}] capture ${entry.id}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: entry.viewport,
      deviceScaleFactor: entry.deviceScaleFactor ?? 2,
      locale: "en-GB",
      timezoneId: "Africa/Harare",
      colorScheme: "light",
      reducedMotion: "reduce",
    });

    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.clock.setFixedTime(new Date(FIXED_NOW_ISO));
    await page.goto(entry.url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await entry.prepare(page);

    if (entry.waitMs) {
      await page.waitForTimeout(entry.waitMs);
    }

    if (!entry.skipMouseReset) {
      await page.mouse.move(0, 0);
    }

    expect(errors).toEqual([]);

    const clip = entry.getClip ? await entry.getClip(page) : undefined;
    const rawBuffer = await page.screenshot({
      animations: "disabled",
      clip,
    });

    await fs.mkdir(path.dirname(entry.output), { recursive: true });
    if (entry.output.endsWith(".webp")) {
      await sharp(rawBuffer).webp({ quality: 92, effort: 5 }).toFile(entry.output);
    } else {
      await fs.writeFile(entry.output, rawBuffer);
    }

    await context.close();
  });
}
