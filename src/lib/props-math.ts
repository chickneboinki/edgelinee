// Pure helpers for player-prop hit rates and team trends.
export type Side = "Over" | "Under";

/** % of games (most recent first) that cleared the line on the given side. Null when no games. */
export function hitRate(values: number[], line: number, side: Side, n?: number): number | null {
  const s = n ? values.slice(0, n) : values;
  if (s.length === 0) return null;
  const hits = s.filter((v) => (side === "Over" ? v > line : v < line)).length;
  return Math.round((hits / s.length) * 100);
}

/** Parse ESPN stat cells like "4-7" (made-attempted) or "25". */
export function statValue(cell: string | undefined): number {
  if (!cell) return 0;
  const n = parseFloat(cell.split("-")[0] ?? "0");
  return Number.isFinite(n) ? n : 0;
}
