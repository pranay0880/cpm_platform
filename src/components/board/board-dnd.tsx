'use client';

import { createContext, useContext, useState, useTransition, type ReactNode } from 'react';
import { changeTaskStatus } from '@/app/(app)/tasks/[code]/actions';

const DRAG_TYPE = 'application/x-pmp-task';

interface DndState {
  dragging: string | null;
  setDragging: (taskCode: string | null) => void;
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
  const [dragging, setDragging] = useState<string | null>(null);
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

/** A lane cell that accepts dropped cards and moves them to its status. */
export function DropColumn({
  statusId,
  statusName,
  label,
  children,
}: {
  statusId: string;
  statusName: string;
  label: string;
  children: ReactNode;
}) {
  const { dragging, setDragging, move } = useDnd();
  const [over, setOver] = useState(false);

  return (
    <ul
      aria-label={label}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(DRAG_TYPE)) {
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
        if (taskCode && fromStatus !== statusId) {
          move(taskCode, statusId, statusName);
        }
      }}
      className={`min-h-16 space-y-2 rounded p-2 transition-colors ${
        over ? 'bg-brand-100 ring-2 ring-brand-600' : dragging ? 'bg-brand-50' : 'bg-zinc-50'
      }`}
    >
      {children}
    </ul>
  );
}

/** A card the user may drag to another status column (only when they can edit the task). */
export function DraggableCard({
  taskCode,
  statusId,
  canMove,
  accentClass = 'border-l-zinc-300',
  children,
}: {
  taskCode: string;
  statusId: string;
  canMove: boolean;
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
        setDragging(taskCode);
      }}
      onDragEnd={() => setDragging(null)}
      className={`rounded border border-l-4 border-zinc-200 ${accentClass} bg-white p-2.5 shadow-sm ${
        canMove ? 'cursor-grab active:cursor-grabbing' : ''
      } ${dragging === taskCode ? 'opacity-50' : ''}`}
    >
      {children}
    </li>
  );
}
