import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(root, '../..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);

const ids = (await readdir(path.join(root, 'scenes'))).map((f) => f.replace(/\.js$/, '')).sort();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/scenes.json') return response.end(JSON.stringify(ids));
  const file = path.join(root, pathname === '/' ? 'index.html' : path.normalize(pathname));
  try {
    if (!file.startsWith(root + path.sep)) throw new Error('outside the tool');
    const body = await readFile(file);
    response.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store'
    });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((ready) => server.listen(flag('serve') ? 4190 : 0, '127.0.0.1', ready));
const url = `http://127.0.0.1:${server.address().port}`;

if (flag('serve')) {
  console.log(`Preview on ${url}`);
} else {
  const wanted = args.filter((a) => !a.startsWith('--'));
  const unknown = wanted.filter((id) => !ids.includes(id));
  if (unknown.length || (!wanted.length && !flag('all'))) {
    console.error(
      `${unknown.length ? `Unknown scene: ${unknown.join(', ')}. ` : ''}Usage: render <scene> [--publish], or --all`
    );
    console.error(`Scenes: ${ids.join(', ')}`);
    process.exit(1);
  }

  const out = path.join(root, 'out');
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    for (const id of flag('all') ? ids : wanted) {
      const page = await browser.newPage();
      await page.goto(`${url}/?scene=${id}`);
      await page.waitForFunction(() => window.done || window.failed, null, { timeout: 120_000 });
      const { failed, report, output, data } = await page.evaluate(() => ({
        failed: window.failed,
        report: window.report,
        output: window.output,
        data: window.failed ? null : document.querySelector('canvas').toDataURL('image/png')
      }));
      await page.close();
      if (failed) throw new Error(`${id}: ${failed}`);

      const png = await sharp(Buffer.from(data.split(',')[1], 'base64'))
        .removeAlpha()
        .png()
        .toBuffer();
      const webp = await sharp(png).webp({ quality: 92, effort: 6 }).toBuffer();
      await writeFile(path.join(out, `${id}.png`), png);
      await writeFile(path.join(out, `${id}.webp`), webp);
      await writeFile(path.join(out, `${id}.check.png`), await checkSheet(png));
      if (report)
        await writeFile(path.join(out, `${id}.report.json`), JSON.stringify(report, null, 2));
      console.log(`${id}: out/${id}.png, .webp, .check.png${report ? ', .report.json' : ''}`);

      if (flag('publish')) {
        if (!output) throw new Error(`${id} has no output path`);
        await writeFile(path.join(repo, output), webp);
        console.log(`  published to ${output}`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
}

/** The whole picture, both thumbnail sizes, and the lower half at full size, where the detail usually is. */
async function checkSheet(png) {
  const at = (width) => sharp(png).resize({ width }).toBuffer();
  return sharp({ create: { width: 2400, height: 1420, channels: 3, background: '#fff' } })
    .composite([
      { input: await at(1440), left: 0, top: 0 },
      { input: await at(400), left: 1480, top: 0 },
      { input: await at(200), left: 1920, top: 0 },
      {
        input: await sharp(png).extract({ left: 0, top: 620, width: 2400, height: 640 }).toBuffer(),
        left: 0,
        top: 780
      }
    ])
    .png()
    .toBuffer();
}
