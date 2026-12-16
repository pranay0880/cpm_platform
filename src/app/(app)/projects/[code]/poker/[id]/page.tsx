import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth/dal';
import { getPokerView } from '@/lib/services/poker';
import { ProjectTabs } from '@/components/projects/project-tabs';
import { PokerRoom } from '@/components/poker/poker-room';

type Props = PageProps<'/projects/[code]/poker/[id]'>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Planning poker' };
}

export default function PokerSessionPage({ params }: Props) {
  return (
    <main className="card mx-4 mb-6 flex-1 px-6 py-6 sm:mx-6 sm:px-8">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading session…</p>}>
        <PokerSession params={params} />
      </Suspense>
    </main>
  );
}

async function PokerSession({ params }: { params: Props['params'] }) {
  const user = await requireUser();
  const { code, id } = await params;
  const projectCode = decodeURIComponent(code);
  const view = await getPokerView(id, user.id);
  if (!view || view.project.projectCode !== projectCode) {
    notFound();
  }
  return (
    <>
      <p className="text-sm text-zinc-700">{view.project.name}</p>
      <ProjectTabs projectCode={projectCode} active="poker" />
      <div className="mt-5">
        <PokerRoom view={view} />
      </div>
    </>
  );
}
