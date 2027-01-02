import { init } from '@repo/analytics';
import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

if (new URLSearchParams(window.location.search).get('theme') === 'dark') {
  document.documentElement.classList.add('dark');
}

if (import.meta.env.VITE_POSTHOG_ENABLED === 'true') {
  init({
    projectToken: import.meta.env.VITE_POSTHOG_PROJECT_TOKEN,
    host: import.meta.env.VITE_POSTHOG_HOST,
    uiHost: import.meta.env.VITE_POSTHOG_UI_HOST,
    bundledOnly: true
  });
}

mount(App, { target: document.getElementById('app')! });
