import type React from 'react';
import { initials } from '@/lib/format';
import {
  PRESET_BY_ID,
  type AnimalPreset,
  type AvatarPreset,
  type FlowerPreset,
  type PersonPreset,
} from '@/lib/avatars/presets';

/** One built-in avatar drawn on a 64×64 grid. */
export function PresetFace({ preset }: { preset: AvatarPreset }) {
  if (preset.kind === 'animal') {
    return <AnimalArt preset={preset} />;
  }
  if (preset.kind === 'flower') {
    return <FlowerArt preset={preset} />;
  }
  return <PersonArt preset={preset} />;
}

function PersonArt({ preset }: { preset: PersonPreset }) {
  const { bg, skin, hair, hairStyle, accessory } = preset;
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="32" fill={bg} />
      {/* Hair behind the head */}
      {hairStyle === 'long' && <path d="M14 30c0-12 8-20 18-20s18 8 18 20v22H14z" fill={hair} />}
      {hairStyle === 'hijab' && <path d="M12 34c0-14 9-23 20-23s20 9 20 23v30H12z" fill={hair} />}
      {hairStyle === 'bun' && <circle cx="32" cy="11" r="7" fill={hair} />}
      {hairStyle === 'ponytail' && <path d="M42 20c8 2 11 10 9 20-1 5-4 8-7 9 2-6 2-12-2-18z" fill={hair} />}
      {/* Shoulders and neck */}
      <path
        d="M12 64c2-11 10-16 20-16s18 5 20 16z"
        fill={hairStyle === 'hijab' ? hair : '#ffffff'}
        opacity={hairStyle === 'hijab' ? 1 : 0.9}
      />
      <rect x="27" y="40" width="10" height="9" rx="3" fill={skin} />
      {/* Head */}
      <ellipse cx="32" cy="30" rx="13" ry="14" fill={skin} />
      {/* Hair on top */}
      {hairStyle === 'short' && <path d="M19 28c0-10 6-15 13-15s13 5 13 15c-3-5-8-7-13-7s-10 2-13 7z" fill={hair} />}
      {(hairStyle === 'long' || hairStyle === 'bun' || hairStyle === 'ponytail') && (
        <path d="M19 29c0-10 6-16 13-16s13 6 13 16c-4-6-9-8-13-8s-9 2-13 8z" fill={hair} />
      )}
      {hairStyle === 'curly' && (
        <g fill={hair}>
          <circle cx="21" cy="21" r="5" />
          <circle cx="27" cy="16" r="5.5" />
          <circle cx="34" cy="15" r="5.5" />
          <circle cx="41" cy="18" r="5" />
          <circle cx="44" cy="25" r="4" />
          <circle cx="19" cy="27" r="4" />
        </g>
      )}
      {hairStyle === 'spiky' && (
        <path d="M19 26l2-9 4 4 3-7 4 5 4-6 3 7 4-3 2 9c-4-3-8-4-13-4s-9 1-13 4z" fill={hair} />
      )}
      {hairStyle === 'side' && (
        <path d="M19 28c0-10 6-15 14-15 7 0 12 5 12 13-6-1-11-4-14-8-2 5-6 8-12 10z" fill={hair} />
      )}
      {hairStyle === 'bald' && <path d="M19 30c0-3 1-5 2-6v8zM45 30c0-3-1-5-2-6v8z" fill={hair} />}
      {hairStyle === 'hijab' && <path d="M18 30c0-11 6-18 14-18s14 7 14 18c-3-6-8-9-14-9s-11 3-14 9z" fill={hair} />}
      {/* Face */}
      <circle cx="27" cy="31" r="1.7" fill="#1f1b24" />
      <circle cx="37" cy="31" r="1.7" fill="#1f1b24" />
      {accessory === 'beard' ? (
        <path d="M20 32c1 9 6 13 12 13s11-4 12-13c-2 3-5 4-7 4-2-1-3-1-5-1s-3 0-5 1c-2 0-5-1-7-4z" fill={hair} />
      ) : (
        <path d="M28 37c2 2 6 2 8 0" fill="none" stroke="#1f1b24" strokeWidth="1.6" strokeLinecap="round" />
      )}
      {accessory === 'glasses' && (
        <g fill="none" stroke="#1f1b24" strokeWidth="1.5">
          <circle cx="27" cy="31" r="4" />
          <circle cx="37" cy="31" r="4" />
          <path d="M31 31h2" />
        </g>
      )}
      {accessory === 'headphones' && (
        <g fill="#1f1b24">
          <path d="M17 31c0-11 7-18 15-18s15 7 15 18" fill="none" stroke="#1f1b24" strokeWidth="3" />
          <rect x="14" y="28" width="6" height="10" rx="3" />
          <rect x="44" y="28" width="6" height="10" rx="3" />
        </g>
      )}
    </svg>
  );
}

const INK = '#1f1b24';

function Svg({ bg, children }: { bg: string; children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="32" fill={bg} />
      {children}
    </svg>
  );
}

/** Eyes and a small smile, shared by the animals. */
function CuteFace({ y = 34, nose = INK }: { y?: number; nose?: string }) {
  return (
    <>
      <circle cx="25" cy={y - 2} r="2.2" fill={INK} />
      <circle cx="39" cy={y - 2} r="2.2" fill={INK} />
      <ellipse cx="32" cy={y + 3} rx="2.6" ry="1.8" fill={nose} />
      <path d={`M28 ${y + 6}c2 2 6 2 8 0`} fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
    </>
  );
}

function AnimalArt({ preset }: { preset: AnimalPreset }) {
  switch (preset.animal) {
    case 'cat':
      return (
        <Svg bg={preset.bg}>
          <path d="M16 22l3-12 10 8zM48 22l-3-12-10 8z" fill="#868e96" />
          <path d="M19 19l1.5-5 4 3.5zM45 19l-1.5-5-4 3.5z" fill="#ffc9c9" />
          <ellipse cx="32" cy="35" rx="17" ry="15" fill="#868e96" />
          <ellipse cx="32" cy="40" rx="8" ry="6" fill="#f1f3f5" />
          <CuteFace nose="#ff8787" />
          <path d="M14 36h8M14 40l8-2M50 36h-8M50 40l-8-2" stroke="#f1f3f5" strokeWidth="1" strokeLinecap="round" />
        </Svg>
      );
    case 'dog':
      return (
        <Svg bg={preset.bg}>
          <ellipse cx="32" cy="35" rx="16" ry="15" fill="#e9b872" />
          <path d="M15 22c-4 4-4 14 1 18 3-4 4-10 3-16zM49 22c4 4 4 14-1 18-3-4-4-10-3-16z" fill="#8b5a2b" />
          <ellipse cx="32" cy="41" rx="9" ry="7" fill="#fff4e6" />
          <ellipse cx="38" cy="28" rx="5" ry="4" fill="#d09a50" />
          <CuteFace />
          <path d="M30 47c1 3 3 3 4 0" fill="#ff8787" />
        </Svg>
      );
    case 'fox':
      return (
        <Svg bg={preset.bg}>
          <path d="M14 18l6 16 8-10zM50 18l-6 16-8-10z" fill="#f76707" />
          <path d="M17 21l3.5 8 3.5-5zM47 21l-3.5 8-3.5-5z" fill="#2b1d16" />
          <path d="M14 30c2-8 10-12 18-12s16 4 18 12c-2 12-10 20-18 20s-16-8-18-20z" fill="#f76707" />
          <path d="M18 34c4 2 9 4 14 13 5-9 10-11 14-13-2 9-7 16-14 16s-12-7-14-16z" fill="#fff4e6" />
          <CuteFace y={35} />
        </Svg>
      );
    case 'panda':
      return (
        <Svg bg={preset.bg}>
          <circle cx="18" cy="20" r="6" fill={INK} />
          <circle cx="46" cy="20" r="6" fill={INK} />
          <ellipse cx="32" cy="35" rx="17" ry="15" fill="#ffffff" />
          <ellipse cx="25" cy="32" rx="4.5" ry="5.5" fill={INK} transform="rotate(-20 25 32)" />
          <ellipse cx="39" cy="32" rx="4.5" ry="5.5" fill={INK} transform="rotate(20 39 32)" />
          <circle cx="25.5" cy="31.5" r="1.5" fill="#fff" />
          <circle cx="38.5" cy="31.5" r="1.5" fill="#fff" />
          <ellipse cx="32" cy="38" rx="2.6" ry="1.8" fill={INK} />
          <path d="M28 41c2 2 6 2 8 0" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
        </Svg>
      );
    case 'owl':
      return (
        <Svg bg={preset.bg}>
          <path d="M18 16l6 6M46 16l-6 6" stroke="#8d5524" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="32" cy="36" rx="17" ry="17" fill="#a0673a" />
          <ellipse cx="32" cy="42" rx="10" ry="10" fill="#e8c39e" />
          <circle cx="25" cy="30" r="7" fill="#fff" />
          <circle cx="39" cy="30" r="7" fill="#fff" />
          <circle cx="25" cy="30" r="3.5" fill={INK} />
          <circle cx="39" cy="30" r="3.5" fill={INK} />
          <path d="M29.5 35l2.5 5 2.5-5z" fill="#f59f00" />
          <path d="M26 46l2 2 2-2M34 46l2 2 2-2" fill="none" stroke="#a0673a" strokeWidth="1.2" />
        </Svg>
      );
  }
}

/** Petals arranged in a circle around (32, cy). */
function Petals({
  count,
  length,
  width,
  color,
  cy = 30,
  offset = 0,
}: {
  count: number;
  length: number;
  width: number;
  color: string;
  cy?: number;
  offset?: number;
}) {
  return (
    <g fill={color}>
      {Array.from({ length: count }, (_, index) => (
        <ellipse
          key={index}
          cx="32"
          cy={cy - length / 2}
          rx={width}
          ry={length / 2}
          transform={`rotate(${(360 / count) * index + offset} 32 ${cy})`}
        />
      ))}
    </g>
  );
}

function FlowerArt({ preset }: { preset: FlowerPreset }) {
  const stem = <path d="M32 40v24" stroke="#2f9e44" strokeWidth="3" />;
  const leaf = <path d="M32 52c-6-1-10-5-11-9 6 0 10 3 11 9zM32 56c6-1 10-5 11-9-6 0-10 3-11 9z" fill="#40c057" />;
  switch (preset.flower) {
    case 'daisy':
      return (
        <Svg bg={preset.bg}>
          {stem}
          {leaf}
          <Petals count={12} length={15} width={3.2} color="#ffffff" />
          <circle cx="32" cy="30" r="6" fill="#fab005" />
        </Svg>
      );
    case 'sunflower':
      return (
        <Svg bg={preset.bg}>
          {stem}
          {leaf}
          <Petals count={14} length={17} width={3.6} color="#fcc419" />
          <Petals count={14} length={13} width={3} color="#f59f00" offset={13} />
          <circle cx="32" cy="30" r="8" fill="#5c3d1e" />
          <circle cx="29" cy="28" r="1" fill="#8b5a2b" />
          <circle cx="34" cy="31" r="1" fill="#8b5a2b" />
          <circle cx="31" cy="33" r="1" fill="#8b5a2b" />
        </Svg>
      );
    case 'tulip':
      return (
        <Svg bg={preset.bg}>
          <path d="M32 36v28" stroke="#2f9e44" strokeWidth="3" />
          <path d="M32 58c-8-2-12-10-12-18 7 3 11 9 12 18z" fill="#40c057" />
          <path d="M20 22c0 12 5 16 12 16s12-4 12-16l-6 5-6-10-6 10z" fill="#e64980" />
          <path d="M32 17l-6 10 6 11 6-11z" fill="#f06595" />
        </Svg>
      );
    case 'rose':
      return (
        <Svg bg={preset.bg}>
          {stem}
          {leaf}
          <circle cx="32" cy="29" r="13" fill="#e03131" />
          <path
            d="M32 29c-3 0-4-3-2-5s6-1 7 2-1 8-5 8-8-3-8-8 4-10 10-9"
            fill="none"
            stroke="#a51111"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'lotus':
      return (
        <Svg bg={preset.bg}>
          <ellipse cx="32" cy="48" rx="20" ry="5" fill="#2f9e44" />
          <path d="M32 46c-10 0-18-6-20-14 7 0 14 4 20 14zM32 46c10 0 18-6 20-14-7 0-14 4-20 14z" fill="#f783ac" />
          <path d="M32 46c-7-2-11-10-10-20 6 4 9 11 10 20zM32 46c7-2 11-10 10-20-6 4-9 11-10 20z" fill="#faa2c1" />
          <path d="M32 46c-4-5-5-14 0-24 5 10 4 19 0 24z" fill="#fcc2d7" />
        </Svg>
      );
  }
}

const SIZES = {
  xs: 'h-5 w-5 text-[10px]',
  sm: 'h-6 w-6 text-[11px]',
  md: 'h-9 w-9 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

/**
 * A person's picture: their uploaded photo, their chosen preset face, or their initials.
 * Decorative by default (the name is always shown next to it).
 */
export function Avatar({
  userId,
  name,
  avatar,
  size = 'sm',
  className = '',
}: {
  userId: string;
  name: string;
  /** "preset:<id>", "upload:<version>" or null/undefined for initials. */
  avatar?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const base = `inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${SIZES[size]} ${className}`;
  if (avatar?.startsWith('upload:')) {
    // eslint-disable-next-line @next/next/no-img-element -- served by our own auth-checked route; no optimisation needed
    return (
      <img
        src={`/avatars/${userId}?v=${encodeURIComponent(avatar.slice('upload:'.length))}`}
        alt=""
        className={`${base} object-cover`}
      />
    );
  }
  const preset = avatar?.startsWith('preset:') ? PRESET_BY_ID.get(avatar.slice('preset:'.length)) : undefined;
  if (preset) {
    return (
      <span aria-hidden="true" className={base}>
        <PresetFace preset={preset} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`${base} bg-brand-100 font-semibold text-brand-900`}>
      {initials(name)}
    </span>
  );
}
