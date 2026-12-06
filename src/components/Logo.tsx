/**
 * iPlays logo (Pro Night brand): a violet-to-cyan square with an italic "i", and the
 * "iPlays" wordmark. One component for every screen (studio, login, splash, the team
 * screens), so the brand never splits. tone: 'navy' = dark ink for light backgrounds,
 * 'white' = for dark backgrounds.
 */
interface LogoProps {
  height?: number;
  tone?: 'navy' | 'white';
  className?: string;
}

export function Logo({ height = 28, tone = 'navy', className }: LogoProps) {
  return (
    <span
      className={className}
      role="img"
      aria-label="iPlays"
      style={{ direction: 'ltr', display: 'inline-flex', alignItems: 'center', gap: Math.round(height * 0.26), height }}
    >
      <LogoSymbol size={height} />
      <b
        aria-hidden="true"
        style={{ font: `800 ${Math.round(height * 0.62)}px/1 Rubik, system-ui, sans-serif`, letterSpacing: '-0.2px', color: tone === 'white' ? '#fff' : 'inherit' }}
      >
        iPlays
      </b>
    </span>
  );
}

/** Square symbol (the "i" on the brand gradient) for avatars, splash, small spaces. variant is kept for older callers. */
export function LogoSymbol({ size = 40 }: { size?: number; variant?: 'dark' | 'light' }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.27), flex: 'none',
        background: 'linear-gradient(135deg, #8a5cff, #3ec5ff)', color: '#fff',
        display: 'inline-grid', placeItems: 'center',
        font: `italic 900 ${Math.round(size * 0.6)}px/1 Rubik, system-ui, sans-serif`,
      }}
    >
      i
    </span>
  );
}
