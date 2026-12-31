import type { ReactElement, ReactNode } from "react";

/**
 * Flat illustrations standing in for member photos in mock data. Real posts
 * use the uploaded photo (data URL). Decorative, so hidden from AT; the post
 * text carries the meaning.
 */
export function PostPhoto({ src, alt }: { src: string; alt: string }) {
  if (src.startsWith("art:")) {
    const key = src.slice(4);
    const Art = ART[key] ?? ART.plate;
    return (
      <div role="img" aria-label={alt}>
        <Art />
      </div>
    );
  }
  return <img src={src} alt={alt} width={1080} height={810} loading="lazy" decoding="async" />;
}

const Svg = ({ children, bg }: { children: ReactNode; bg: string }) => (
  <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
    <rect width="400" height="300" fill={bg} />
    {children}
  </svg>
);

const ART: Record<string, () => ReactElement> = {
  bowl: () => (
    <Svg bg="oklch(0.42 0.05 60)">
      <rect y="0" width="400" height="300" fill="oklch(0.42 0.05 60)" />
      <path d="M0 210 L400 170 L400 300 L0 300Z" fill="oklch(0.37 0.05 55)" />
      <circle cx="200" cy="150" r="118" fill="oklch(0.93 0.01 90)" />
      <circle cx="200" cy="150" r="98" fill="oklch(0.86 0.04 85)" />
      <path d="M200 150 L200 52 A98 98 0 0 1 285 101Z" fill="oklch(0.84 0.06 95)" />
      <path d="M200 150 L285 101 A98 98 0 0 1 280 205Z" fill="oklch(0.7 0.13 60)" />
      <path d="M200 150 L280 205 A98 98 0 0 1 150 235Z" fill="oklch(0.68 0.16 145)" />
      <path d="M200 150 L150 235 A98 98 0 0 1 103 140Z" fill="oklch(0.62 0.19 30)" />
      <path d="M200 150 L103 140 A98 98 0 0 1 200 52Z" fill="oklch(0.95 0.01 100)" />
      {[[236, 120], [252, 140], [240, 158], [258, 170], [230, 175]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="8" fill="oklch(0.62 0.12 65)" />
      ))}
      {[[140, 175], [160, 195], [130, 200], [170, 215]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="16" height="12" rx="3" fill="oklch(0.72 0.2 30)" />
      ))}
      {[[150, 100], [170, 82], [130, 120], [180, 115]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="20" height="14" rx="2" fill="oklch(0.98 0.005 100)" stroke="oklch(0.88 0.01 100)" />
      ))}
      <path d="M190 150 q20 -30 40 -10 q-15 25 -40 10" fill="oklch(0.88 0.05 80)" />
    </Svg>
  ),
  oats: () => (
    <Svg bg="oklch(0.55 0.04 230)">
      <rect x="0" y="0" width="400" height="300" fill="oklch(0.52 0.04 230)" />
      <circle cx="175" cy="160" r="110" fill="oklch(0.94 0.01 90)" />
      <circle cx="175" cy="160" r="88" fill="oklch(0.82 0.05 80)" />
      {[[140, 130], [160, 175], [200, 140], [190, 195], [130, 180], [215, 170], [165, 110]].map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx="9" ry="6" fill="oklch(0.74 0.06 75)" transform={`rotate(${i * 37} ${x} ${y})`} />
      ))}
      {[[150, 150], [175, 140], [200, 155], [185, 172]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="14" fill="oklch(0.93 0.07 95)" stroke="oklch(0.82 0.08 90)" strokeWidth="3" />
      ))}
      <circle cx="335" cy="95" r="44" fill="oklch(0.95 0.01 90)" />
      <circle cx="335" cy="95" r="34" fill="oklch(0.5 0.07 55)" />
      <ellipse cx="327" cy="88" rx="12" ry="7" fill="oklch(0.6 0.06 60)" />
      <rect x="290" y="190" width="14" height="90" rx="7" fill="oklch(0.9 0.01 90)" transform="rotate(-20 297 235)" />
    </Svg>
  ),
  plate: () => (
    <Svg bg="oklch(0.32 0.03 150)">
      <circle cx="200" cy="150" r="125" fill="oklch(0.95 0.005 90)" />
      <circle cx="200" cy="150" r="104" fill="oklch(0.9 0.008 90)" />
      <path d="M130 120 q60 -40 130 -5 q10 40 -30 55 q-70 15 -100 -50Z" fill="oklch(0.72 0.14 40)" />
      <path d="M145 125 q55 -25 105 0" stroke="oklch(0.82 0.08 50)" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M150 145 q50 -20 95 2" stroke="oklch(0.82 0.08 50)" strokeWidth="5" fill="none" strokeLinecap="round" />
      {[[150, 200], [175, 215], [200, 205], [225, 218], [250, 200], [190, 228]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="15" fill="oklch(0.8 0.1 85)" stroke="oklch(0.7 0.11 70)" strokeWidth="3" />
      ))}
      {Array.from({ length: 7 }).map((_, i) => (
        <rect key={i} x={262 + (i % 2) * 6} y={110 + i * 12} width="48" height="7" rx="3.5" fill="oklch(0.6 0.14 145)" transform={`rotate(${-25 + i * 4} 285 ${115 + i * 12})`} />
      ))}
      <path d="M118 105 l18 -6" stroke="oklch(0.88 0.12 105)" strokeWidth="10" strokeLinecap="round" />
    </Svg>
  ),
  trail: () => (
    <Svg bg="oklch(0.78 0.08 70)">
      <circle cx="300" cy="110" r="38" fill="oklch(0.93 0.09 90)" />
      <path d="M0 190 L70 120 L130 165 L210 90 L300 170 L360 130 L400 160 L400 300 L0 300Z" fill="oklch(0.5 0.06 280)" />
      <path d="M0 220 L90 170 L170 205 L260 160 L340 200 L400 185 L400 300 L0 300Z" fill="oklch(0.42 0.07 160)" />
      <path d="M0 260 L120 230 L250 250 L400 225 L400 300 L0 300Z" fill="oklch(0.34 0.06 150)" />
      <path d="M215 300 C 220 270, 175 262, 190 240 S 230 225, 222 215" stroke="oklch(0.82 0.05 70)" strokeWidth="14" fill="none" strokeLinecap="round" />
      {[[60, 245], [90, 252], [330, 240], [365, 236]].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y} l-12 24 h24Z`} fill="oklch(0.3 0.06 150)" />
      ))}
    </Svg>
  ),
};
