import { useId } from 'react';

/**
 * Brand mark: three diagram nodes linked into an "A" (Architecture).
 * The outlined node stands for a shape linked to an asset.
 * Colours come from the brand tokens in global.css (CSS variables work in `style`, not in SVG attributes).
 * Favicon (src/app/favicon.ico) uses the same drawing; the 16px size is a simplified version.
 */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  // unique gradient id: several marks can be on one page
  const gid = `adp-logo-${useId().replace(/:/g, '')}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--color-brand-from)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-brand-to)' }} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${gid})`} />
      <g style={{ color: 'var(--color-on-brand)' }}>
        <path
          d="M16 12.5 10.6 19M16 12.5l5.4 6.5M12.3 17h7.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          opacity=".9"
        />
        <rect x="12.75" y="6.25" width="6.5" height="6.5" rx="1.8" fill="currentColor" />
        <rect x="5.5" y="19" width="7" height="7" rx="1.9" fill="currentColor" />
        <rect x="20.4" y="19.9" width="5.2" height="5.2" rx="1.3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </g>
    </svg>
  );
}

/** Mark + wordmark. `tone="dark"` is for the navy header, `"light"` for white pages (e.g. sign-in). */
export function Logo({ tone = 'dark', size = 28 }: { tone?: 'dark' | 'light'; size?: number }) {
  const main = tone === 'dark' ? 'var(--color-header-text)' : 'var(--color-text)';
  const soft = tone === 'dark' ? 'var(--color-header-text-soft)' : 'var(--color-text-muted)';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <LogoMark size={size} />
      <span
        style={{
          fontFamily: 'var(--font-head)',
          fontWeight: 600,
          fontSize: 15,
          letterSpacing: '-0.01em',
          color: main,
          whiteSpace: 'nowrap',
        }}
      >
        Architecture <span style={{ color: soft, fontWeight: 500 }}>Platform</span>
      </span>
    </span>
  );
}
