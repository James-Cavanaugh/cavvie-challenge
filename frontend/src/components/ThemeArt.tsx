import type { ReactNode } from "react";
import type { VisualTheme } from "../theme/appearance";

const STARS: [number, number, number][] = [[22, 28, 2], [52, 16, 1.4], [70, 46, 2.6], [104, 30, 1.8], [128, 58, 2.2], [142, 20, 1.5], [38, 70, 1.8], [92, 78, 2]];
const LINKS: [number, number][] = [[0, 1], [0, 2], [1, 2], [2, 3], [3, 4], [3, 5], [2, 6], [2, 7], [4, 7]];

/** Small still pictures of each theme, drawn in the current palette. */
const ART: Record<VisualTheme, ReactNode> = {
  summit: (
    <g fill="none" stroke="var(--volt)" strokeWidth="1.2">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} opacity={0.95 - i * 0.14} d={`M${104 - i * 17} ${44 - i * 7}c${10 + i * 7} ${-12 - i * 4} ${34 + i * 13} ${-8 - i * 3} ${36 + i * 16} ${8 + i * 3}s${-16 - i * 5} ${24 + i * 8} ${-32 - i * 13} ${20 + i * 8}s${-14 - i * 8} ${-16 - i * 6} ${-4 - i * 3} ${-28 - i * 11}z`} />
      ))}
    </g>
  ),
  flow: (
    <g fill="none" stroke="var(--volt)" strokeLinecap="round">
      <path d="M-10 74C30 30 60 96 100 52S150 30 176 40" strokeWidth="30" opacity="0.16" />
      <path d="M-10 62C30 22 64 84 104 42S150 22 176 30" strokeWidth="16" opacity="0.3" />
      <path d="M-10 52C30 14 68 72 108 34S150 14 176 22" strokeWidth="5" opacity="0.75" />
    </g>
  ),
  signal: (
    <g>
      <path d="M0 20H160M0 40H160M0 60H160M0 80H160M20 0V100M40 0V100M60 0V100M80 0V100M100 0V100M120 0V100M140 0V100" stroke="var(--volt)" strokeWidth="0.7" opacity="0.35" />
      <path d="M100 20h20v20h-20zM40 60h20v20h-20z" fill="var(--volt)" opacity="0.3" />
      <path d="M52 40H120V60H150" fill="none" stroke="var(--volt)" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  ),
  constellation: (
    <g fill="var(--volt)">
      {LINKS.map(([a, b]) => (
        <line key={`${a}-${b}`} x1={STARS[a][0]} y1={STARS[a][1]} x2={STARS[b][0]} y2={STARS[b][1]} stroke="var(--volt)" strokeWidth="0.8" opacity="0.4" />
      ))}
      {STARS.map(([x, y, r]) => (
        <circle key={x} cx={x} cy={y} r={r} />
      ))}
    </g>
  ),
  eclipse: (
    <g>
      <path d="M128 18L10 100H64zM128 18L86 100h34z" fill="var(--volt)" opacity="0.13" />
      <circle cx="128" cy="18" r="35" fill="var(--volt)" opacity="0.28" />
      <circle cx="128" cy="18" r="30" fill="var(--ground)" stroke="var(--volt)" strokeWidth="2" />
    </g>
  ),
  momentum: (
    <g fill="var(--volt)">
      <path d="M64 100L112 0h34L98 100z" opacity="0.2" />
      <path d="M104 100L152 0h16v14L127 100z" opacity="0.65" />
      <path d="M22 100L70 0h9L31 100z" opacity="0.4" />
    </g>
  ),
  focus: (
    <g fill="var(--surface-high)">
      <rect x="44" y="24" width="72" height="24" rx="5" />
      <rect x="44" y="54" width="72" height="24" rx="5" />
      <circle cx="54" cy="36" r="4" fill="var(--volt)" />
    </g>
  ),
};

export function ThemeArt({ theme }: { theme: VisualTheme }) {
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {ART[theme]}
    </svg>
  );
}
