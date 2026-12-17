'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Height of one grid row; each card spans as many as its height needs. */
const ROW_PX = 4;
/** Space under each card, matching the column gap (gap-x-6). */
const GAP_PX = 24;

/** Grid items, looking through `display: contents` wrappers (e.g. a component that returns several cards). */
function items(grid: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const child of Array.from(grid.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (getComputedStyle(child).display === 'contents') out.push(...items(child));
    else out.push(child);
  }
  return out;
}

/**
 * Pinterest-style layout: a two-column grid (one on small screens) where each card is only as tall as its content
 * and the next card tucks in right below it, instead of every row being as tall as its tallest card.
 *
 * The grid has 4px rows; each card spans enough of them for its height plus the gap, measured with a ResizeObserver
 * (so cards that load or grow later re-flow). Cards keep their order, and `lg:col-span-2` cards still span both
 * columns. Until it runs (server render, or no JavaScript) it is an ordinary grid with normal gaps.
 */
export function MasonryGrid({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const place = (el: HTMLElement) => {
      const height = el.getBoundingClientRect().height;
      el.style.gridRowEnd = height > 0 ? `span ${Math.ceil((height + GAP_PX) / ROW_PX)}` : '';
    };
    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) place(entry.target as HTMLElement);
    });
    const watch = () => {
      for (const el of items(grid)) resize.observe(el);
    };
    // Streamed sections (Suspense) add cards after the first render.
    const mutations = new MutationObserver(watch);
    mutations.observe(grid, { childList: true, subtree: true });
    watch();
    grid.dataset.masonry = 'on';
    return () => {
      resize.disconnect();
      mutations.disconnect();
      delete grid.dataset.masonry;
      for (const el of items(grid)) el.style.gridRowEnd = '';
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`grid grid-flow-row-dense grid-cols-1 items-start gap-6 lg:grid-cols-2 data-[masonry=on]:auto-rows-[4px] data-[masonry=on]:gap-y-0 ${className}`}
    >
      {children}
    </div>
  );
}
