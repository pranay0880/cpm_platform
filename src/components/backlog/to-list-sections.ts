import { formatDate } from '@/lib/format';
import type { ProjectBacklog } from '@/lib/services/backlog';
import type { BacklogListSection } from './backlog-list';

const STATE_LABELS = { active: 'Active', planned: 'Planned', closed: 'Closed', backlog: '' } as const;

/** Server data → the plain props BacklogList takes (dates formatted, statuses trimmed). */
export function toListSections(backlog: ProjectBacklog): BacklogListSection[] {
  return backlog.sections.map((section) => {
    const dates =
      section.startDate && section.endDate ? `${formatDate(section.startDate)} – ${formatDate(section.endDate)}` : '';
    return {
      id: section.sprintId ?? 'backlog',
      name: section.name,
      meta: [STATE_LABELS[section.state], dates].filter(Boolean).join(' · '),
      goal: section.goal,
      points: section.points,
      rows: section.rows.map((row) => ({
        ...row,
        status: row.status ? { name: row.status.name, category: row.status.category } : null,
      })),
    };
  });
}
