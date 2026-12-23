'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { importTickets, type ImportResult } from '@/app/(app)/create/import/actions';
import { formatBytes } from '@/lib/attachments/rules';
import { IMPORT_COLUMNS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@/lib/import/columns';

const PRIMARY =
  'inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
const SECONDARY =
  'inline-flex items-center justify-center gap-2 rounded-full border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';
const STEP =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-800';

const tickets = (count: number) => `${count} ${count === 1 ? 'ticket' : 'tickets'}`;

/** Download the sample, choose the filled-in file, look over the check, then import. */
export function ImportForm({
  projects,
  initialProject,
}: {
  projects: { projectCode: string; name: string }[];
  initialProject: string;
}) {
  const [projectCode, setProjectCode] = useState(initialProject);
  // The bytes are kept from when the file was chosen, so what gets imported is exactly what was checked.
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const [importing, setImporting] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const send = (target: File, project: string, confirm: boolean) => {
    setImporting(confirm);
    startTransition(async () => {
      const body = new FormData();
      body.set('file', target);
      body.set('projectCode', project);
      if (confirm) {
        body.set('confirm', 'yes');
      }
      try {
        setResult(await importTickets(body));
      } catch {
        setResult({
          state: 'error',
          error: confirm
            ? 'The connection dropped during the import. Look in the backlog before trying again: the tickets may be there.'
            : 'The file couldn’t be checked. Look at your connection and try again.',
        });
      }
    });
  };

  const choose = async (chosen: File | undefined) => {
    if (!chosen || pending) {
      return;
    }
    setResult(null);
    if (chosen.size > MAX_IMPORT_BYTES) {
      setFile(null);
      setResult({ state: 'error', error: `That file is too large. Use at most ${formatBytes(MAX_IMPORT_BYTES)}.` });
      return;
    }
    try {
      const copy = new File([await chosen.arrayBuffer()], chosen.name, { type: chosen.type });
      setFile(copy);
      send(copy, projectCode, false);
    } catch {
      setFile(null);
      setResult({ state: 'error', error: 'That file couldn’t be opened. Close it in Excel, then choose it again.' });
    }
  };

  const reset = () => {
    setFile(null);
    setResult(null);
  };

  if (result?.state === 'done') {
    return (
      <div role="status" className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-6">
        <h2 className="text-lg font-bold text-green-950">
          {tickets(result.count)} created in {projectCode}
        </h2>
        <p className="mt-1 text-sm text-green-900">
          {result.count === 1 ? result.firstCode : `${result.firstCode} to ${result.lastCode}`}, now in the backlog.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/projects/${projectCode}/backlog`} className={PRIMARY}>
            Open the backlog
          </Link>
          <button type="button" onClick={reset} className={SECONDARY}>
            Import another file
          </button>
        </div>
      </div>
    );
  }

  const rows = result?.state === 'checked' ? result.rows : [];
  const badRows = rows.filter((row) => row.errors.length > 0).length;
  const sampleHref = `/create/import/sample?project=${encodeURIComponent(projectCode)}`;

  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="step-sample" className="flex gap-3">
        <span aria-hidden="true" className={STEP}>
          1
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="step-sample" className="text-base font-bold text-zinc-900">
            Get the sample file and fill it in
          </h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium text-zinc-800">
              Project
              <select
                value={projectCode}
                disabled={pending}
                onChange={(event) => {
                  setProjectCode(event.target.value);
                  setResult(null);
                  if (file) {
                    send(file, event.target.value, false);
                  }
                }}
                className="mt-1 block rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                {projects.map((project) => (
                  <option key={project.projectCode} value={project.projectCode}>
                    {project.name} ({project.projectCode})
                  </option>
                ))}
              </select>
            </label>
            {/* A plain link: this is a download, not a page. */}
            <a href={sampleHref} download className={SECONDARY}>
              Download the Excel sample
            </a>
          </div>
          <p className="mt-3 text-sm text-zinc-700">
            Required:{' '}
            <strong className="font-semibold text-zinc-900">
              {IMPORT_COLUMNS.filter((column) => column.required)
                .map((column) => column.header)
                .join(', ')}
            </strong>
            . Everything else is optional. Up to {MAX_IMPORT_ROWS} tickets per file.
          </p>
          <details className="mt-2 text-sm">
            <summary className="w-fit cursor-pointer rounded font-medium text-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
              What goes in each column
            </summary>
            <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-zinc-700 sm:grid-cols-[10rem_minmax(0,1fr)]">
              {IMPORT_COLUMNS.map((column) => (
                <div key={column.key} className="contents">
                  <dt className="font-semibold text-zinc-900">
                    {column.header}
                    {column.required && <span className="font-medium text-red-700"> (required)</span>}
                  </dt>
                  <dd>{column.help}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      </section>

      <section aria-labelledby="step-upload" className="flex gap-3">
        <span aria-hidden="true" className={STEP}>
          2
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="step-upload" className="text-base font-bold text-zinc-900">
            Upload it
          </h2>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void choose(event.dataTransfer.files[0]);
            }}
            className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-700 ${
              dragging ? 'border-brand-600 bg-brand-50' : 'border-zinc-300 bg-zinc-50/60 hover:bg-brand-50/50'
            } ${pending ? 'pointer-events-none opacity-60' : ''}`}
          >
            <span className="max-w-full truncate text-sm font-semibold text-zinc-900">
              {file ? file.name : 'Choose a file or drop it here'}
            </span>
            <span className="mt-1 text-xs text-zinc-600">
              {file ? 'Choose again to replace it' : `Excel (.xlsx), up to ${formatBytes(MAX_IMPORT_BYTES)}`}
            </span>
            <input
              ref={input}
              type="file"
              accept=".xlsx"
              disabled={pending}
              className="sr-only"
              onChange={(event) => {
                const chosen = event.currentTarget.files?.[0];
                void choose(chosen);
                // So choosing the same file again, after fixing it, is noticed.
                event.currentTarget.value = '';
              }}
            />
          </label>
          <p role="status" className="mt-2 min-h-5 text-sm text-zinc-700">
            {pending ? (importing ? 'Creating the tickets…' : 'Checking the file…') : ''}
          </p>
          {result?.state === 'error' && !pending && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              {result.error}
            </p>
          )}
        </div>
      </section>

      {result?.state === 'checked' && file && (
        <section aria-labelledby="step-check" className="flex gap-3">
          <span aria-hidden="true" className={STEP}>
            3
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="step-check" className="text-base font-bold text-zinc-900">
              Check and import
            </h2>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <p role="status" className={`text-sm font-medium ${badRows ? 'text-red-800' : 'text-green-800'}`}>
                {badRows
                  ? `${badRows} of ${rows.length} rows need fixing. Fix them in your file, save it and choose it again. Nothing has been imported.`
                  : `${tickets(rows.length)} ready to import.`}
              </p>
              {badRows === 0 && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => send(file, projectCode, true)}
                  className={PRIMARY}
                >
                  {pending && importing ? 'Importing…' : `Import ${tickets(rows.length)}`}
                </button>
              )}
            </div>
            {result.ignoredColumns.length > 0 && (
              <p className="mt-2 text-sm text-amber-900">
                Not imported, because these columns aren’t in the sample: {result.ignoredColumns.join(', ')}.
              </p>
            )}
            <div
              tabIndex={0}
              role="region"
              aria-label="Tickets in the file"
              className="mt-3 max-h-[32rem] overflow-auto rounded-xl border border-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="sticky top-0 bg-zinc-100 text-xs text-zinc-700">
                  <tr>
                    {['Row', 'Type', 'Summary', 'Priority', 'Assignee', 'Epic', 'Points', 'Due', 'Labels'].map(
                      (header) => (
                        <th key={header} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                          {header}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {/* Rows to fix come first. */}
                  {[...rows]
                    .sort((a, b) => Number(b.errors.length > 0) - Number(a.errors.length > 0))
                    .map((row) => (
                      <tr key={row.row} className={`align-top ${row.errors.length ? 'bg-red-50' : 'bg-white'}`}>
                        <th scope="row" className="px-3 py-2 font-medium text-zinc-600 tabular-nums">
                          {row.row}
                        </th>
                        <td className="px-3 py-2">{row.type}</td>
                        <td className="max-w-md px-3 py-2">
                          <span className="font-medium break-words text-zinc-900">{row.title}</span>
                          {(row.errors.length > 0 || row.warnings.length > 0) && (
                            <ul className="mt-1 space-y-0.5 text-xs">
                              {row.errors.map((message) => (
                                <li key={message} className="font-medium text-red-800">
                                  {message}
                                </li>
                              ))}
                              {row.warnings.map((message) => (
                                <li key={message} className="text-amber-800">
                                  Check: {message}
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td className="px-3 py-2">{row.priority}</td>
                        <td className="px-3 py-2">{row.assignee}</td>
                        <td className="px-3 py-2">{row.epic}</td>
                        <td className="px-3 py-2 tabular-nums">{row.storyPoints}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{row.dueDate}</td>
                        <td className="px-3 py-2">{row.labels}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
