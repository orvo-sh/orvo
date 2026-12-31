import { IconHome } from '@tabler/icons-svelte';
// A relative path keeps this import out of the vite alias that points
// `./app-sidebar-navigation-groups` at this file.
import { generateAppNavigationGroups as generateProductionGroups } from '../../../../apps/app/src/routes/(dashboard)/a/[app_id]/_components/app-sidebar/app-sidebar-navigation-groups';

const homePreview = new URLSearchParams(window.location.search).get('scene') === 'home-preview';

// Only ?scene=home-preview changes: Overview becomes Home, Scout is folded in.
const generateAppNavigationGroups: typeof generateProductionGroups = (...args) => {
  const groups = generateProductionGroups(...args);
  if (!homePreview) return groups;

  return groups.map((group) => ({
    ...group,
    items: group.items.flatMap((item) => {
      if (item.label === 'Scout') return [];
      if (item.label === 'Overview') {
        return [{ ...item, label: 'Home', icon: IconHome }];
      }
      return [item];
    })
  }));
};

export { generateAppNavigationGroups };
