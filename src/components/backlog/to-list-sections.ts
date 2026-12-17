import { createElement } from 'react';
import { formatDate } from '@/lib/format';
import type { ProjectBacklog } from '@/lib/services/backlog';
import { isReviewStatus } from '@/lib/sprints/review';
import type { BacklogListSection } from './backlog-list';
import { CompleteSprintButton, StartSprintButton } from './sprint-actions';

const STATE_LABELS = { active: 'Active', planned: 'Planned', closed: 'Closed', backlog: '' } as const;

/** Stored sprint dates are UTC midnight: yyyy-mm-dd for <input type="date">. */
const isoDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/**
 * Server data → the plain props BacklogList takes (dates formatted, statuses trimmed).
 * With `canManageSprints`, sprint headers get Start / Complete buttons.
 */
export function toListSections(backlog: ProjectBacklog, canManageSprints = false): BacklogListSection[] {
  const projectCode = backlog.project.projectCode;
  const active = backlog.sections.find((section) => section.state === 'active');
  const planned = backlog.sections.filter((section) => section.state === 'planned');

  return backlog.sections.map((section) => {
    const dates =
      section.startDate && section.endDate ? `${formatDate(section.startDate)} – ${formatDate(section.endDate)}` : '';
    let actions = null;
    if (canManageSprints && section.sprintId && section.state === 'planned') {
      actions = createElement(StartSprintButton, {
        projectCode,
        sprintId: section.sprintId,
        sprintName: section.name,
        itemCount: section.rows.length,
        points: section.points,
        startDate: isoDay(section.startDate),
        endDate: isoDay(section.endDate),
        goal: section.goal,
        blockedBy: active?.name ?? null,
      });
    } else if (canManageSprints && section.sprintId && section.state === 'active') {
      const done = section.rows.filter((row) => row.status?.category === 'done').length;
      actions = createElement(CompleteSprintButton, {
        projectCode,
        sprintId: section.sprintId,
        sprintName: section.name,
        goal: section.goal,
        doneCount: done,
        openCount: section.rows.length - done,
        reviewCodes: section.rows.filter((row) => row.status && isReviewStatus(row.status)).map((row) => row.taskCode),
        targets: planned.map((item) => ({ id: item.sprintId ?? '', name: item.name })),
        nextSprintName: section.nextSprintName,
      });
    }
    return {
      id: section.sprintId ?? 'backlog',
      name: section.name,
      state: section.state,
      dates,
      meta: [STATE_LABELS[section.state], dates].filter(Boolean).join(' · '),
      goal: section.goal,
      points: section.points,
      actions,
      rows: section.rows.map((row) => ({
        ...row,
        status: row.status ? { name: row.status.name, category: row.status.category } : null,
      })),
    };
  });
}
