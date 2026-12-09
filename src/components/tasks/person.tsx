import { Avatar } from '@/components/people/avatar';

/** Avatar plus name; "Unassigned" when nobody is set. */
export function Person({ name, userId, avatar }: { name: string | null; userId?: string; avatar?: string | null }) {
  if (!name) {
    return <span className="text-zinc-600">Unassigned</span>;
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Avatar userId={userId ?? ''} name={name} avatar={userId ? avatar : null} />
      {name}
    </span>
  );
}
