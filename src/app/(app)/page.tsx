import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Panel } from '@/components/dashboard/panel';
import { AssignedToMe } from '@/components/dashboard/assigned-to-me';
import { MyProgress } from '@/components/dashboard/my-progress';
import { ScrumMasterPanels } from '@/components/dashboard/scrum-master';
import { ManagerPanels } from '@/components/dashboard/manager';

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
      <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel id="introduction" title="Introduction">
          <div className="space-y-2 px-4 py-5 text-sm text-zinc-800">
            <p className="font-medium text-zinc-900">Welcome to AAPMOR Project Hub</p>
            <p>
              Every project is visible to everyone. You can update the tasks assigned to you, and anyone can move a task
              between the backlog and a sprint. Your role decides what else you can change.
            </p>
          </div>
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
      </div>
    </main>
  );
}
