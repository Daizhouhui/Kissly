import type { Ionicons } from '@expo/vector-icons';
import type { AppKey } from '@/src/app/i18n/i18nFacade';

export type TabName = 'index' | 'podcast' | 'learning' | 'me';

export type TabItem = {
  name: TabName;
  route: '/' | '/podcast' | '/learning' | '/me';
  labelKey: AppKey;
  icon: keyof typeof Ionicons.glyphMap;
  iconFocused: keyof typeof Ionicons.glyphMap;
};

export const TAB_ITEMS: ReadonlyArray<TabItem> = [
  {
    name: 'index',
    route: '/',
    labelKey: 'tab.video',
    icon: 'play-circle-outline',
    iconFocused: 'play-circle',
  },
  {
    name: 'podcast',
    route: '/podcast',
    labelKey: 'tab.podcast',
    icon: 'mic-outline',
    iconFocused: 'mic',
  },
  {
    name: 'learning',
    route: '/learning',
    labelKey: 'tab.learning',
    icon: 'school-outline',
    iconFocused: 'school',
  },
  {
    name: 'me',
    route: '/me',
    labelKey: 'tab.me',
    icon: 'person-outline',
    iconFocused: 'person',
  },
];

export function tabItemFor(name: string): TabItem | undefined {
  return TAB_ITEMS.find((item) => item.name === name);
}
