import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/dal';

/** /profile → the signed-in person's own profile page. */
export default function MyProfilePage() {
  return (
    <Suspense fallback={null}>
      <GoToMyProfile />
    </Suspense>
  );
}

async function GoToMyProfile(): Promise<null> {
  const user = await requireUser();
  redirect(`/people/${user.id}`);
}
