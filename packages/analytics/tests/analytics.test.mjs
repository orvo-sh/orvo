import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';

// Drives the real posthog-js build against a minimal browser and inspects what would
// leave it: request bodies, cookies, and storage.
const config = { projectToken: 'phc_TestProjectToken0000000000', host: 'https://eu.i.posthog.com' };
const secrets = ['private-id', 'app_123', 'token=secret', 'referrer.example', 'Private title'];

const requests = [];
const stored = new Map();
const storage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, String(value)),
  removeItem: (key) => stored.delete(key),
  clear: () => stored.clear(),
  key: (index) => [...stored.keys()][index] ?? null,
  get length() {
    return stored.size;
  }
};
const location = new URL('https://app.orvo.sh/a/app_123/invite/private-id?token=secret#frag');
Object.assign(globalThis, {
  window: globalThis,
  location,
  localStorage: storage,
  sessionStorage: storage,
  screen: { width: 1440, height: 900 },
  addEventListener: () => {},
  removeEventListener: () => {},
  document: {
    location,
    cookie: '',
    referrer: 'https://referrer.example/a/app_123?token=secret',
    title: 'Private title',
    readyState: 'complete',
    visibilityState: 'visible',
    addEventListener: () => {},
    removeEventListener: () => {},
    createElement: () => ({ style: {} }),
    head: { appendChild: () => {} },
    body: { appendChild: () => {} }
  },
  fetch: async (url, init) => {
    requests.push({ url: String(url), body: init?.body });
    return new Response('{"status":1}', { status: 200 });
  }
});
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
    language: 'en-US'
  }
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Negative checks wait long enough for a loaded SDK to have sent anything it would.
const settle = () => sleep(500);
const decode = async ({ body }) => {
  if (typeof body === 'string') return body;
  const bytes = Buffer.from(body instanceof Blob ? await body.arrayBuffer() : body);
  return (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString();
};
// Each event is its own request; wait for the expected count rather than a fixed delay.
const sent = async (count) => {
  const deadline = Date.now() + 10_000;
  while (requests.length < count && Date.now() < deadline) await sleep(10);
  const bodies = await Promise.all(requests.splice(0).map(decode));
  return bodies.flatMap((body) => {
    const parsed = JSON.parse(body);
    return parsed.batch ?? [parsed];
  });
};

const load = (name) => import(new URL('../src/index.ts?' + name, import.meta.url).href);
let analytics;

test('stays off without a valid deployment configuration', async () => {
  const { init, pageview, track } = await load('off');
  init();
  init({ ...config, host: 'http://eu.i.posthog.com' });
  init({ ...config, host: 'https://user:pass@eu.i.posthog.com' });
  init({ ...config, projectToken: 'not-a-project-token' });
  pageview('app');
  track('signup_clicked', 'signup', { placement: 'hero' });
  await settle();
  assert.equal(requests.length, 0);
});

after(() => assert.equal(stored.size, 0, 'left browser storage behind'));

test('sends only sanitized manual events with fixed page buckets', async () => {
  analytics = await load('on');
  // Activity before enablement is never replayed.
  analytics.pageview('home');
  analytics.init(config);
  analytics.init({ ...config, projectToken: 'phc_SomeOtherProject000000000' });
  analytics.track('signup_clicked', 'signup', { placement: 'hero' });
  analytics.pageview('app');
  const events = await sent(2);
  assert.deepEqual(
    events.map(({ event }) => event),
    ['signup_clicked', '$pageview']
  );
  for (const event of events) {
    const raw = JSON.stringify(event);
    for (const secret of secrets) assert.ok(!raw.includes(secret), `leaked ${secret}`);
    assert.equal(event.$set, undefined);
    assert.equal(event.$set_once, undefined);
    assert.equal(event.properties.token, config.projectToken);
    assert.equal(event.properties.distinct_id, '$posthog_cookieless');
    assert.equal(event.properties.$cookieless_mode, true);
    assert.equal(event.properties.$process_person_profile, false);
    for (const key of ['$referrer', '$session_id', '$device_id', '$screen_width', 'title']) {
      assert.ok(!(key in event.properties), `sent ${key}`);
    }
  }
  assert.equal(events[0].properties.placement, 'hero');
  assert.equal(events[0].properties.$current_url, 'https://app.orvo.sh/signup');
  assert.equal(events[1].properties.$pathname, '/app');
  assert.equal(events[1].properties.$host, 'app.orvo.sh');
  assert.equal(document.cookie, '');
});

test('only forwards known public campaign values, never arbitrary query content', async () => {
  analytics.pageview('docsProduct', {
    utm_source: 'Peerlist',
    utm_campaign: 'someone@example.test',
    utm_medium: 'social'
  });
  const [event] = await sent(1);
  assert.equal(
    event.properties.$current_url,
    'https://app.orvo.sh/docs/product?utm_source=peerlist&utm_medium=social'
  );
  assert.equal(event.properties.utm_source, 'peerlist');
  assert.ok(!('utm_campaign' in event.properties));
});

test('drops SDK-originated events and free-form event input', async () => {
  const { default: posthog } = await import('posthog-js/dist/module.no-external.js');
  posthog.capture('$autocapture', { $current_url: location.href });
  posthog.captureException(new Error('token=secret'));
  analytics.track('Signup Clicked', 'signup');
  analytics.track('signup_clicked', 'signup', { 'free form': 'x' });
  analytics.track('signup_clicked', 'signup', { token: 'phc_SomeOtherProject000000000' });
  await settle();
  assert.deepEqual(await sent(0), []);
});
