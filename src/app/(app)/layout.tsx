import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-header';

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
