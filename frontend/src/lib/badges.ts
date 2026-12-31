/** Headline and detail for a post about these badges. Same wording as the server's _badge_summary. */
export function badgeSummary(badges: { name: string; description: string }[]): { headline: string; detail: string } {
  if (badges.length === 1) return { headline: badges[0].name, detail: badges[0].description };
  const names = badges.map((b) => b.name);
  return {
    headline: `Earned ${names.length} badges`,
    detail: names.slice(0, 4).join(", ") + (names.length > 4 ? ` and ${names.length - 4} more` : ""),
  };
}
