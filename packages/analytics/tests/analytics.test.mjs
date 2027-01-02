import assert from 'node:assert/strict';
import { test } from 'node:test';
import { posthog } from 'posthog-js';

Object.assign(globalThis, { window: globalThis });

const load = (name) => import(new URL('../src/index.ts?' + name, import.meta.url).href);

test('stays off when deployment configuration is missing', async (t) => {
  const initMock = t.mock.method(posthog, 'init', () => posthog);
  const captureMock = t.mock.method(posthog, 'capture', () => undefined);
  const { init, track } = await load('off');

  init();
  init({ projectToken: 'phc_TestProjectToken0000000000' });
  init({ host: 'https://eu.i.posthog.com' });
  track('signup_clicked', { placement: 'hero' });

  assert.equal(initMock.mock.callCount(), 0);
  assert.equal(captureMock.mock.callCount(), 0);
});

test('initializes standard PostHog once and forwards tracked events directly', async (t) => {
  const initMock = t.mock.method(posthog, 'init', () => posthog);
  const captureMock = t.mock.method(posthog, 'capture', () => undefined);
  const { init, track } = await load('on');

  init({ projectToken: 'phc_TestProjectToken0000000000', host: 'https://eu.i.posthog.com' });
  init({ projectToken: 'phc_SecondToken00000000000000', host: 'https://eu.i.posthog.com' });
  track('signup_clicked', { placement: 'hero' });
  track('dashboard_saved', { origin: 'custom_origin' });

  assert.equal(initMock.mock.callCount(), 1);
  assert.deepEqual(initMock.mock.calls[0].arguments, [
    'phc_TestProjectToken0000000000',
    {
      api_host: 'https://eu.i.posthog.com',
      defaults: '2026-01-30',
      capture_pageview: 'history_change'
    }
  ]);
  assert.equal(captureMock.mock.callCount(), 2);
  assert.deepEqual(captureMock.mock.calls[0].arguments, ['signup_clicked', { placement: 'hero' }]);
  assert.deepEqual(captureMock.mock.calls[1].arguments, [
    'dashboard_saved',
    { origin: 'custom_origin' }
  ]);
});

test('keeps ingestion and UI hosts separate in a bundled proxy setup', async (t) => {
  const initMock = t.mock.method(posthog, 'init', () => posthog);
  const { init } = await load('bundled');

  init({
    projectToken: 'phc_TestProjectToken0000000000',
    host: 'https://f.orvo.sh',
    uiHost: 'https://eu.posthog.com',
    bundledOnly: true
  });

  const [, config] = initMock.mock.calls[0].arguments;
  assert.equal(config.api_host, 'https://f.orvo.sh');
  assert.equal(config.ui_host, 'https://eu.posthog.com');
  assert.equal(config.disable_external_dependency_loading, true);
});
