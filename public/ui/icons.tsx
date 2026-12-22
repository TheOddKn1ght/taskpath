import type { ReactNode } from 'react';
const paths: Record<string, ReactNode> = {
  agenda: <path d="M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2" strokeWidth="2" />,
  play: <path d="M7 4v16l13-8Z" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3" />,
  palette: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.6-3.2A2.4 2.4 0 0 1 16.5 14H18c2 0 3-1.6 3-3.4C21 6.4 16.9 3 12 3Z" />
      <path d="M7 12h.01M9 8h.01M14 7h.01M17 10h.01" strokeWidth="2.6" />
    </>
  ),
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  sync: (
    <>
      <path d="M20 7a9 9 0 0 0-15-2L2 8m0-5v5h5M4 17a9 9 0 0 0 15 2l3-3m0 5v-5h-5" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="13" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>
  ),
  upload: <path d="M12 16V3m-4 4 4-4 4 4M4 16v4h16v-4" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="8" r="5" />
      <path d="m12 12 9 9m-5-5 3-3m-6 0 3-3" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="7" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  switch: <path d="M3 7h18m-4-4 4 4-4 4M21 17H3m4-4-4 4 4 4" />,
  restore: (
    <>
      <path d="M3 4v6h6M3 10a9 9 0 1 1 1 8" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6m0-10h.01" />
    </>
  ),
  'bell-off': (
    <>
      <path d="m3 3 18 18M9 5a6 6 0 0 1 9 5c0 2 .3 4 1 5M6 8v2c0 7-3 7-3 9h14M10 21h4" />
    </>
  ),
  focus: (
    <>
      <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  files: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v12h14V8M10 12h4" />
    </>
  ),
  sidebar: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
    </>
  ),
  board: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16m6-16v16" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  'check-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  check: (
    <>
      <path d="m5 12 4 4L19 6" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  stats: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16v-5m5 5V6m5 10v-8" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M16 3v4M8 3v4M3 11h18m-13 4h2m4 0h2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />
    </>
  ),
  sprout: (
    <>
      <path d="M12 21v-7C5 14 3 10 3 5c6 0 9 3 9 9 0-8 3-11 9-11 0 6-3 10-9 11M7 21h10" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.5.8-1.5 1.5-1.5 2m0 3h.01" />
    </>
  ),
  move: (
    <>
      <path d="M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4" />
    </>
  ),
  'arrow-up-right': (
    <>
      <path d="M6 18 18 6M6 6h12v12" />
    </>
  ),
  'arrow-right': (
    <>
      <path d="M4 12h16m-6-6 6 6-6 6" />
    </>
  ),
  later: (
    <>
      <path d="M8 9V5a4 4 0 0 1 8 0v4m-4-4v10m-4-4 4 4 4-4M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
    </>
  ),
  inbox: (
    <>
      <path d="m3 13 3-8h12l3 8v6H3zM3 13h5l2 3h4l2-3h5" />
    </>
  ),
  x: (
    <>
      <path d="m6 6 12 12M6 18 18 6" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
    </>
  ),
  grip: (
    <>
      <path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" strokeWidth="3" />
    </>
  ),
  more: (
    <>
      <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />
    </>
  ),
  edit: (
    <>
      <path d="m15 4 5 5M4 20l5-1L21 7l-4-4L5 15z" />
    </>
  ),
  up: (
    <>
      <path d="M12 20V4m-6 6 6-6 6 6" />
    </>
  ),
  down: (
    <>
      <path d="M12 4v16m-6-6 6 6 6-6" />
    </>
  ),
};
export function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {paths[name] || paths.inbox}
    </svg>
  );
}
