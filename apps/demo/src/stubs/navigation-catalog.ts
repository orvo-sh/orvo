// The app's own catalog, limited to the pages this workspace includes.
const navigationPages = [
  {
    path: 'home',
    label: 'Home',
    aliases: ['home', 'overview', 'app overview', 'scout', 'chat']
  },
  { path: 'dashboards', label: 'Dashboards', aliases: ['dashboard'] },
  { path: 'logs', label: 'Logs', aliases: ['log explorer'] },
  { path: 'traces', label: 'Traces', aliases: ['trace explorer', 'spans'] },
  {
    path: 'service-map',
    label: 'Service map',
    aliases: ['services', 'dependencies', 'topology']
  },
  { path: 'metrics', label: 'Metrics', aliases: ['metric explorer'] },
  { path: 'hosts', label: 'Hosts', aliases: ['servers', 'agents'] },
  { path: 'alerts', label: 'Alert rules', aliases: ['alerts', 'monitors'] },
  {
    path: 'heartbeats',
    label: 'Heartbeats',
    aliases: ['heartbeat monitors', 'cron monitors']
  },
  {
    path: 'deployments',
    label: 'Deployments',
    aliases: ['releases', 'deploys', 'rollouts', 'release history']
  },
  { path: 'incidents', label: 'Incidents', aliases: [] },
  {
    path: 'settings',
    label: 'App settings',
    aliases: ['settings', 'general settings', 'app general']
  }
] as const;

const scoutSuggestions = [
  'Checkout errors after payments v2.14.3',
  'Show error traces for payments-service',
  'Logs for the failed checkout',
  'Open the latest deployment',
  'Open the API monitoring dashboard'
] as const;

const rankNavigationMatch = (term: string, labels: readonly string[]) => {
  const query = term.toLowerCase().trim();
  const words = query.split(/\s+/);

  return Math.max(
    0,
    ...labels.map((label, index) => {
      const text = label.toLowerCase();
      if (text === query) return index === 0 ? 100 : 95;
      if (text.startsWith(query)) return 80;
      if (text.includes(query)) return 70;
      if (words.every((word) => text.includes(word))) return 60;
      if (!query.includes(' ') && query.length >= 3) {
        let matched = 0;
        for (const character of text) {
          if (character === query[matched]) matched++;
        }
        if (matched === query.length) return 35;
      }
      return 0;
    })
  );
};

/** The demo shows every page it has. */
const getNavigationPages = () => navigationPages;

export { getNavigationPages, navigationPages, rankNavigationMatch, scoutSuggestions };
