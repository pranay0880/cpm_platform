import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/app-header';

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-zinc-100">
      <AppHeader />
      {children}
    </div>
  );
}
