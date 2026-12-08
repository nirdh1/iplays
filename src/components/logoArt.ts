/**
 * The iPlays mark, as plain SVG markup shared by the React logo and the generated files
 * (favicon, PWA icons, brand/*.svg): the violet-to-cyan square with an italic "i" whose dot is
 * one ball drawn as white line art (half football, half basketball, see-through inside). Coordinates are in a 1024 box. scripts/build-logo.mjs writes the files from here.
 */

/** The ball in a 200 box (centre 100,100, radius 92): white line art only, see-through inside (user 2026-12-08:
 * "transparent, no colours"). Left half football (pentagon + seams), right half basketball seams. */
export function ballSvg(id: string): string {
  const ink = '#ffffff';
  return `
  <defs>
    <clipPath id="${id}-l"><rect x="0" y="0" width="100" height="200"/></clipPath>
    <clipPath id="${id}-r"><rect x="100" y="0" width="100" height="200"/></clipPath>
    <clipPath id="${id}-c"><circle cx="100" cy="100" r="92"/></clipPath>
  </defs>
  <g clip-path="url(#${id}-c)" fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">
    <g clip-path="url(#${id}-l)" stroke-width="7">
      <polygon points="58,62 91,86 79,125 37,125 25,86" fill="${ink}"/>
      <polygon points="0,10 36,4 46,30 20,48 -6,36"/>
      <polygon points="-4,150 22,140 44,162 32,196 0,198"/>
      <path d="M58 62 L46 30"/><path d="M25 86 L4 84"/><path d="M37 125 L26 143"/><path d="M79 125 L86 160"/><path d="M91 86 L100 80"/>
    </g>
    <g clip-path="url(#${id}-r)" stroke-width="8">
      <path d="M100 100 H200"/>
      <path d="M128 10 Q176 100 128 190"/>
    </g>
    <path d="M100 0 V200" stroke-width="8"/>
  </g>
  <circle cx="100" cy="100" r="92" fill="none" stroke="${ink}" stroke-width="10"/>`;
}

/** The full square mark (1024 box). rounded=false for a maskable icon background without corners. */
export function markSvg(id: string, opts: { rounded?: boolean } = {}): string {
  const rx = opts.rounded === false ? 0 : 228;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="iPlays">
  <defs>
    <linearGradient id="${id}-g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8a5cff"/>
      <stop offset="1" stop-color="#3ec5ff"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="${rx}" fill="url(#${id}-g)"/>
  <g transform="translate(118 0) skewX(-12)" fill="#fff">
    <rect x="440" y="500" width="150" height="372" rx="75"/>
  </g>
  <g transform="translate(388 128) scale(1.72)">${ballSvg(id)}
  </g>
</svg>`;
}
