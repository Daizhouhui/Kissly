import { defaultTabRoute, shouldRedirectDefaultTab } from './defaultTab';
import { TAB_ITEMS, tabItemFor } from './tabConfig';

describe('defaultTab', () => {
  it('maps non-video tabs to routes', () => {
    expect(defaultTabRoute('podcast')).toBe('/podcast');
    expect(defaultTabRoute('learning')).toBe('/learning');
    expect(defaultTabRoute('video')).toBeNull();
  });

  it('only redirects for non-video tabs', () => {
    expect(shouldRedirectDefaultTab('video')).toBe(false);
    expect(shouldRedirectDefaultTab('podcast')).toBe(true);
    expect(shouldRedirectDefaultTab('learning')).toBe(true);
  });
});

describe('tabConfig', () => {
  it('keeps the fixed four-tab order', () => {
    expect(TAB_ITEMS.map((item) => item.name)).toEqual(['index', 'podcast', 'learning', 'me']);
  });

  it('looks up tab items by name', () => {
    expect(tabItemFor('me')?.route).toBe('/me');
    expect(tabItemFor('missing')).toBeUndefined();
  });
});
