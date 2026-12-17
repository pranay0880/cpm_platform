import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Panel } from '@/components/dashboard/panel';
import { AssignedToMe } from '@/components/dashboard/assigned-to-me';
import { MyProgress } from '@/components/dashboard/my-progress';
import { ScrumMasterPanels } from '@/components/dashboard/scrum-master';
import { ManagerPanels } from '@/components/dashboard/manager';
import { TodayCard } from '@/components/dashboard/today';
import { MasonryGrid } from '@/components/ui/masonry-grid';

export const metadata: Metadata = {
  title: 'Dashboard',
};

function parsePage(value: string | string[] | undefined): number {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export default function DashboardPage({ searchParams }: PageProps<'/'>) {
  const page = searchParams.then((params) => parsePage(params.page));

  return (
    <main className="w-full flex-1 px-6 py-6">
      <h1 className="text-2xl font-semibold text-zinc-900">Dashboard</h1>
      <MasonryGrid className="mt-5">
        <Panel id="today" title="Today">
          <Suspense fallback={<p className="px-5 pb-5 text-sm text-zinc-600">Loading your day…</p>}>
            <TodayCard />
          </Suspense>
        </Panel>

        <Panel id="assigned" title="Assigned to Me">
          <Suspense fallback={<p className="px-4 py-6 text-sm text-zinc-600">Loading your tasks…</p>}>
            <AssignedToMe page={page} />
          </Suspense>
        </Panel>

        <Suspense fallback={null}>
          <ScrumMasterPanels />
        </Suspense>

        <Suspense fallback={null}>
          <ManagerPanels />
        </Suspense>

        <Suspense fallback={<p className="text-sm text-zinc-600">Loading your progress…</p>}>
          <MyProgress />
        </Suspense>
      </MasonryGrid>
    </main>
  );
}
