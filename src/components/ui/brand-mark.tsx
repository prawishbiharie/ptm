import { useId } from "react";

/**
 * The PTM mark: a P with a check mark cut out of its bowl, on a rounded indigo tile. The same drawing as
 * `public/brand/logo-mark.svg`, inline so it needs no request and scales crisply. Decorative by default (the name
 * next to it says "PTM"); pass `label` where it stands alone.
 */
export function BrandMark({ size = 32, label, className }: { size?: number; label?: string; className?: string }) {
  // Each copy on a page needs its own gradient and mask ids.
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7480f5" />
          <stop offset="1" stopColor="#4552d1" />
        </linearGradient>
        <mask id={`k${id}`}>
          <rect width="256" height="256" fill="#fff" />
          <path d="M120 108 L135 123 L162 93" fill="none" stroke="#000" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
        </mask>
      </defs>
      <rect width="256" height="256" rx="60" fill={`url(#g${id})`} />
      <rect x="1" y="1" width="254" height="254" rx="59" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="2" />
      <g transform="translate(128 128) scale(1.1) translate(-128 -133)">
        <path d="M70 60 H138 A48 48 0 0 1 138 156 H102 V190 A16 16 0 0 1 86 206 H86 A16 16 0 0 1 70 190 Z" fill="#fff" mask={`url(#k${id})`} />
      </g>
    </svg>
  );
}
