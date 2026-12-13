// Builds parlay candidates from real games/props, then lets the AI pick legs from them.
import { streamResponse } from "@lovable.dev/ai-gateway";
import { loadGames } from "./odds.server";
import { loadPlayerLog, loadProps, withModel } from "./stats.server";
import { hitRate } from "./props-math";
import { impliedProb } from "./odds-math";
import { parlayAmerican, parlayChance, parlayPayout, type ParlayLeg } from "./parlay";
import type { LeagueId } from "./sports";

const PROPS_PER_LEAGUE = 40;

async function candidates(leagues: LeagueId[], day: string): Promise<ParlayLeg[]> {
  const out: ParlayLeg[] = [];
  await Promise.all(leagues.map(async (league) => {
    const [g, p] = await Promise.all([withModel(league, await loadGames(league, day)).catch(() => null), loadProps(league, day).catch(() => null)]);
    for (const game of g?.games ?? []) {
      if (game.status?.state === "post") continue;
      const ml = game.lines.find((l) => l.ml)?.ml;
      if (!ml) continue;
      for (const side of ["home", "away"] as const) {
        const team = game[side];
        const prob = game.model?.[side] ?? impliedProb(ml[side]);
        out.push({ id: `ml:${game.id}:${side}`, league, kind: "moneyline", label: `${team.name} ML`, detail: `${game.away.abbr} @ ${game.home.abbr}`, price: ml[side], prob });
      }
    }
    const props = (p?.props ?? []).filter((x) => !x.result).slice(0, PROPS_PER_LEAGUE);
    await Promise.all(props.map(async (x) => {
      const log = x.history ? { games: x.history } : await loadPlayerLog(x.league, x.player, x.marketKey).catch(() => null);
      const vals = (log?.games ?? []).map((v) => v.value);
      if (vals.length < 5) return;
      for (const side of ["Over", "Under"] as const) {
        const price = x.books.map((b) => (side === "Over" ? b.over : b.under)).find((v) => typeof v === "number");
        if (price === undefined) continue;
        const l5 = hitRate(vals, x.line, side, 5), l10 = hitRate(vals, x.line, side, 10);
        const prob = Math.min(0.95, 0.5 * impliedProb(price) + 0.5 * ((0.4 * (l5 ?? 0) + 0.6 * (l10 ?? l5 ?? 0)) / 100));
        out.push({ id: `pp:${x.id}:${side}`, league, kind: "prop", label: `${x.player} ${side} ${x.line} ${x.market}`, detail: x.matchup, price, prob, l5, l10 });
      }
    }));
  }));
  return out;
}

export type ParlayResult = { legs: ParlayLeg[]; note: string; stake: number; payout: number; odds: number; chance: number; error?: string };

export async function buildParlay(leagues: LeagueId[], day: string, ask: string, stake: number): Promise<ParlayResult> {
  const pool = await candidates(leagues, day);
  const empty = { legs: [], stake, payout: 0, odds: 0, chance: 0 };
  if (pool.length === 0) return { ...empty, note: "No open games or props for those sports on this day." };
  const list = pool.map((c) => `${c.id} | ${c.league} | ${c.kind} | ${c.label} | ${c.detail} | ${c.price} | chance ${(c.prob * 100).toFixed(0)}%${c.kind === "prop" ? ` | L5 ${c.l5}% L10 ${c.l10}%` : ""}`).join("\n");
  let text = "";
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6.1-sol",
      instructions: "You build sports parlays. Pick legs ONLY from the candidate list by exact id. Follow the user's request (sports, bet types, hit-rate rules, leg count, up to 25 legs). Never pick both sides of the same bet or two legs that contradict. Favor high chance legs unless asked otherwise. Write a short note (1-2 sentences) on why.",
      input: [{ role: "user", content: `Request: ${ask}\n\nCandidates (id | league | type | bet | game | odds | chance | hit rates):\n${list}` }],
      text: { format: { type: "json_schema", name: "parlay", strict: true, schema: { type: "object", additionalProperties: false, required: ["ids", "note"], properties: { ids: { type: "array", items: { type: "string" } }, note: { type: "string" } } } } },
    });
    for await (const ev of stream) if (ev.type === "response.output_text.delta") text += ev.delta;
  } catch (e) {
    console.error("parlay ai failed", e);
    return { ...empty, note: "", error: "The parlay builder is busy right now. Try again in a moment." };
  }
  let parsed: { ids?: string[]; note?: string } = {};
  try { parsed = JSON.parse(text) as typeof parsed; } catch { /* handled below */ }
  const byId = new Map(pool.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const legs = (parsed.ids ?? []).map((id) => byId.get(id)).filter((c): c is ParlayLeg => {
    if (!c) return false;
    const base = c.id.replace(/:(home|away|Over|Under)$/, "");
    if (seen.has(base)) return false;
    seen.add(base);
    return true;
  }).slice(0, 25);
  if (legs.length === 0) return { ...empty, note: parsed.note || "Couldn't find legs that match that. Try loosening the rules." };
  const prices = legs.map((l) => l.price);
  return { legs, note: parsed.note ?? "", stake, payout: parlayPayout(stake, prices), odds: parlayAmerican(prices), chance: parlayChance(legs.map((l) => l.prob)) };
}
