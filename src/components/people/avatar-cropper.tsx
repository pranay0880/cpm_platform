'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** Size of the square crop area on screen, in CSS pixels. */
const VIEW = 256;
/** Size of the saved photo: square, enough for the largest avatar on a sharp screen. */
const OUTPUT = 512;
const MAX_ZOOM = 4;
/** How far one arrow-key press moves the photo, in screen pixels. */
const KEY_STEP = 10;
const ZOOM_STEP = 0.1;

interface Placement {
  /** 1 = the photo just covers the crop area. */
  zoom: number;
  /** Offset of the photo's centre from the crop area's centre, in screen pixels. */
  x: number;
  y: number;
}

/**
 * Crop a chosen photo to a square: drag (mouse or touch) to move it, the slider or the mouse wheel to zoom, or the
 * arrow keys and + / − on the crop area. The round outline shows what the avatar will show. `onCrop` receives the
 * cropped photo as a 512 × 512 image file.
 */
export function AvatarCropper({
  file,
  busy,
  onCrop,
  onCancel,
}: {
  file: File;
  busy: boolean;
  onCrop: (cropped: File) => void;
  onCancel: () => void;
}) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [place, setPlace] = useState<Placement>({ zoom: 1, x: 0, y: 0 });
  const drag = useRef<{ pointerId: number; startX: number; startY: number; fromX: number; fromY: number } | null>(
    null,
  );
  const zoomId = useId();
  const helpId = useId();

  useEffect(() => {
    // Ignore a load that was cleaned up: React runs effects twice in development, and revoking the first URL
    // makes that first load fail even though the second one works.
    let current = true;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (current) {
        setImage(img);
        setPlace({ zoom: 1, x: 0, y: 0 });
      }
    };
    img.onerror = () => {
      if (current) {
        setFailed(true);
      }
    };
    img.src = url;
    return () => {
      current = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  /** Photo size on screen at zoom 1: the shorter side fills the crop area. */
  const baseScale = image ? VIEW / Math.min(image.naturalWidth, image.naturalHeight) : 1;

  /** Keeps the photo covering the whole crop area, so the avatar never has empty edges. */
  const clamp = useCallback(
    (next: Placement): Placement => {
      if (!image) {
        return next;
      }
      const zoom = Math.min(MAX_ZOOM, Math.max(1, next.zoom));
      const width = image.naturalWidth * baseScale * zoom;
      const height = image.naturalHeight * baseScale * zoom;
      const maxX = (width - VIEW) / 2;
      const maxY = (height - VIEW) / 2;
      return {
        zoom,
        x: Math.min(maxX, Math.max(-maxX, next.x)),
        y: Math.min(maxY, Math.max(-maxY, next.y)),
      };
    },
    [image, baseScale],
  );

  const update = (change: (current: Placement) => Placement) => setPlace((current) => clamp(change(current)));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, fromX: place.x, fromY: place.y };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) {
      return;
    }
    update((current) => ({
      ...current,
      x: start.fromX + event.clientX - start.startX,
      y: start.fromY + event.clientY - start.startY,
    }));
  };
  const endDrag = () => {
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      update((current) => ({ ...current, x: current.x + move[0], y: current.y + move[1] }));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      update((current) => ({ ...current, zoom: current.zoom + ZOOM_STEP }));
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      update((current) => ({ ...current, zoom: current.zoom - ZOOM_STEP }));
    }
  };

  /** Draws the visible square onto a 512 × 512 canvas and hands it over as an image file. */
  const crop = () => {
    if (!image) {
      return;
    }
    const scale = baseScale * place.zoom;
    // The crop area's top-left corner, in the photo's own pixels.
    const sourceSize = VIEW / scale;
    const sourceX = image.naturalWidth / 2 - (VIEW / 2 + place.x) / scale;
    const sourceY = image.naturalHeight / 2 - (VIEW / 2 + place.y) / scale;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const context = canvas.getContext('2d');
    if (!context) {
      setSaveError('Your browser couldn’t prepare the photo. Try again, or use another browser.');
      return;
    }
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, OUTPUT, OUTPUT);
    // WebP where the browser can make it (small files); otherwise JPEG. Both are accepted by the upload.
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setSaveError('Your browser couldn’t prepare the photo. Try again, or use another browser.');
          return;
        }
        const type = blob.type === 'image/webp' ? 'webp' : 'jpg';
        onCrop(new File([blob], `avatar.${type}`, { type: blob.type }));
      },
      'image/webp',
      0.9,
    );
  };

  if (failed) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-red-800">
          This photo can’t be opened. Try a PNG, JPG or WebP image.
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          Choose another photo
        </button>
      </div>
    );
  }

  const scale = baseScale * place.zoom;
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-zinc-800">Adjust your photo</p>
      <div
        role="group"
        tabIndex={0}
        aria-label="Photo crop area"
        aria-describedby={helpId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(event) => update((current) => ({ ...current, zoom: current.zoom - event.deltaY * 0.002 }))}
        onKeyDown={onKeyDown}
        className="relative mx-auto cursor-grab touch-none overflow-hidden rounded-md bg-zinc-900 select-none focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-700 active:cursor-grabbing"
        style={{ width: VIEW, height: VIEW }}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local object URL being cropped, not a page image
          <img
            src={image.src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
            style={{
              width: image.naturalWidth * scale,
              height: image.naturalHeight * scale,
              transform: `translate(calc(-50% + ${place.x}px), calc(-50% + ${place.y}px))`,
            }}
          />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-zinc-200">Loading photo…</p>
        )}
        {/* Darkens what falls outside the round avatar. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.5)' }}
        />
      </div>
      <p id={helpId} className="text-center text-xs text-zinc-600">
        Drag to move it. Zoom with the slider or the mouse wheel. On the keyboard: arrow keys move, + and − zoom.
      </p>

      <div className="mx-auto flex max-w-xs items-center gap-3">
        <label htmlFor={zoomId} className="text-sm text-zinc-800">
          Zoom
        </label>
        <input
          id={zoomId}
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={place.zoom}
          disabled={!image}
          onChange={(event) => update((current) => ({ ...current, zoom: Number(event.target.value) }))}
          className="flex-1 accent-brand-700"
        />
      </div>

      {saveError && (
        <p role="alert" className="text-center text-sm text-red-800">
          {saveError}
        </p>
      )}
      <div className="flex justify-center gap-2">
        <button
          type="button"
          onClick={crop}
          disabled={!image || busy}
          className="rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:opacity-70"
        >
          {busy ? 'Saving…' : 'Use this photo'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          Choose another
        </button>
      </div>
    </div>
  );
}
