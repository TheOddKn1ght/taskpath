import type { Status } from '../types.js';

const scenes = {
  today: (
    <>
      <circle cx="60" cy="31" r="14" fill="var(--warning)" opacity=".55" />
      <path d="M37 29h-6m58 0h-6M60 9V4M43 16l-4-4m38 4 4-4" stroke="var(--warning)" />
      <path d="M7 47q23-19 57-5t49 3v15H7Z" fill="var(--brand)" />
      <path d="M7 58q24 2 52-10t54-11v23H7Z" fill="currentColor" />
    </>
  ),
  week: (
    <>
      <path d="M5 41q24-11 60-3t50-5v27H5Z" fill="var(--brand)" />
      <path d="M5 56q33 0 57-10t53-3v17H5Z" fill="currentColor" />
      <path
        d="M53 36c-25 5 41 2 16 11-13 5-16 8-7 13H46c-1-8 9-10 20-14 18-6-38-5-13-10"
        fill="var(--column)"
      />
      <path
        d="M15 43l9-29 9 29Zm18-2 6-20 6 20Zm43 2 8-27 8 27Zm12-4 9-33 10 33Z"
        fill="currentColor"
      />
    </>
  ),
  later: (
    <>
      <path
        d="M8 48q24 13 32-1c9-16-16-16-10-1q9 18 42-9"
        stroke="currentColor"
        strokeDasharray="3 5"
      />
      <path d="M51 25 106 8 87 49 73 35 64 43 63 31Z" fill="var(--brand)" />
      <path d="m63 31 43-23-33 27-9 8Z" fill="currentColor" />
      <path d="m70 31 36-23-19 41Z" fill="var(--accent)" />
    </>
  ),
  done: (
    <>
      <path d="m8 60 28-32 31 32Zm50 0 37-30 20 30Z" fill="var(--brand)" />
      <path d="M65 31V4" stroke="currentColor" />
      <path d="M65 4q6-3 13 0t13 0v12q-6 3-13 0t-13 0Z" fill="var(--warning)" opacity=".75" />
      <path d="m32 60 33-38 32 38Z" fill="currentColor" />
      <path d="m48 42 17-20 16 19-13-5-6 6-4-4Z" fill="var(--surface)" />
    </>
  ),
};

export function ColumnArt({ status }: { status: Status }) {
  return (
    <svg className="column-art" viewBox="0 0 120 64" aria-hidden="true" stroke="none">
      {scenes[status]}
    </svg>
  );
}
