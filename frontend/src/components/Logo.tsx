/** The mark: a rounded square with two caption bars. Colours follow the theme (see index.css). */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" focusable="false">
      <rect className="logo-ground" width="34" height="34" rx="7" />
      <rect className="logo-bars" x="7" y="17" width="20" height="4" rx="1" />
      <rect className="logo-bars" x="10" y="24" width="14" height="4" rx="1" />
    </svg>
  );
}
