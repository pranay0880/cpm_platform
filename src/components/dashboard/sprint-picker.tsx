'use client';

import { Children, useId, useState, type ReactNode } from 'react';

/**
 * Shows one sprint card at a time, with a dropdown to switch between them. The cards are rendered on the
 * server and passed in as children, in the same order as `options`.
 */
export function SprintPicker({ options, children }: { options: { id: string; label: string }[]; children: ReactNode }) {
  const selectId = useId();
  const [selected, setSelected] = useState(options[0]?.id ?? '');
  const cards = Children.toArray(children);
  const index = Math.max(
    0,
    options.findIndex((option) => option.id === selected),
  );

  return (
    <div>
      {options.length > 1 && (
        <div className="mb-3 flex items-center gap-2">
          <label htmlFor={selectId} className="text-sm text-zinc-700">
            Sprint
          </label>
          <select
            id={selectId}
            value={options[index]?.id}
            onChange={(event) => setSelected(event.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-600">
            {index + 1} of {options.length} active
          </span>
        </div>
      )}
      {cards[index]}
    </div>
  );
}
