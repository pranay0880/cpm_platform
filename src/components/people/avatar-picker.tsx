'use client';

import { startTransition, useActionState, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AVATAR_PRESETS, CATEGORY_LABELS, type AvatarCategory } from '@/lib/avatars/presets';

const CATEGORIES: AvatarCategory[] = ['boys', 'girls', 'animals', 'flowers'];
import type { AvatarState } from '@/app/(app)/people/[id]/avatar-actions';
import { PresetFace } from './avatar';
import { AvatarCropper } from './avatar-cropper';

/** Largest photo we open for cropping; the cropped result is small (512 × 512) and must fit the 1 MB upload limit. */
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const SOURCE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

type PresetAction = (presetId: string, prev: AvatarState | undefined) => Promise<AvatarState>;

/** "Change avatar" button that opens a dialog: pick a built-in face, upload a photo, or go back to initials. */
export function AvatarPicker({
  current,
  choosePreset,
  upload,
  remove,
  children,
}: {
  /** The user's current avatar value, to mark the selected preset. */
  current: string | null;
  choosePreset: PresetAction;
  upload: (prev: AvatarState | undefined, formData: FormData) => Promise<AvatarState>;
  remove: (prev: AvatarState | undefined) => Promise<AvatarState>;
  /** The avatar shown on the page; the button wraps it. */
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const uploadId = useId();

  const close = () => dialog.current?.close();

  const [presetState, presetAction, presetPending] = useActionState(
    (prev: AvatarState | undefined, formData: FormData) => choosePreset(String(formData.get('presetId')), prev),
    undefined,
  );
  const [uploadState, uploadAction, uploadPending] = useActionState(upload, undefined);
  const [removeState, removeAction, removePending] = useActionState(remove, undefined);

  // Close the dialog after any successful save (each result is a new object, so this runs once per save).
  useEffect(() => {
    if (presetState?.saved || uploadState?.saved || removeState?.saved) {
      dialog.current?.close();
    }
  }, [presetState, uploadState, removeState]);
  const error = presetState?.error ?? uploadState?.error ?? removeState?.error;
  const pending = presetPending || uploadPending || removePending;
  // A chosen photo opens the crop step; only the cropped square is uploaded. Opening the dialog starts over.
  const [chosen, setChosen] = useState<File | null>(null);
  const [chooseError, setChooseError] = useState<string | null>(null);

  const uploadCropped = (cropped: File) => {
    const formData = new FormData();
    formData.set('photo', cropped);
    startTransition(() => uploadAction(formData));
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setChosen(null);
          setChooseError(null);
          dialog.current?.showModal();
        }}
        className="group relative rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-700"
        aria-label="Change your avatar"
      >
        {children}
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-xs font-semibold text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
          Change
        </span>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-full max-w-xl rounded-lg p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="border-b border-zinc-200 px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold text-zinc-900">
            Choose your avatar
          </h2>
        </div>

        <div className="space-y-5 px-5 py-4">
          {chosen ? (
            <AvatarCropper
              key={`${chosen.name}:${chosen.size}:${chosen.lastModified}`}
              file={chosen}
              busy={uploadPending}
              onCrop={uploadCropped}
              onCancel={() => setChosen(null)}
            />
          ) : (
            <div>
              <label htmlFor={uploadId} className="block text-sm font-medium text-zinc-800">
                Upload a photo
              </label>
              <input
                id={uploadId}
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                disabled={pending}
                aria-describedby={`${uploadId}-hint`}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file) {
                    return;
                  }
                  if (!SOURCE_TYPES.includes(file.type)) {
                    setChooseError('Use a PNG, JPG or WebP image.');
                  } else if (file.size > MAX_SOURCE_BYTES) {
                    setChooseError('Use a photo of up to 15 MB.');
                  } else {
                    setChooseError(null);
                    setChosen(file);
                  }
                }}
                className="mt-1 block text-sm text-zinc-800 file:mr-3 file:rounded-md file:border file:border-zinc-300 file:bg-white file:px-3 file:py-1 file:text-sm file:font-medium hover:file:bg-zinc-100"
              />
              <p id={`${uploadId}-hint`} className="mt-1 text-xs text-zinc-600">
                PNG, JPG or WebP. Next you can move and zoom it to choose what shows in the circle.
              </p>
              {chooseError && (
                <p role="alert" className="mt-1 text-sm text-red-800">
                  {chooseError}
                </p>
              )}
            </div>
          )}

          <form action={presetAction} className={`space-y-4 border-t border-zinc-200 pt-4 ${chosen ? 'hidden' : ''}`}>
            <p className="text-sm font-medium text-zinc-800">Or pick an avatar</p>
            {CATEGORIES.map((category) => (
              <fieldset key={category}>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  {CATEGORY_LABELS[category]}
                </legend>
                <div className="flex flex-wrap gap-3">
                  {AVATAR_PRESETS.filter((preset) => preset.category === category).map((preset) => {
                    const selected = current === `preset:${preset.id}`;
                    return (
                      <button
                        key={preset.id}
                        type="submit"
                        name="presetId"
                        value={preset.id}
                        disabled={pending}
                        aria-label={preset.label}
                        aria-pressed={selected}
                        className={`h-12 w-12 overflow-hidden rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-700 disabled:opacity-60 ${
                          selected ? 'ring-4 ring-brand-700 ring-offset-2' : 'hover:ring-2 hover:ring-zinc-300'
                        }`}
                      >
                        <PresetFace preset={preset} />
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </form>

          {error && (
            <p role="alert" className="text-sm text-red-800">
              {error}
            </p>
          )}
          <p aria-live="polite" className="sr-only">
            {pending ? 'Saving your avatar.' : ''}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 px-5 py-3">
          <form action={removeAction}>
            <button
              type="submit"
              disabled={pending || !current}
              className="text-sm text-zinc-800 underline disabled:no-underline disabled:opacity-50"
            >
              Use my initials
            </button>
          </form>
          <button
            type="button"
            onClick={close}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800 hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
