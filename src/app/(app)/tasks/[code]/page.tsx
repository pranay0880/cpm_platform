import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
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
import { CommentForm } from '@/components/tasks/comment-form';
import { Person } from '@/components/tasks/person';
import { UserTag } from '@/components/tasks/user-tag';
import { ROLE_LABELS } from '@/lib/auth/roles';
import type { PersonRef } from '@/lib/services/tasks';
import { EditableField } from '@/components/tasks/editable-field';
import { AddSubtask } from '@/components/tasks/add-subtask';
import { ActivityTabs } from '@/components/tasks/activity-tabs';
import { AttachmentRemove, AttachmentUpload } from '@/components/tasks/attachments';
import { listAttachments, type AttachmentSummary } from '@/lib/services/attachments';
import { canDeleteAttachment } from '@/lib/auth/permissions';
import { formatBytes } from '@/lib/attachments/rules';
import { deleteAttachment, uploadAttachment } from './attachment-actions';
import type { SessionUser } from '@/lib/auth/session';
import { getTaskHistory, type HistoryEntry } from '@/lib/services/task-history';
import { addComment, addSubtask, changeTaskStatus, updateTaskField } from './actions';

export async function generateMetadata({ params }: PageProps<'/tasks/[code]'>): Promise<Metadata> {
  return { title: (await params).code };
}

export default function TaskPage({ params }: PageProps<'/tasks/[code]'>) {
  return (
    <main className="w-full flex-1 bg-white px-6 py-5">
      <Suspense fallback={<p className="text-sm text-zinc-600">Loading task…</p>}>
        <TaskDetailView code={params.then((value) => value.code)} />
      </Suspense>
    </main>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const id = `section-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="mt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={id} className="text-sm font-semibold text-zinc-900">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] items-start gap-2 border-b border-zinc-200 py-2 text-sm">
      <dt className="text-zinc-600">{label}:</dt>
      <dd className="text-zinc-900">{children}</dd>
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
        <li key={item.id} className="flex items-center gap-3 px-3 py-2 text-sm">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-zinc-500">
            <path
              d="M4 1.5h5l3.5 3.5v9.5H4z M9 1.5V5h3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
          <a
            href={`/attachments/${item.id}`}
            target="_blank"
            rel="noopener"
            className="min-w-0 flex-1 truncate text-brand-800 hover:underline"
          >
            {item.name}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <span className="shrink-0 text-zinc-600">{formatBytes(item.size)}</span>
          <span className="hidden shrink-0 text-zinc-600 md:inline">
            <UserTag person={tagOf(item.uploader)} /> ·{' '}
            <time dateTime={item.uploadedAt.toISOString()}>{formatDateTime(item.uploadedAt)}</time>
          </span>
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

async function TaskDetailView({ code }: { code: Promise<string> }) {
  const user = await requireUser();
  const task = await getTaskDetail(decodeURIComponent(await code).toUpperCase());
  if (!task) {
    notFound();
  }
  const editable = canEditTask(user, { assigneeId: task.assignee?.id ?? null });
  const [people, history, attachments] = await Promise.all([
    editable ? listActivePeople() : [],
    getTaskHistory(task.id, task.project.statuses),
    listAttachments(task.id),
  ]);
  const isWorkItem = task.type !== 'epic' && task.type !== 'subtask';
  const save = (field: EditableFieldName) => updateTaskField.bind(null, task.taskCode, field);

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
            <h1 className="text-2xl font-semibold text-zinc-900">{task.title}</h1>
          </EditableField>
        </div>
        <div className="shrink-0">
          {editable ? (
            <StatusMenu
              currentStatus={{ id: task.status.id, name: task.status.name }}
              statuses={task.project.statuses.map((status) => ({ id: status.id, name: status.name }))}
              action={changeTaskStatus.bind(null, task.taskCode)}
            />
          ) : (
            <p className="text-sm text-zinc-700">
              Status: <StatusLozenge name={task.status.name} category={task.status.category} />
              <span className="ml-2 text-zinc-600">
                (only the assignee or a Scrum Master/Manager can edit this task)
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 grid grid-cols-1 gap-x-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          <Section title="Details">
            <dl className="grid grid-cols-1 border-t border-zinc-200 md:grid-cols-2 md:[&>*:nth-child(even)]:border-l md:[&>*:nth-child(even)]:pl-6 md:[&>*:nth-child(odd)]:pr-6">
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
              <Field label="Sprint">{task.sprintName ?? 'Backlog'}</Field>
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

          <Section title="Description">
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

          <Section title="Acceptance criteria">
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
            title={`Attachments (${attachments.length})`}
            action={<AttachmentUpload action={uploadAttachment.bind(null, task.taskCode)} />}
          >
            <AttachmentList taskCode={task.taskCode} items={attachments} user={user} />
          </Section>

          {task.type === 'epic' ? (
            <Section title="Work items in this epic">
              <RelatedTaskList items={task.epicItems} empty="No work items in this epic yet." />
            </Section>
          ) : (
            task.type !== 'subtask' && (
              <Section
                title="Sub-tasks"
                action={editable ? <AddSubtask action={addSubtask.bind(null, task.taskCode)} /> : undefined}
              >
                <RelatedTaskList items={task.subtasks} empty="No sub-tasks." />
              </Section>
            )
          )}

          <Section title="Activity">
            <ActivityTabs
              tabs={[
                {
                  key: 'comments',
                  label: `Comments (${task.comments.length})`,
                  content: (
                    <>
                      <CommentForm action={addComment.bind(null, task.taskCode)} />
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
                              <p className="mt-1 whitespace-pre-wrap text-zinc-900">{comment.body}</p>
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

        <aside aria-label="Task people and dates" className="lg:border-l lg:border-zinc-200 lg:pl-8">
          <Section title="People">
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
                  canEdit={editable}
                >
                  <Person
                    name={task.assignee?.name ?? null}
                    userId={task.assignee?.id}
                    avatar={task.assignee?.avatar}
                  />
                </EditableField>
              </Field>
              <Field label="Reporter">
                <Person name={task.reporter?.name ?? null} userId={task.reporter?.id} avatar={task.reporter?.avatar} />
              </Field>
            </dl>
          </Section>
          <Section title="Dates">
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
