import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { ScreenScaffold } from '@/src/ui/components/index';

export function SettingsScaffold({
  title,
  subtitle,
  children,
  right,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  const router = useRouter();
  return (
    <ScreenScaffold title={title} subtitle={subtitle} onBack={() => router.back()} right={right}>
      {children}
    </ScreenScaffold>
  );
}
