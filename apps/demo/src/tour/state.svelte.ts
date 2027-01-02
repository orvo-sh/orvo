import { goto } from '../stubs/app-navigation';
import { DEFAULT_PATH } from '../stubs/app-state.svelte';

/**
 * - `invite`: offered, not started
 * - `active`: spotlighting a step
 * - `paused`: the visitor is exploring; a pill offers to continue
 * - `finished`: showing the closing dialog
 * - `off`: finished or declined; the corner button starts it again
 */
type TourStatus = 'invite' | 'active' | 'paused' | 'finished' | 'off';

const storageKey = 'orvo-demo-tour-v2';
const statuses = ['invite', 'active', 'paused', 'finished', 'off'];

const read = (): {
  status: TourStatus;
  visited: string[];
  completed: boolean;
} => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}');
    return {
      status: statuses.includes(saved.status) ? saved.status : 'invite',
      visited: Array.isArray(saved.visited) ? saved.visited : [],
      completed: saved.completed === true
    };
  } catch {
    return { status: 'invite', visited: [], completed: false };
  }
};

const saved = read();
let status = $state<TourStatus>(saved.status);
/** The address each reached step was seen at, so Back and Continue return there. */
let visited = $state<string[]>(saved.visited);
let completed = $state(saved.completed);

const save = () => {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ status, visited, completed }));
  } catch {
    // The tour works for this page view without storage.
  }
};

const setStatus = (next: TourStatus) => {
  status = next;
  save();
};

const tour = {
  get status() {
    return status;
  },
  get completed() {
    return completed;
  },
  get visited() {
    return visited;
  },
  start: async () => {
    visited = [];
    setStatus('active');
    await goto(DEFAULT_PATH, { state: {} });
  },
  /** Records a step and forgets any later ones. */
  visit: (index: number, href: string) => {
    if (visited[index] === href && visited.length === index + 1) return;
    visited = [...visited.slice(0, index), href];
    save();
  },
  resume: async () => {
    setStatus('active');
    const href = visited.at(-1) ?? DEFAULT_PATH;
    if (href !== location.pathname + location.search) await goto(href);
  },
  pause: () => setStatus('paused'),
  activate: () => setStatus('active'),
  finish: () => {
    completed = true;
    setStatus('finished');
  },
  stop: () => setStatus('off')
};

export { tour };
