import { LEAGUES, sampleGames, type BookLine, type Game, type GamesResult, type LeagueId } from "./sports";

type OddsApiEvent = {
  id: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: { key: string; markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[];
};

const abbr = (name: string) => {
  const parts = name.split(" ");
  return (parts.length > 1 ? parts.map((p) => p[0]).join("") : name.slice(0, 3)).toUpperCase().slice(0, 4);
};

function mapEvent(league: LeagueId, e: OddsApiEvent): Game {
  const lines: BookLine[] = e.bookmakers.map((b) => {
    const line: BookLine = { book: b.key };
    for (const m of b.markets) {
      const find = (n: string) => m.outcomes.find((o) => o.name === n);
      if (m.key === "h2h") {
        const h = find(e.home_team), a = find(e.away_team), d = find("Draw");
        if (h && a) line.ml = { home: h.price, away: a.price, ...(d ? { draw: d.price } : {}) };
      } else if (m.key === "spreads") {
        const h = find(e.home_team), a = find(e.away_team);
        if (h && a) line.spread = { home: { point: h.point ?? 0, price: h.price }, away: { point: a.point ?? 0, price: a.price } };
      } else if (m.key === "totals") {
        const o = find("Over"), u = find("Under");
        if (o && u) line.total = { over: { point: o.point ?? 0, price: o.price }, under: { point: u.point ?? 0, price: u.price } };
      }
    }
    return line;
  });
  const stats = sampleGames(league, e.commence_time.slice(0, 10))[0]?.stats ?? { homeL10: 50, awayL10: 50, h2hHome: 50, overL10: 50 };
  return {
    id: e.id, league, commence: e.commence_time, lines, betPctHome: 50, stats,
    home: { name: e.home_team, abbr: abbr(e.home_team), record: "" },
    away: { name: e.away_team, abbr: abbr(e.away_team), record: "" },
  };
}

export async function loadGames(league: LeagueId, day: string): Promise<GamesResult> {
  const key = process.env["ODDS_API_KEY"];
  const meta = LEAGUES.find((l) => l.id === league);
  if (!key || !meta) return { games: sampleGames(league, day), live: false };
  try {
    const url = `https://api.the-odds-api.com/v4/sports/${meta.oddsKey}/odds?regions=us,us2&markets=h2h,spreads,totals&oddsFormat=american&apiKey=${key}`;
    const res = await fetch(url);
    if (!res.ok) {
      console.error("Odds API error", res.status, await res.text());
      return { games: sampleGames(league, day), live: false, error: "Live odds are unavailable right now — showing sample lines." };
    }
    const events = (await res.json()) as OddsApiEvent[];
    return { games: events.map((e) => mapEvent(league, e)), live: true };
  } catch (err) {
    console.error("Odds API fetch failed", err);
    return { games: sampleGames(league, day), live: false, error: "Live odds are unavailable right now — showing sample lines." };
  }
}
