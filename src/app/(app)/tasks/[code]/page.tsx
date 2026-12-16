import { Suspense } from 'react';
import type { Metadata } from 'next';
import { TaskDetail } from '@/components/tasks/task-detail';

export async function generateMetadata({ params }: PageProps<'/tasks/[code]'>): Promise<Metadata> {
  return { title: (await params).code };
}

export default function TaskPage({ params }: PageProps<'/tasks/[code]'>) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-5 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading task…</p>}>
        <TaskDetail code={params.then((value) => value.code)} variant="page" />
      </Suspense>
    </main>
  );
}
