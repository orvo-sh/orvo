import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export type ScreenshotClip = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ScreenshotEntry = {
  id: string;
  group: 'landing' | 'product' | 'docs';
  url: string;
  output: string;
  viewport: { width: number; height: number };
  deviceScaleFactor?: number;
  waitMs?: number;
  skipMouseReset?: boolean;
  prepare: (page: Page) => Promise<void>;
  getClip?: (page: Page) => Promise<ScreenshotClip>;
};

const sitePath = (relativePath: string) =>
  fileURLToPath(new URL(`../../../apps/site/${relativePath}`, import.meta.url));

const dashboardLanding = (slug: string, title: string, panelCount: number): ScreenshotEntry => ({
  id: `dashboard-${slug}`,
  group: 'landing',
  url: `/?dashboard=${slug}`,
  output: sitePath(`src/lib/assets/dashboard-${slug}-screenshot.png`),
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1.5,
  waitMs: 1200,
  prepare: async (page) => {
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByTestId('dashboard-panel')).toHaveCount(panelCount);
    await expect(page.locator('[data-testid="dashboard-panel"] [aria-busy="true"]')).toHaveCount(0);
    await expect(page.getByText('No data in this time range', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Could not load panel data', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('app-navigation')).toBeVisible();
    await expect(page.getByText('Sopeasy, LLC', { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Cartlane', exact: true })).toBeVisible();
    if (slug === 'infrastructure-monitoring') {
      for (const [index, color] of [
        [0, 'var(--color-primary)'],
        [1, 'var(--color-amber-500)'],
        [2, 'var(--color-destructive)']
      ] as const) {
        await expect(
          page.getByTestId('dashboard-gauges').nth(index).locator('path[pathLength]')
        ).toHaveAttribute('stroke', color);
      }
    }
  }
});

const unionBounds = async (locators: Locator[], padding: number): Promise<ScreenshotClip> => {
  const boxes = await Promise.all(locators.map((l) => l.boundingBox()));
  const valid = boxes.filter((b): b is NonNullable<typeof b> => b !== null);
  if (valid.length === 0) {
    throw new Error('Expected at least one visible bounding box for clip');
  }
  const minX = Math.min(...valid.map((b) => b.x));
  const minY = Math.min(...valid.map((b) => b.y));
  const maxX = Math.max(...valid.map((b) => b.x + b.width));
  const maxY = Math.max(...valid.map((b) => b.y + b.height));
  return {
    x: Math.max(0, Math.floor(minX - padding)),
    y: Math.max(0, Math.floor(minY - padding)),
    width: Math.ceil(maxX - minX + padding * 2),
    height: Math.ceil(maxY - minY + padding * 2)
  };
};

const productShot = (
  id: string,
  scene: string,
  heading: string,
  viewport: ScreenshotEntry['viewport']
): ScreenshotEntry => ({
  id: `product-${id}`,
  group: 'product',
  url: `/?scene=${scene}`,
  output: sitePath(`src/lib/assets/product/${id}.webp`),
  viewport,
  waitMs: 900,
  prepare: async (page) => {
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
  }
});

export const manifest: ScreenshotEntry[] = [
  // Landing page PNGs
  dashboardLanding('api-monitoring', 'API monitoring', 7),
  dashboardLanding('ai-llm-monitoring', 'AI & LLM monitoring', 6),
  dashboardLanding('infrastructure-monitoring', 'Infrastructure monitoring', 10),
  dashboardLanding('error-monitoring', 'Error monitoring', 7),
  {
    id: 'trace-hero',
    group: 'landing',
    url: '/?scene=trace',
    output: sitePath('src/lib/assets/dashboard-trace-screenshot.png'),
    viewport: { width: 1440, height: 820 },
    deviceScaleFactor: 1.5,
    waitMs: 1200,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'POST /v1/checkout', exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('connection acquisition timeout:', { exact: false })
      ).toBeVisible();
      const waterfall = page.getByTestId('hero-waterfall').locator('.overflow-auto');
      await waterfall.evaluate((el) => {
        el.scrollTop = 126;
        el.scrollLeft = el.scrollWidth - el.clientWidth;
      });
      await page.getByTestId('hero-scout-messages').evaluate((el) => {
        el.scrollTop = 156;
      });
      await page.waitForTimeout(300);
    }
  },
  {
    id: 'scout-chat',
    group: 'landing',
    url: '/?scene=scout-chat',
    output: sitePath('src/lib/assets/scout-chat-screenshot.png'),
    viewport: { width: 1440, height: 820 },
    deviceScaleFactor: 1.5,
    waitMs: 800,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'Investigating checkout failures', exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('Payments is running out of database connections', { exact: true })
      ).toBeVisible();
    }
  },

  // Product landing pages
  {
    ...productShot(
      'scout-home',
      `home&draft=${encodeURIComponent('Checkout started failing around 14:30. What changed?')}`,
      'Home',
      { width: 1440, height: 810 }
    ),
    prepare: async (page) => {
      await expect(page.getByRole('textbox', { name: 'Message Scout' })).toHaveValue(/^Checkout/);
    }
  },
  productShot('traces-span', 'trace-span', 'POST /v1/checkout', {
    width: 1520,
    height: 900
  }),
  productShot('traces-slow', 'traces-slow', 'Traces', {
    width: 1520,
    height: 760
  }),
  // The list and its toolbar, without the sidebar.
  {
    ...productShot('traces-list', 'traces-slow', 'Traces', { width: 1100, height: 540 }),
    getClip: async () => ({ x: 240, y: 56, width: 860, height: 484 })
  },
  productShot('metrics', 'metrics-errors', 'Metrics', {
    width: 1440,
    height: 720
  }),
  productShot('alert-rule', 'alert-rule', 'High checkout error rate', {
    width: 1440,
    height: 860
  }),
  productShot('heartbeat', 'heartbeat-daily', 'Nightly billing sync', {
    width: 1440,
    height: 860
  }),
  productShot('mcp-settings', 'mcp-settings', 'MCP', {
    width: 1440,
    height: 860
  }),

  // Product docs WebPs
  {
    id: 'logs-explore',
    group: 'docs',
    url: '/?scene=logs-docs',
    output: sitePath('static/docs/screenshots/product/logs-explore.webp'),
    viewport: { width: 1405, height: 800 },
    waitMs: 600,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Logs', exact: true })).toBeVisible();
    }
  },
  {
    id: 'logs-record',
    group: 'docs',
    url: '/?scene=logs-docs&detail=1',
    output: sitePath('static/docs/screenshots/product/logs-record.webp'),
    viewport: { width: 1405, height: 800 },
    waitMs: 600,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Logs', exact: true })).toBeVisible();
      await expect(page.getByText('Log attributes', { exact: true })).toBeVisible();
    }
  },
  {
    id: 'traces-checkout',
    group: 'docs',
    url: '/?scene=trace-docs',
    output: sitePath('static/docs/screenshots/product/traces-checkout.webp'),
    viewport: { width: 1405, height: 800 },
    waitMs: 800,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'POST /v1/checkout', exact: true })
      ).toBeVisible();
    }
  },
  {
    id: 'fastapi-trace',
    group: 'docs',
    url: '/?scene=fastapi-trace-docs',
    output: sitePath('static/docs/screenshots/opentelemetry/fastapi-trace.webp'),
    viewport: { width: 1200, height: 460 },
    deviceScaleFactor: 2,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'GET /orders/{order_id}', exact: true })
      ).toBeVisible();
      await expect(page.getByText('GET /health', { exact: true })).toBeVisible();
    }
  },
  {
    id: 'service-map',
    group: 'docs',
    url: '/?scene=service-map-docs',
    output: sitePath('static/docs/screenshots/product/service-map.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 800,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Service map', exact: true })).toBeVisible();
      await expect(page.getByTestId('service-map-canvas')).toHaveAttribute('aria-busy', 'false');
      await expect(page.locator('[data-service-node="payments-service"]')).toBeVisible();
    }
  },
  {
    id: 'service-map-inspector',
    group: 'docs',
    url: '/?scene=service-map-docs',
    output: sitePath('static/docs/screenshots/product/service-map-inspector.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 600,
    prepare: async (page) => {
      await expect(page.getByTestId('service-map-canvas')).toHaveAttribute('aria-busy', 'false');
      await page.locator('[data-service-node="payments-service"]').click();
      const inspector = page.getByTestId('service-inspector');
      await expect(inspector).toBeVisible();
      await expect(inspector.getByRole('link', { name: 'View traces', exact: true })).toBeVisible();
    }
  },
  {
    id: 'metrics',
    group: 'docs',
    url: '/?scene=metrics-docs',
    output: sitePath('static/docs/screenshots/product/metrics.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 900,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Metrics', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /Deploys/ })).toBeVisible();
    }
  },
  {
    id: 'dashboards-api-monitoring',
    group: 'docs',
    url: '/?dashboard=api-monitoring&docs=1',
    output: sitePath('static/docs/screenshots/product/dashboards-api-monitoring.webp'),
    viewport: { width: 1405, height: 800 },
    waitMs: 1000,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'API monitoring', exact: true })
      ).toBeVisible();
      await expect(page.getByTestId('dashboard-panel')).toHaveCount(7);
      await expect(page.locator('[data-testid="dashboard-panel"] [aria-busy="true"]')).toHaveCount(
        0
      );
    }
  },
  {
    id: 'alerts',
    group: 'docs',
    url: '/?scene=alerts-docs',
    output: sitePath('static/docs/screenshots/product/alerts.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 500,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Alerts', exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: /High checkout error rate/ })).toBeVisible();
    }
  },
  {
    id: 'heartbeats',
    group: 'docs',
    url: '/?scene=heartbeats-docs',
    output: sitePath('static/docs/screenshots/product/heartbeats.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 500,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'Nightly billing sync', exact: true })
      ).toBeVisible();
      await expect(page.getByText('Check-in history', { exact: true })).toBeVisible();
    }
  },
  {
    id: 'hosts',
    group: 'docs',
    url: '/?scene=hosts-docs',
    output: sitePath('static/docs/screenshots/product/hosts.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 500,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Hosts', exact: true })).toBeVisible();
      await expect(page.getByText('prod-api-eu-1', { exact: true })).toBeVisible();
    }
  },
  {
    id: 'incidents',
    group: 'docs',
    url: '/?scene=incidents-docs',
    output: sitePath('static/docs/screenshots/product/incidents.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 500,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'High checkout error rate', exact: true })
      ).toBeVisible();
      await expect(page.getByText('Recent deployments', { exact: true })).toBeVisible();
    }
  },
  {
    id: 'deployments',
    group: 'docs',
    url: '/?scene=deployments-docs',
    output: sitePath('static/docs/screenshots/product/deployments.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 500,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Deployments', exact: true })).toBeVisible();
      await expect(page.getByText('v2.14.3', { exact: true })).toBeVisible();
    }
  },
  {
    id: 'deployment-detail',
    group: 'docs',
    url: '/?scene=deployment-detail-docs',
    output: sitePath('static/docs/screenshots/product/deployment-detail.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 900,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'v2.14.3', exact: true }).first()
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Performance comparison', exact: true })
      ).toBeVisible();
    }
  },
  {
    id: 'deployment-marker-hover',
    group: 'docs',
    url: '/?scene=home-marker-docs',
    output: sitePath('static/docs/screenshots/product/deployment-marker-hover.webp'),
    viewport: { width: 1440, height: 900 },
    waitMs: 900,
    skipMouseReset: true,
    prepare: async (page) => {
      await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
      const pin = page.getByRole('link', { name: 'Inspect deployment v2.14.3' }).first();
      await expect(pin).toBeVisible();
      await pin.focus();
      await expect(page.getByRole('region', { name: 'Deployment details' })).toBeVisible();
      await page.waitForTimeout(200);
    },
    getClip: async (page) => {
      const errorCard = page.locator('[data-slot="card"]', { hasText: 'Error rate' }).first();
      const popover = page.getByRole('region', { name: 'Deployment details' }).first();
      return unionBounds([errorCard, popover], 2);
    }
  },
  {
    id: 'scout-checkout',
    group: 'docs',
    url: '/?scene=scout-docs',
    output: sitePath('static/docs/screenshots/product/scout-checkout.webp'),
    viewport: { width: 1405, height: 800 },
    waitMs: 800,
    prepare: async (page) => {
      await expect(
        page.getByRole('heading', { name: 'POST /v1/checkout', exact: true })
      ).toBeVisible();
      await expect(
        page.getByText('connection acquisition timeout:', { exact: false })
      ).toBeVisible();
    }
  }
];
