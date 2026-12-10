import assert from 'node:assert/strict';
import test from 'node:test';

const config = {
  scriptUrl: 'https://analytics.orvo.sh/script.js',
  websiteId: '9ff28bf2-d25c-4d1d-93af-1768e8e1ef1b'
};

const fixture = async (t) => {
  class Script extends EventTarget {
    dataset = {};
    remove() {
      scripts.splice(scripts.indexOf(this), 1);
    }
  }
  const scripts = [];
  const payloads = [];
  globalThis.window = {
    location: {
      hostname: 'app.orvo.sh',
      href: 'https://app.orvo.sh/invite/private-id?token=secret'
    }
  };
  globalThis.document = {
    createElement: () => new Script(),
    head: { append: (script) => scripts.push(script) }
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.umami;
  });
  const analytics = await import(new URL('../src/index.ts?' + t.name, import.meta.url).href);
  const load = () => {
    globalThis.umami = { track: (payload) => payloads.push(payload) };
    scripts[0].dispatchEvent(new Event('load'));
  };
  return { ...analytics, scripts, payloads, load };
};

test('stays off without valid configuration and never replays pre-init activity', async (t) => {
  const { init, pageview, scripts, payloads, load } = await fixture(t);
  pageview('app');
  init();
  init({ ...config, scriptUrl: 'http://analytics.orvo.sh/script.js' });
  assert.equal(scripts.length, 0);
  init(config);
  load();
  assert.deepEqual(payloads, []);
});

test('loads once and sends only the chosen page bucket, never the live URL', async (t) => {
  const { init, track, pageview, scripts, payloads, load } = await fixture(t);
  init(config);
  init(config);
  track('signup_clicked', 'signup', { placement: 'hero' });
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].dataset.autoTrack, 'false');
  load();
  pageview('app');
  assert.deepEqual(payloads, [
    {
      website: config.websiteId,
      hostname: 'app.orvo.sh',
      url: '/signup',
      name: 'signup_clicked',
      data: { placement: 'hero' }
    },
    { website: config.websiteId, hostname: 'app.orvo.sh', url: '/app' }
  ]);
});

test('only forwards known public campaign values, never arbitrary query content', async (t) => {
  const { init, pageview, payloads, load } = await fixture(t);
  init(config);
  load();
  pageview('docsProduct', {
    utm_source: 'Peerlist',
    utm_campaign: 'someone@example.test',
    utm_medium: 'social'
  });
  assert.equal(payloads[0].url, '/docs/product?utm_source=peerlist&utm_medium=social');
});
