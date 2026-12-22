export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" stroke="none" fill="var(--green)" />
      <path
        d="M18 36c0-14 28 5 28-9M18 36l7 8m21-17-7-8"
        stroke="var(--on-green)"
        strokeWidth="4.5"
      />
      <circle
        cx="23"
        cy="20"
        r="5"
        stroke="none"
        fill="color-mix(in srgb, var(--on-green) 54%, var(--warning))"
      />
    </svg>
  );
}
