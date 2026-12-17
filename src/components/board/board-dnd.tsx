'use client';

import { createContext, useContext, useState, useTransition, type ReactNode } from 'react';
import { changeTaskStatus } from '@/app/(app)/tasks/[code]/actions';
import { DONE_LOCKED_MESSAGE } from '@/lib/auth/permissions';

const DRAG_TYPE = 'application/x-pmp-task';

/** The card being dragged, and whether it may be dropped in a Done column. */
interface Dragging {
  taskCode: string;
  canDone: boolean;
}

interface DndState {
  dragging: Dragging | null;
  setDragging: (dragging: Dragging | null) => void;
  move: (taskCode: string, statusId: string, statusName: string) => void;
}

const DndContext = createContext<DndState | null>(null);

function useDnd(): DndState {
  const value = useContext(DndContext);
  if (!value) {
    throw new Error('Board drag-and-drop components must be inside <BoardDndProvider>.');
  }
  return value;
}

/** Holds the card being dragged and runs the status change; announces the result. */
export function BoardDndProvider({ children }: { children: ReactNode }) {
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const [message, setMessage] = useState('');
  const [, startTransition] = useTransition();

  const move = (taskCode: string, statusId: string, statusName: string) => {
    const formData = new FormData();
    formData.set('statusId', statusId);
    setMessage(`Moving ${taskCode}…`);
    startTransition(async () => {
      const result = await changeTaskStatus(taskCode, undefined, formData);
      setMessage(result.error ? `${taskCode}: ${result.error}` : `${taskCode} moved to ${statusName}.`);
    });
  };

  return (
    <DndContext value={{ dragging, setDragging, move }}>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-zinc-700">
        {message}
      </p>
      {children}
    </DndContext>
  );
}

/**
 * A lane cell that accepts dropped cards and moves them to its status. A Done column refuses cards
 * the user may not close (see canMoveToDone); the server checks again either way.
 */
export function DropColumn({
  statusId,
  statusName,
  label,
  isDone = false,
  children,
}: {
  statusId: string;
  statusName: string;
  label: string;
  isDone?: boolean;
  children: ReactNode;
}) {
  const { dragging, setDragging, move } = useDnd();
  const [over, setOver] = useState(false);
  const refuses = isDone && dragging !== null && !dragging.canDone;

  return (
    <ul
      aria-label={label}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(DRAG_TYPE) && !refuses) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        setDragging(null);
        const taskCode = event.dataTransfer.getData(DRAG_TYPE);
        const fromStatus = event.dataTransfer.getData('text/x-pmp-status');
        if (taskCode && fromStatus !== statusId && !refuses) {
          move(taskCode, statusId, statusName);
        }
      }}
      title={refuses ? DONE_LOCKED_MESSAGE : undefined}
      className={`min-h-20 space-y-2 rounded-lg p-2 transition-colors ${
        refuses
          ? 'cursor-not-allowed bg-zinc-100 opacity-60'
          : over
            ? 'bg-brand-50 ring-2 ring-brand-600 ring-inset'
            : dragging
              ? 'bg-brand-50/60 ring-1 ring-brand-200 ring-dashed ring-inset'
              : 'bg-zinc-50/80'
      }`}
    >
      {refuses && (
        <li className="text-center text-xs font-medium text-zinc-600">Manager or Scrum Master closes this</li>
      )}
      {children}
    </ul>
  );
}

/** A card the user may drag to another status column (only when they can edit the task). */
export function DraggableCard({
  taskCode,
  statusId,
  canMove,
  canDone,
  accentClass = 'border-l-zinc-300',
  children,
}: {
  taskCode: string;
  statusId: string;
  canMove: boolean;
  /** May be dropped in a Done column (canMoveToDone). */
  canDone: boolean;
  /** Tailwind border-l colour class for the card's left edge. */
  accentClass?: string;
  children: ReactNode;
}) {
  const { dragging, setDragging } = useDnd();
  return (
    <li
      draggable={canMove}
      onDragStart={(event) => {
        event.dataTransfer.setData(DRAG_TYPE, taskCode);
        event.dataTransfer.setData('text/x-pmp-status', statusId);
        event.dataTransfer.effectAllowed = 'move';
        setDragging({ taskCode, canDone });
      }}
      onDragEnd={() => setDragging(null)}
      className={`group/card rounded-md border border-l-[3px] border-zinc-200/80 ${accentClass} bg-white p-3 shadow-[0_1px_2px_rgb(45_50_130/0.05)] transition hover:-translate-y-px hover:shadow-tile ${
        canMove ? 'cursor-grab active:cursor-grabbing' : ''
      } ${dragging?.taskCode === taskCode ? 'rotate-1 opacity-50 ring-2 ring-brand-600' : ''}`}
    >
      {children}
    </li>
  );
}
