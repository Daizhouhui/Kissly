import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { asHref } from '@/src/app/nav/routes';
import { registerNotificationNavigator } from './notificationNavigation';

function pathnameOf(href: string): string {
  const withoutQuery = href.split('?')[0] ?? '/';
  const stripped = withoutQuery.replace(/\/+$/, '');
  return stripped || '/';
}

export function NotificationNavigationBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const routerRef = useRef(router);
  pathnameRef.current = pathname;
  routerRef.current = router;

  useEffect(() => {
    return registerNotificationNavigator((href) => {
      const currentPath = pathnameOf(pathnameRef.current || '/');
      if (!href.includes('?') && pathnameOf(href) === currentPath) return;
      routerRef.current.replace(asHref(href));
    });
  }, []);

  return null;
}
