// Live FanDuel Sportsbook odds (public sbapi JSON the web client uses; no key).
// Ported from the user's fanduel_odds_scraper.py. Every caller handles null/empty.
import { sampleGames, type BookLine, type Game, type LeagueId } from "./sports";
import type { LiveProp } from "./stats.server";

const AK = "FhMFpcPWXMeyZxOx";
const BASE = "https://sbapi.nj.sportsbook.fanduel.com/api";
const PAGE: Record<LeagueId, string> = { nba: "nba", nfl: "nfl", ncaaf: "ncaaf", ncaab: "ncaab", nhl: "nhl", mlb: "mlb", soccer: "soccer" };
const COMMON = "currencyCode=USD&exchangeLocale=en_US&includePrices=true&language=en&regionCode=NAMERICA";

type Runner = { runnerName?: string; handicap?: number; result?: { type?: string }; winRunnerOdds?: { americanDisplayOdds?: { americanOddsInt?: number } } };
type FdMarket = { eventId?: number; marketName?: string; marketType?: string; runners?: Runner[] };
type FdEvent = { eventId: number; name: string; openDate?: string };
type FdPage = { attachments?: { events?: Record<string, FdEvent>; markets?: Record<string, FdMarket> } };

const cache = new Map<string, { at: number; v: FdPage | null }>();
async function fd(path: string, ttl: number): Promise<FdPage | null> {
  const url = `${BASE}${path}&_ak=${AK}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.v;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36", Accept: "application/json", Origin: "https://sportsbook.fanduel.com", Referer: "https://sportsbook.fanduel.com/" } });
    if (!res.ok) { console.error("FanDuel fetch failed", res.status); return null; }
    const v = (await res.json()) as FdPage;
    cache.set(url, { at: Date.now(), v });
    return v;
  } catch (e) { console.error("FanDuel fetch error", e); return null; }
}

const KEYS: [RegExp, string][] = [[/^\d(st|nd|rd|th) quarter/i, ""], [/pass(ing)? yards/i, "player_pass_yds"], [/rush(ing)? yards/i, "player_rush_yds"], [/receiving yards/i, "player_reception_yds"], [/receptions/i, "player_receptions"], [/three|3-?pt|threes/i, "player_threes"], [/rebounds/i, "player_rebounds"], [/assists/i, "player_assists"], [/steals/i, "player_steals"], [/blocks/i, "player_blocks"], [/shots on goal/i, "player_shots_on_goal"], [/goals/i, "player_goals"], [/strikeouts/i, "player_strikeouts"], [/total bases/i, "player_total_bases"], [/rbi/i, "player_rbis"], [/hits/i, "player_hits"], [/points/i, "player_points"]];
const keyFor = (market: string) => KEYS.find(([r]) => r.test(market))?.[1] ?? "";
const price = (r?: Runner) => r?.winRunnerOdds?.americanDisplayOdds?.americanOddsInt;
const etDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const abbr = (n: string) => { const p = n.split(" "); return (p.length > 1 ? p.map((x) => x[0]).join("") : n.slice(0, 3)).toUpperCase().slice(0, 4); };
const split = (name: string) => { const m = name.split(/\s+(?:@|vs\.?|v)\s+/i); return m.length === 2 ? { away: m[0]!.trim(), home: m[1]!.trim() } : null; };

async function board(league: LeagueId, day?: string) {
  const page = await fd(`/content-managed-page?${COMMON}&timezone=America/New_York&page=CUSTOM&customPageId=${PAGE[league]}`, 2 * 60_000);
  const a = page?.attachments;
  if (!a?.events) return null;
  const events = Object.values(a.events).filter((e) => split(e.name) && !/[()]/.test(e.name) && e.openDate && (!day || etDay(e.openDate) === day));
  return { events, markets: Object.values(a.markets ?? {}) };
}

export async function fanduelGames(league: LeagueId, day: string): Promise<Game[] | null> {
  const b = await board(league, day);
  if (!b) return null;
  const stats = sampleGames(league, day)[0]?.stats ?? { homeL10: 50, awayL10: 50, h2hHome: 50, overL10: 50 };
  return b.events.map((e) => {
    const t = split(e.name)!;
    const line: BookLine = { book: "fanduel" };
    for (const m of b.markets.filter((x) => x.eventId === e.eventId)) {
      const rs = m.runners ?? [];
      const by = (k: string) => rs.find((r) => r.result?.type === k);
      const n = (m.marketName ?? "").toLowerCase();
      if (/^(moneyline|match odds|regular time match odds|3-way moneyline)$/.test(n)) {
        const h = price(by("HOME")), a = price(by("AWAY")), d = price(by("DRAW"));
        if (h != null && a != null) line.ml = { home: h, away: a, ...(d != null ? { draw: d } : {}) };
      } else if (/^(spread|puck line|run line|point spread|handicap)$/.test(n)) {
        const h = by("HOME"), a = by("AWAY");
        if (price(h) != null && price(a) != null) line.spread = { home: { point: h!.handicap ?? 0, price: price(h)! }, away: { point: a!.handicap ?? 0, price: price(a)! } };
      } else if (/^total (points|goals|runs)$|^total$/.test(n)) {
        const o = by("OVER"), u = by("UNDER");
        if (price(o) != null && price(u) != null) line.total = { over: { point: o!.handicap ?? 0, price: price(o)! }, under: { point: u!.handicap ?? 0, price: price(u)! } };
      }
    }
    return { id: `fd-${e.eventId}`, league, commence: e.openDate!, lines: [line], betPctHome: 50, stats,
      home: { name: t.home, abbr: abbr(t.home), record: "" }, away: { name: t.away, abbr: abbr(t.away), record: "" } };
  });
}

// Player Over/Under props from each game's "popular" board (cached 5 min).
export async function fanduelProps(league: LeagueId, day: string): Promise<LiveProp[]> {
  const b = await board(league, day);
  if (!b) return [];
  const out: LiveProp[] = [];
  await Promise.all(b.events.slice(0, 12).map(async (e) => {
    const t = split(e.name)!;
    const ep = await fd(`/event-page?${COMMON}&priceHistory=0&eventId=${e.eventId}&tab=popular`, 5 * 60_000);
    for (const m of Object.values(ep?.attachments?.markets ?? {})) {
      const name = m.marketName ?? "";
      const dash = name.indexOf(" - ");
      if (dash < 0 || /alt /i.test(name)) continue;
      const player = name.slice(0, dash).trim(), market = name.slice(dash + 3).replace(/\bYds\b/, "Yards").trim();
      const o = m.runners?.find((r) => / Over$/.test(r.runnerName ?? "")), u = m.runners?.find((r) => / Under$/.test(r.runnerName ?? ""));
      const op = price(o), up = price(u);
      if (!o || o.handicap == null || (op == null && up == null)) continue;
      const id = `fd-${player}-${market}-${o.handicap}`.toLowerCase().replace(/[^a-z0-9.]+/g, "-");
      out.push({ id, league, home: t.home, away: t.away, player, market, marketKey: keyFor(market), line: o.handicap,
        ...(op != null ? { over: { price: op, book: "fanduel" } } : {}), ...(up != null ? { under: { price: up, book: "fanduel" } } : {}),
        matchup: `${abbr(t.away)} @ ${abbr(t.home)}`, commence: e.openDate!, books: [{ book: "fanduel", ...(op != null ? { over: op } : {}), ...(up != null ? { under: up } : {}) }] });
    }
  }));
  return out.sort((a, c) => a.commence.localeCompare(c.commence) || a.player.localeCompare(c.player));
}
