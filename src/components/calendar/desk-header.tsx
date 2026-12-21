import type { ReactNode } from 'react';

/** Colours for the header scene, by season. */
interface Scene {
  skyTop: string;
  skyBottom: string;
  sun: string;
  far: string;
  near: string;
  hillBack: string;
  hillFront: string;
  tree: string;
  balloon: [string, string];
}

const SCENES: Record<'winter' | 'spring' | 'summer' | 'autumn', Scene> = {
  winter: {
    skyTop: '#fbe7d0',
    skyBottom: '#f5d3ad',
    sun: '#e4462d',
    far: '#a7b8cc',
    near: '#6a83a0',
    hillBack: '#45607f',
    hillFront: '#2d4460',
    tree: '#1d2f45',
    balloon: ['#d9412b', '#f6efe2'],
  },
  spring: {
    skyTop: '#e6f4ec',
    skyBottom: '#cde8d7',
    sun: '#f0a33c',
    far: '#adc9b6',
    near: '#7fa98e',
    hillBack: '#5d9170',
    hillFront: '#3f7052',
    tree: '#2b513a',
    balloon: ['#e0607f', '#fff3f6'],
  },
  summer: {
    skyTop: '#dcedfb',
    skyBottom: '#bcdcf5',
    sun: '#f4b531',
    far: '#a9c0d6',
    near: '#7194b4',
    hillBack: '#4f8f60',
    hillFront: '#356b46',
    tree: '#234c31',
    balloon: ['#2f78c9', '#f5faff'],
  },
  autumn: {
    skyTop: '#fbe8d2',
    skyBottom: '#f2cda2',
    sun: '#d6502a',
    far: '#c6a891',
    near: '#9c775b',
    hillBack: '#b2632f',
    hillFront: '#7e4020',
    tree: '#4a2914',
    balloon: ['#3a6ca6', '#fdf1e2'],
  },
};

function sceneFor(month: number): Scene {
  if (month === 11 || month <= 1) return SCENES.winter;
  if (month <= 4) return SCENES.spring;
  if (month <= 7) return SCENES.summer;
  return SCENES.autumn;
}

/** Pine positions along the front hill: [x, baseline y, height]. */
const PINES: [number, number, number][] = [
  [470, 184, 34],
  [492, 180, 44],
  [515, 186, 30],
  [610, 176, 40],
  [632, 172, 52],
  [655, 178, 36],
  [742, 168, 48],
  [764, 166, 58],
  [786, 172, 40],
];

/**
 * The top of the desk calendar: a spiral binding, then an illustrated landscape (sun, mountains, hills, pines and a
 * hot-air balloon) in the season's colours, with the year, the month and the navigation on top. Decorative art;
 * the month name is real text.
 */
export function DeskHeader({
  year,
  month,
  monthName,
  children,
}: {
  year: number;
  /** 0–11, picks the season's colours. */
  month: number;
  monthName: string;
  /** Navigation (previous / Today / next), placed under the month name. */
  children: ReactNode;
}) {
  const scene = sceneFor(month);
  return (
    <div className="relative">
      {/* Spiral binding. */}
      <div aria-hidden="true" className="absolute inset-x-6 -top-3 z-10 flex justify-between">
        {Array.from({ length: 22 }, (_, index) => (
          <span key={index} className="flex flex-col items-center">
            <span className="h-5 w-[7px] rounded-full bg-gradient-to-b from-zinc-500 via-zinc-800 to-zinc-900 shadow-[1px_1px_0_rgb(0_0_0/0.2)]" />
            <span className="-mt-1 h-1.5 w-2.5 rounded-full bg-zinc-900/70" />
          </span>
        ))}
      </div>

      <div
        className="relative h-32 overflow-hidden rounded-t-2xl sm:h-36"
        style={{ backgroundImage: `linear-gradient(${scene.skyTop}, ${scene.skyBottom})` }}
      >
        <svg
          aria-hidden="true"
          viewBox="300 0 500 210"
          preserveAspectRatio="xMaxYMax meet"
          className="absolute inset-0 h-full w-full"
        >
          <circle cx="545" cy="78" r="46" fill={scene.sun} />
          {/* Birds. */}
          <g fill="none" stroke={scene.tree} strokeWidth="2.2" strokeLinecap="round" opacity="0.75">
            <path d="M420 44q6-6 12 0q6-6 12 0" />
            <path d="M448 30q5-5 10 0q5-5 10 0" />
            <path d="M398 62q4-4 8 0q4-4 8 0" />
          </g>
          {/* Far range with snow. */}
          <path d="M300 170 L395 92 L440 128 L505 60 L575 132 L620 104 L700 160 Z" fill={scene.far} />
          <path d="M395 92 L414 108 L402 106 L392 114 L382 104 Z" fill="#fff" opacity="0.9" />
          <path d="M505 60 L530 86 L515 82 L503 92 L492 80 L484 82 Z" fill="#fff" opacity="0.92" />
          {/* Near range. */}
          <path
            d="M360 190 L470 112 L520 146 L600 88 L690 150 L740 120 L800 150 L800 210 L360 210 Z"
            fill={scene.near}
          />
          <path d="M600 88 L624 108 L610 104 L598 114 L587 104 L578 106 Z" fill="#fff" opacity="0.88" />
          {/* Hills. */}
          <path
            d="M0 196 C120 160 240 178 360 168 C470 158 560 176 680 160 C730 154 770 150 800 150 L800 210 L0 210 Z"
            fill={scene.hillBack}
          />
          <path d="M0 210 L0 200 C140 186 280 200 420 190 C560 180 660 176 800 166 L800 210 Z" fill={scene.hillFront} />
          {/* Pines. */}
          <g fill={scene.tree}>
            {PINES.map(([x, y, h]) => (
              <path key={x} d={`M${x} ${y - h} L${x + h * 0.32} ${y} L${x - h * 0.32} ${y} Z`} />
            ))}
          </g>
          {/* Hot-air balloon. */}
          <g transform="translate(705 30)">
            <path
              d="M0 0 C-26 0 -34 22 -28 38 C-22 52 -8 60 -6 70 L6 70 C8 60 22 52 28 38 C34 22 26 0 0 0 Z"
              fill={scene.balloon[0]}
            />
            <path
              d="M0 0 C-9 0 -12 22 -10 38 C-8 52 -4 60 -3 70 L3 70 C4 60 8 52 10 38 C12 22 9 0 0 0 Z"
              fill={scene.balloon[1]}
            />
            <path d="M-6 70 L-5 80 M6 70 L5 80" stroke={scene.tree} strokeWidth="1.5" />
            <rect x="-7" y="80" width="14" height="9" rx="2" fill={scene.tree} />
          </g>
        </svg>

        {/* Rolling hills along the whole width (stretches freely; no circles in it). */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 40"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-6 w-full"
        >
          <path d="M0 22 C140 6 260 18 400 12 C540 6 660 16 800 8 L800 40 L0 40 Z" fill={scene.hillBack} />
          <path d="M0 32 C160 22 300 34 460 26 C600 20 700 24 800 18 L800 40 L0 40 Z" fill={scene.hillFront} />
        </svg>
        <div className="relative flex h-full flex-col justify-between px-6 pt-6 pb-3 sm:px-8">
          <div>
            <p className="text-sm font-bold tracking-wide text-zinc-800/80 tabular-nums">{year}</p>
            <h1
              aria-live="polite"
              className="text-3xl leading-none font-extrabold tracking-tight text-zinc-900 sm:text-4xl"
            >
              {monthName}
            </h1>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
