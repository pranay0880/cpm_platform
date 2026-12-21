import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/dal';
import { canEditTask } from '@/lib/auth/permissions';
import { getTaskDetail, type RelatedTask } from '@/lib/services/tasks';
import { listActivePeople } from '@/lib/services/create-options';
import { formatDateTime } from '@/lib/format';
import { PRIORITY_LABELS, TASK_PRIORITIES, TASK_TYPE_LABELS } from '@/lib/tasks/constants';
import { SWITCHABLE_TYPES, type EditableField as EditableFieldName } from '@/lib/tasks/editable';
import { PriorityIcon, TaskTypeIcon } from '@/components/tasks/task-icons';
import { StatusLozenge } from '@/components/tasks/status-lozenge';
import { StatusMenu } from '@/components/tasks/status-menu';
import { CommentForm, type SuggestedPerson } from '@/components/tasks/comment-form';
import { CommentBody } from '@/components/tasks/comment-body';
import { Person } from '@/components/tasks/person';
import { UserTag } from '@/components/tasks/user-tag';
import { ROLE_LABELS } from '@/lib/auth/roles';
import type { PersonRef } from '@/lib/services/tasks';
import { EditableField } from '@/components/tasks/editable-field';
import { AddSubtask } from '@/components/tasks/add-subtask';
import { ActivityTabs } from '@/components/tasks/activity-tabs';
import { AttachmentRemove, AttachmentUpload } from '@/components/tasks/attachments';
import { FileTypeIcon, fileTypeName } from '@/components/tasks/file-type-icon';
import { listAttachments, type AttachmentSummary } from '@/lib/services/attachments';
import {
  canAssignTask,
  canDecideApproval,
  canDeleteAttachment,
  canMoveTaskBetweenBacklogAndSprint,
  canMoveToDone,
  canReopen,
  DONE_LOCKED_MESSAGE,
  OWN_APPROVAL_MESSAGE,
  REOPEN_LOCKED_MESSAGE,
  runsProject,
} from '@/lib/auth/permissions';
import { AWAITING_APPROVAL_MESSAGE } from '@/lib/tasks/approval';
import { ApprovalDecisionForm } from '@/components/tasks/approval-panel';
import { BlockerPanel } from '@/components/tasks/blocker-panel';
import { getCreditSettings, isBlockerOverdue } from '@/lib/services/credits';
import type { TaskApprovalView } from '@/lib/services/tasks';
import { AssignToMe } from '@/components/tasks/assign-to-me';
import { changeTaskSprint } from '@/app/(app)/projects/[code]/backlog/actions';
import { formatBytes } from '@/lib/attachments/rules';
import { dueDateInputValue, formatDueDate } from '@/lib/tasks/due-date';
import { describeLeave, leaveOn } from '@/lib/services/leave';
import { deleteAttachment, uploadAttachment } from '@/app/(app)/tasks/[code]/attachment-actions';
import type { SessionUser } from '@/lib/auth/session';
import { getTaskHistory, type HistoryEntry } from '@/lib/services/task-history';
import {
  addComment,
  addSubtask,
  changeTaskStatus,
  decideTaskApproval,
  markBlocked,
  resolveBlocker,
  updateTaskField,
} from '@/app/(app)/tasks/[code]/actions';

function Section({
  title,
  action,
  level,
  children,
}: {
  title: string;
  action?: ReactNode;
  /** 2 on the ticket page, 3 in the board's side panel (under its h2). */
  level: 2 | 3;
  children: ReactNode;
}) {
  const Heading = level === 3 ? 'h3' : 'h2';
  const id = `section-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="mt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <Heading id={id} className="text-sm font-semibold text-zinc-900">
          {title}
        </Heading>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-start gap-2 border-b border-zinc-200 py-2 text-sm">
      <dt className="text-zinc-600">{label}:</dt>
      <dd className="min-w-0 break-words text-zinc-900">{children}</dd>
    </div>
  );
}

function RelatedTaskList({ items, empty }: { items: RelatedTask[]; empty: string }) {
  if (items.length === 0) {
    return <p className="text-sm text-zinc-600">{empty}</p>;
  }
  return (
    <ol className="divide-y divide-zinc-200 border-y border-zinc-200 text-sm">
      {items.map((item, index) => (
        <li key={item.taskCode} className="flex items-center gap-3 py-2">
          <span className="w-5 text-zinc-600">{index + 1}.</span>
          <TaskTypeIcon type={item.type} />
          <Link href={`/tasks/${item.taskCode}`} className="w-20 shrink-0 text-brand-800 hover:underline">
            {item.taskCode}
          </Link>
          <span className="flex-1 text-zinc-900">{item.title}</span>
          {item.status && <StatusLozenge name={item.status.name} category={item.status.category} />}
          <span className="w-40 text-zinc-800">{item.assigneeName ?? 'Unassigned'}</span>
        </li>
      ))}
    </ol>
  );
}

function LongText({ text, empty }: { text: string; empty: string }) {
  const box = 'rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm';
  return text ? (
    <p className={`${box} whitespace-pre-wrap text-zinc-900`}>{text}</p>
  ) : (
    <p className={`${box} text-zinc-600`}>{empty}</p>
  );
}

/** Props for the clickable user tag; the role becomes a readable label. */
function tagOf(person: PersonRef | null) {
  return person
    ? {
        id: person.id,
        name: person.name,
        email: person.email,
        roleLabel: person.role ? ROLE_LABELS[person.role] : undefined,
        avatar: person.avatar ?? null,
      }
    : null;
}

/** Offered as soon as "@" is typed: you, the reporter and the assignee, once each ("You · Assignee"). */
function suggestedPeople(user: SessionUser, reporter: PersonRef | null, assignee: PersonRef | null): SuggestedPerson[] {
  const byId = new Map<string, SuggestedPerson>();
  const add = (person: { id: string; name: string; avatar?: string | null } | null, hint: string) => {
    if (!person) {
      return;
    }
    const existing = byId.get(person.id);
    if (existing) {
      existing.hint = `${existing.hint} · ${hint}`;
    } else {
      byId.set(person.id, { id: person.id, name: person.name, avatar: person.avatar ?? null, jobTitle: null, hint });
    }
  };
  add(user, 'You');
  add(reporter, 'Reporter');
  add(assignee, 'Assignee');
  return [...byId.values()];
}

function AttachmentList({
  taskCode,
  items,
  user,
}: {
  taskCode: string;
  items: AttachmentSummary[];
  user: SessionUser;
}) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-zinc-600">No attachments. Use “Attach file” to add screenshots, logs or documents.</p>
    );
  }
  return (
    <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
          <FileTypeIcon fileName={item.name} />
          <div className="min-w-0 flex-1">
            <a
              href={`/attachments/${item.id}`}
              target="_blank"
              rel="noopener"
              title={item.name}
              className="block truncate font-medium text-brand-800 hover:underline"
            >
              {item.name}
              <span className="sr-only"> ({fileTypeName(item.name)}, opens in a new tab)</span>
            </a>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-600">
              <span className="tabular-nums">{formatBytes(item.size)}</span>
              <span aria-hidden="true">·</span>
              <UserTag person={tagOf(item.uploader)} />
              <span aria-hidden="true">·</span>
              <time dateTime={item.uploadedAt.toISOString()}>{formatDateTime(item.uploadedAt)}</time>
            </p>
          </div>
          {canDeleteAttachment(user, { uploaderId: item.uploader?.id ?? '' }) && (
            <AttachmentRemove action={deleteAttachment.bind(null, taskCode, item.id)} name={item.name} />
          )}
        </li>
      ))}
    </ul>
  );
}

function HistoryList({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-zinc-600">No changes recorded yet.</p>;
  }
  return (
    <ol className="divide-y divide-zinc-200">
      {entries.map((entry) => (
        <li key={entry.id} className="py-3 text-sm">
          <p className="text-zinc-700">
            <UserTag person={tagOf(entry.actor)} /> {entry.summary} ·{' '}
            <time dateTime={entry.at.toISOString()}>{formatDateTime(entry.at)}</time>
          </p>
          {entry.from !== undefined && entry.to !== undefined && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-zinc-900">
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 line-through decoration-zinc-400">{entry.from}</span>
              <span aria-hidden="true">→</span>
              <span className="sr-only">to</span>
              <span className="rounded bg-brand-50 px-1.5 py-0.5">{entry.to}</span>
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * The approval step (§4.2): while waiting, who asked and since when, with Approve / Reject for people who may decide;
 * afterwards, the latest decision and its comment.
 */
function ApprovalSection({
  approval,
  canDecide,
  isApprover,
  approveAction,
  rejectAction,
}: {
  approval: TaskApprovalView;
  canDecide: boolean;
  isApprover: boolean;
  approveAction: Parameters<typeof ApprovalDecisionForm>[0]['approveAction'];
  rejectAction: Parameters<typeof ApprovalDecisionForm>[0]['rejectAction'];
}) {
  if (approval.awaiting) {
    return (
      <section
        aria-label="Approval"
        className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
      >
        <p>
          <span className="font-semibold">Waiting for approval</span>
          {approval.requestedBy ? ` · sent by ${approval.requestedBy.name}` : ''}
          {approval.requestedAt ? ` on ${formatDateTime(approval.requestedAt)}` : ''}.
        </p>
        <p className="mt-0.5 text-xs">
          A Manager or the project’s Scrum Master approves it
          {approval.approveTo ? ` (it then moves to ${approval.approveTo})` : ''} or rejects it back to{' '}
          {approval.rejectTo}. Until then its status can’t be changed.
        </p>
        {canDecide ? (
          <ApprovalDecisionForm
            approveTo={approval.approveTo}
            rejectTo={approval.rejectTo}
            approveAction={approveAction}
            rejectAction={rejectAction}
          />
        ) : isApprover ? (
          <p className="mt-2 text-xs font-medium">{OWN_APPROVAL_MESSAGE}</p>
        ) : null}
      </section>
    );
  }
  const decision = approval.lastDecision;
  if (!decision) {
    return null;
  }
  const approved = decision.state === 'approved';
  return (
    <section
      aria-label="Approval"
      className={`mt-4 rounded-md px-4 py-3 text-sm ${approved ? 'bg-green-50 text-green-950' : 'bg-red-50 text-red-950'}`}
    >
      <p>
        <span className="font-semibold">{approved ? 'Approved' : 'Rejected'}</span> in {decision.statusName}
        {decision.by ? ` by ${decision.by.name}` : ''} on {formatDateTime(decision.at)}.
      </p>
      {decision.comment && <p className="mt-1 whitespace-pre-line">“{decision.comment}”</p>}
    </section>
  );
}

/**
 * Everything about one ticket, editable where the user may edit. `page` is the full ticket page;
 * `panel` is the narrower, single-column version in the board's side panel.
 */
export async function TaskDetail({ code, variant }: { code: Promise<string>; variant: 'page' | 'panel' }) {
  const user = await requireUser();
  const task = await getTaskDetail(decodeURIComponent(await code).toUpperCase());
  const panel = variant === 'panel';
  if (!task) {
    if (panel) {
      return <p className="text-sm text-zinc-700">This ticket no longer exists.</p>;
    }
    notFound();
  }
  const sectionLevel = panel ? 3 : 2;
  const Title = panel ? 'h2' : 'h1';
  const editable = canEditTask(user, { assigneeId: task.assignee?.id ?? null });
  // Warn when the ticket is due on a day its assignee is on leave (leave is entered on the calendar).
  const dueLeave = task.dueDate && task.assignee ? await leaveOn(task.assignee.id, task.dueDate) : null;
  const [people, history, attachments, creditSettings] = await Promise.all([
    // Everyone may set the assignee (canAssignTask), so everyone needs the people list.
    editable || canAssignTask() ? listActivePeople() : [],
    getTaskHistory(task.id, task.project.statuses),
    listAttachments(task.id),
    getCreditSettings(),
  ]);
  const slaHours = creditSettings.blockerSlaHours;
  const blockedOverdue = task.blocked ? isBlockerOverdue(task.blocked.since, slaHours) : false;
  const isWorkItem = task.type !== 'epic' && task.type !== 'subtask';
  const mentionSuggestions = suggestedPeople(user, task.reporter, task.assignee);
  const save = (field: EditableFieldName) => updateTaskField.bind(null, task.taskCode, field);
  // Done and the user may not reopen it: every other status is locked (§2.1).
  const reopenLocked = task.status.category === 'done' && !canReopen(user, task, task.project);

  return (
    <article>
      <nav aria-label="Breadcrumb" className="text-sm text-zinc-700">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href={`/projects/${task.project.projectCode}`} className="text-brand-800 hover:underline">
              {task.project.name}
            </Link>
          </li>
          {task.parent && (
            <li>
              <span aria-hidden="true">/ </span>
              <Link href={`/tasks/${task.parent.taskCode}`} className="text-brand-800 hover:underline">
                {task.parent.taskCode}
              </Link>
            </li>
          )}
          <li>
            <span aria-hidden="true">/ </span>
            <span aria-current="page">{task.taskCode}</span>
          </li>
        </ol>
      </nav>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <EditableField
            label="summary"
            value={task.title}
            control={{ kind: 'text', maxLength: 200 }}
            action={save('title')}
            canEdit={editable}
          >
            <Title
              id={panel ? 'task-panel-title' : undefined}
              className={`${panel ? 'text-xl' : 'text-2xl'} font-semibold text-zinc-900`}
            >
              {task.title}
            </Title>
          </EditableField>
        </div>
        <div className="shrink-0">
          {editable ? (
            <StatusMenu
              currentStatus={{ id: task.status.id, name: task.status.name }}
              statuses={task.project.statuses.map((status) => ({
                id: status.id,
                name: status.name,
                locked:
                  Boolean(task.approval?.awaiting) ||
                  reopenLocked ||
                  (status.category === 'done' && !canMoveToDone(user, task, task.project)),
              }))}
              action={changeTaskStatus.bind(null, task.taskCode)}
              lockedReason={
                task.approval?.awaiting
                  ? AWAITING_APPROVAL_MESSAGE
                  : reopenLocked
                    ? REOPEN_LOCKED_MESSAGE
                    : DONE_LOCKED_MESSAGE
              }
            />
          ) : (
            <p className="text-sm text-zinc-700">
              Status: <StatusLozenge name={task.status.name} category={task.status.category} />
              <span className="ml-2 text-zinc-600">
                (anyone can change the assignee; other fields are for the assignee or a Scrum Master/Manager)
              </span>
            </p>
          )}
        </div>
      </div>

      {task.approval && (
        <ApprovalSection
          approval={task.approval}
          canDecide={canDecideApproval(
            user,
            task.project,
            task.approval.requestedBy ? { requestedBy: task.approval.requestedBy.id } : null,
          )}
          isApprover={runsProject(user, task.project)}
          approveAction={decideTaskApproval.bind(null, task.taskCode, 'approve')}
          rejectAction={decideTaskApproval.bind(null, task.taskCode, 'reject')}
        />
      )}

      {task.type !== 'epic' && (task.blocked || task.status.category !== 'done') && (
        <BlockerPanel
          blocked={
            task.blocked
              ? {
                  reason: task.blocked.reason,
                  byName: task.blocked.by?.name ?? null,
                  since: formatDateTime(task.blocked.since),
                  overdue: blockedOverdue,
                }
              : null
          }
          slaHours={slaHours}
          blockAction={markBlocked.bind(null, task.taskCode)}
          resolveAction={resolveBlocker.bind(null, task.taskCode)}
        />
      )}

      <div className={`mt-2 grid grid-cols-1 gap-x-10 ${panel ? '' : 'lg:grid-cols-[minmax(0,1fr)_20rem]'}`}>
        <div className="@container min-w-0">
          <Section level={sectionLevel} title="Details">
            <dl
              className={`grid grid-cols-1 border-t border-zinc-200 ${
                panel
                  ? ''
                  : // Two columns only when this column itself is wide enough (not the screen), so values never get squeezed.
                    '@3xl:grid-cols-2 @3xl:[&>*:nth-child(even)]:border-l @3xl:[&>*:nth-child(even)]:pl-6 @3xl:[&>*:nth-child(odd)]:pr-6'
              }`}
            >
              <Field label="Type">
                <EditableField
                  label="type"
                  value={task.type}
                  control={{
                    kind: 'select',
                    options: SWITCHABLE_TYPES.map((type) => ({ value: type, label: TASK_TYPE_LABELS[type] })),
                  }}
                  action={save('type')}
                  canEdit={editable && isWorkItem}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <TaskTypeIcon type={task.type} decorative />
                    {TASK_TYPE_LABELS[task.type]}
                  </span>
                </EditableField>
              </Field>
              <Field label="Status">
                <StatusLozenge name={task.status.name} category={task.status.category} />
              </Field>
              <Field label="Priority">
                <EditableField
                  label="priority"
                  value={task.priority}
                  control={{
                    kind: 'select',
                    options: TASK_PRIORITIES.map((priority) => ({ value: priority, label: PRIORITY_LABELS[priority] })),
                  }}
                  action={save('priority')}
                  canEdit={editable}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <PriorityIcon priority={task.priority} decorative />
                    {PRIORITY_LABELS[task.priority]}
                  </span>
                </EditableField>
              </Field>
              <Field label="Due date">
                <EditableField
                  label="due date"
                  value={dueDateInputValue(task.dueDate)}
                  control={{ kind: 'date' }}
                  hint="Leave empty for no due date. The assignee is reminded the day before and when it’s overdue."
                  action={save('dueDate')}
                  canEdit={editable}
                >
                  {task.dueDate ? formatDueDate(task.dueDate) : 'None'}
                </EditableField>
                {dueLeave && task.assignee && (
                  <p className="mt-1 flex gap-1 text-xs text-amber-900">
                    <span aria-hidden="true" className="font-semibold">
                      ⚠
                    </span>
                    <span>
                      {task.assignee.name} is on leave that day ({describeLeave(dueLeave)}
                      {dueLeave.start.getTime() === dueLeave.end.getTime()
                        ? ''
                        : `, ${formatDueDate(dueLeave.start)} – ${formatDueDate(dueLeave.end)}`}
                      ).{' '}
                      <a href={`/calendar?month=${task.dueDate!.toISOString().slice(0, 7)}`} className="underline">
                        See calendar
                      </a>
                    </span>
                  </p>
                )}
              </Field>
              <Field label="Sprint">
                {isWorkItem && task.sprintState !== 'closed' ? (
                  <EditableField
                    label="sprint"
                    value={task.sprintId ?? 'backlog'}
                    control={{
                      kind: 'select',
                      options: [
                        { value: 'backlog', label: 'Backlog' },
                        ...task.sprintOptions.map((sprint) => ({
                          value: sprint.id,
                          label: `${sprint.name} (${sprint.state === 'active' ? 'active' : 'planned'})`,
                        })),
                      ],
                    }}
                    hint="Its sub-tasks move with it. A sprint also sets the release; the backlog clears it."
                    action={changeTaskSprint.bind(null, task.taskCode)}
                    canEdit={canMoveTaskBetweenBacklogAndSprint()}
                  >
                    {task.sprintName ?? 'Backlog'}
                  </EditableField>
                ) : task.sprintState === 'closed' ? (
                  <span>
                    {task.sprintName} <span className="text-zinc-600">(closed)</span>
                  </span>
                ) : task.type === 'subtask' ? (
                  <span>
                    {task.sprintName ?? 'Backlog'} <span className="text-zinc-600">(moves with its parent)</span>
                  </span>
                ) : (
                  (task.sprintName ?? 'Not in sprints')
                )}
              </Field>
              {task.type !== 'epic' && (
                <Field label="Story points">
                  <EditableField
                    label="story points"
                    value={task.storyPoints === null ? '' : String(task.storyPoints)}
                    control={{ kind: 'number' }}
                    hint="Leave empty if not estimated."
                    action={save('storyPoints')}
                    canEdit={editable}
                  >
                    {task.storyPoints ?? 'None'}
                  </EditableField>
                </Field>
              )}
              <Field label="Labels">
                <EditableField
                  label="labels"
                  value={task.labels.join(', ')}
                  control={{ kind: 'text', maxLength: 400 }}
                  hint="Separate labels with commas."
                  action={save('labels')}
                  canEdit={editable}
                >
                  {task.labels.length ? task.labels.join(', ') : 'None'}
                </EditableField>
              </Field>
              {isWorkItem && (
                <Field label="Epic">
                  <EditableField
                    label="epic"
                    value={task.epic?.id ?? ''}
                    control={{
                      kind: 'select',
                      options: [
                        { value: '', label: 'None' },
                        ...task.epicOptions.map((epic) => ({
                          value: epic.id,
                          label: `${epic.taskCode} ${epic.title}`,
                        })),
                      ],
                    }}
                    action={save('epicId')}
                    canEdit={editable}
                  >
                    {task.epic ? (
                      <Link href={`/tasks/${task.epic.taskCode}`} className="text-brand-800 hover:underline">
                        {task.epic.taskCode} {task.epic.title}
                      </Link>
                    ) : (
                      'None'
                    )}
                  </EditableField>
                </Field>
              )}
            </dl>
          </Section>

          <Section level={sectionLevel} title="Description">
            <EditableField
              label="description"
              value={task.description}
              control={{ kind: 'textarea', rows: 6 }}
              action={save('description')}
              canEdit={editable}
            >
              <LongText text={task.description} empty="No description." />
            </EditableField>
          </Section>

          <Section level={sectionLevel} title="Acceptance criteria">
            <EditableField
              label="acceptance criteria"
              value={task.acceptanceCriteria}
              control={{ kind: 'textarea', rows: 6 }}
              hint="One condition per line, e.g. “Given … when … then …”."
              action={save('acceptanceCriteria')}
              canEdit={editable}
            >
              <LongText text={task.acceptanceCriteria} empty="No acceptance criteria yet." />
            </EditableField>
          </Section>

          <Section
            level={sectionLevel}
            title={`Attachments (${attachments.length})`}
            action={<AttachmentUpload action={uploadAttachment.bind(null, task.taskCode)} />}
          >
            <AttachmentList taskCode={task.taskCode} items={attachments} user={user} />
          </Section>

          {task.type === 'epic' ? (
            <Section level={sectionLevel} title="Work items in this epic">
              <RelatedTaskList items={task.epicItems} empty="No work items in this epic yet." />
            </Section>
          ) : (
            task.type !== 'subtask' && (
              <Section
                level={sectionLevel}
                title="Sub-tasks"
                action={editable ? <AddSubtask action={addSubtask.bind(null, task.taskCode)} /> : undefined}
              >
                <RelatedTaskList items={task.subtasks} empty="No sub-tasks." />
              </Section>
            )
          )}

          <Section level={sectionLevel} title="Activity">
            <ActivityTabs
              tabs={[
                {
                  key: 'comments',
                  label: `Comments (${task.comments.length})`,
                  content: (
                    <>
                      <CommentForm action={addComment.bind(null, task.taskCode)} suggested={mentionSuggestions} />
                      {task.comments.length === 0 ? (
                        <p className="mt-4 text-sm text-zinc-600">No comments yet.</p>
                      ) : (
                        <ul className="mt-4 divide-y divide-zinc-200">
                          {task.comments.map((comment) => (
                            <li key={comment.id} className="py-3 text-sm">
                              <p className="text-zinc-700">
                                <UserTag person={tagOf(comment.author)} /> added a comment ·{' '}
                                <time dateTime={comment.createdAt.toISOString()}>
                                  {formatDateTime(comment.createdAt)}
                                </time>
                              </p>
                              <CommentBody body={comment.body} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  ),
                },
                {
                  key: 'history',
                  label: 'History',
                  content: <HistoryList entries={history} />,
                },
              ]}
            />
          </Section>
        </div>

        <aside aria-label="Task people and dates" className={panel ? '' : 'lg:border-l lg:border-zinc-200 lg:pl-8'}>
          <Section level={sectionLevel} title="People">
            <dl className="border-t border-zinc-200">
              <Field label="Assignee">
                <EditableField
                  label="assignee"
                  value={task.assignee?.id ?? ''}
                  control={{
                    kind: 'select',
                    options: [
                      { value: '', label: 'Unassigned' },
                      ...people.map((person) => ({ value: person.id, label: person.name })),
                    ],
                  }}
                  action={save('assigneeId')}
                  canEdit={canAssignTask()}
                >
                  <Person
                    name={task.assignee?.name ?? null}
                    userId={task.assignee?.id}
                    avatar={task.assignee?.avatar}
                  />
                </EditableField>
                {canAssignTask() && task.assignee?.id !== user.id && (
                  <AssignToMe action={save('assigneeId')} userId={user.id} />
                )}
              </Field>
              <Field label="Reporter">
                <Person name={task.reporter?.name ?? null} userId={task.reporter?.id} avatar={task.reporter?.avatar} />
              </Field>
            </dl>
          </Section>
          <Section level={sectionLevel} title="Dates">
            <dl className="border-t border-zinc-200">
              <Field label="Created">
                <time dateTime={task.createdAt.toISOString()}>{formatDateTime(task.createdAt)}</time>
              </Field>
              <Field label="Updated">
                <time dateTime={task.updatedAt.toISOString()}>{formatDateTime(task.updatedAt)}</time>
              </Field>
            </dl>
          </Section>
        </aside>
      </div>
    </article>
  );
}
