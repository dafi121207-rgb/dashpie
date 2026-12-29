export function DashpieLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="9" fill="#202122" stroke="#343637" strokeWidth="1.25" />
      <path d="M16 7a9 9 0 1 0 8.56 11.75H16V7Z" fill="#F4F4F0" />
      <path d="M17.5 6.25A9 9 0 0 1 26 16.5h-8.5V6.25Z" fill="#B8E65A" />
    </svg>
  );
}
