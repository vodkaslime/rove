import { symbolPaths, wordmarkPaths } from './brand-artwork.js'

/** One accessible identity; the approved paths need no font or network request. */
export function Brand({ className = '' }: { className?: string }) {
  return <span className={`rove-brand ${className}`} role="img" aria-label="Rove">
    <svg className="brand-symbol" viewBox="0 0 64 64" width="24" height="24" aria-hidden="true" focusable="false">
      {symbolPaths.map((path, index) => <path key={index} {...path} />)}
    </svg>
    <svg className="brand-wordmark" viewBox="-2 12 208 59" width="50" height="14" aria-hidden="true" focusable="false">
      {wordmarkPaths.map((path, index) => <path key={index} {...path} />)}
    </svg>
  </span>
}
