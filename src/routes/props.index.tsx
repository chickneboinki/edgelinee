import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { SlidersHorizontal, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { DataNotice, Empty, LeagueTabs, OddsButton, PageHeader, Pills, DayPicker, ResultBadge } from "@/components/app/ui";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { fmtDay, fmtTime, todayISO } from "@/lib/dates";
import type { Side } from "@/lib/props-math";
import { insight, type Insight } from "@/lib/prop-insight";
import { InsightBadges } from "@/components/app/insight-badges";
import { formatAmerican } from "@/lib/odds-math";
import { logQuery, propsQuery, teamTableQuery } from "@/lib/props-queries";
import { bookName, LEAGUES, type LeagueId } from "@/lib/sports";
import type { LiveProp } from "@/lib/stats.server";

const isLeague = (v: unknown): v is LeagueId => LEAGUES.some((l) => l.id === v);
type Range = "5" | "10" | "20";
type Sort = "score" | "hit" | "odds" | "time";
const rangeKey = { "5": "l5", "10": "l10", "20": "l20" } as const;

export const Route = createFileRoute("/props/")({
  validateSearch: (s: Record<string, unknown>): { league?: LeagueId; day?: string } => ({
    ...(isLeague(s["league"]) ? { league: s["league"] } : {}),
    ...(typeof s["day"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["day"]) ? { day: s["day"] } : {}),
  }),
  loaderDeps: ({ search }) => ({ league: search.league ?? "nba", day: search.day ?? "" }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(propsQuery(deps.league, deps.day)),
  head: () => ({ meta: [{ title: "Player props — Edgeline" }, { name: "description", content: "Live player prop lines with real hit rates from recent games." }, { property: "og:title", content: "Player props — Edgeline" }, { property: "og:description", content: "Live player prop lines with real hit rates from recent games." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  errorComponent: () => <div className="p-10 text-center font-bold">Couldn't load props.</div>,
  notFoundComponent: () => <div className="p-10 text-center font-bold">Not found.</div>,
  component: PropsPage,
});

function PropsPage() {
  const { league = "nba", day = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(propsQuery(league, day));
  const [game, setGame] = useState("all");
  const matchups = [...new Set(data.props.map((p) => p.matchup))];
  const { data: table = [] } = useQuery(teamTableQuery(league));
  const [q, setQ] = useState("");
  const [range, setRange] = useState<Range>("10");
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<Side>("Over");
  const [plusOnly, setPlusOnly] = useState(false);
  const [hotOnly, setHotOnly] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [plusEv, setPlusEv] = useState(false);
  const [minHit, setMinHit] = useState("0");
  const [sort, setSort] = useState<Sort>("score");
  const [markets, setMarkets] = useState<string[]>([]);
  const [books, setBooks] = useState<string[]>([]);
  const allMarkets = [...new Set(data.props.map((p) => p.market))];
  const allBooks = [...new Set(data.props.flatMap((p) => p.books.map((b) => b.book)))];
  const [shown, setShown] = useState(60);
  const visible = useMemo(() => new Set(data.props.filter((p) => (game === "all" || p.matchup === game) && `${p.player} ${p.market}`.toLowerCase().includes(q.toLowerCase())).slice(0, minHit === "0" ? shown : Math.max(shown, 200)).map((p) => p.id)), [data.props, game, q, shown, minHit]);
  const logs = useQueries({ queries: data.props.map((p) => ({ ...logQuery(p.league, p.player, p.marketKey), enabled: !p.history && !!p.marketKey && visible.has(p.id) })) });
  const rows = data.props.map((p, i) => {
    const log = p.history ? { team: p.team ?? "", position: p.position ?? "", games: p.history } : logs[i]?.data;
    return { p, loading: !p.history && visible.has(p.id) && (logs[i]?.isFetching ?? false), i: insight(p, side, log, table, books) };
  });
  const hitOf = (r: (typeof rows)[number]) => r.i.rates[rangeKey[range]];
  const list = rows
    .filter(({ p }) => game === "all" || p.matchup === game)
    .filter(({ p }) => `${p.player} ${p.market}`.toLowerCase().includes(q.toLowerCase()))
    .filter(({ p, i }) => (p.projection || i.quote) && (!plusOnly || (i.quote?.price ?? -Infinity) > 0) && (markets.length === 0 || markets.includes(p.market)))
    .filter((r) => (!hotOnly || r.i.heat === "hot") && (!favOnly || r.i.grade === "favorable") && (!plusEv || (r.i.model?.ev ?? -1) > 0) && (minHit === "0" || (hitOf(r) ?? 0) >= Number(minHit)))
    .sort((a, b) => sort === "score" ? (b.i.model?.score ?? -1) - (a.i.model?.score ?? -1)
      : sort === "hit" ? (hitOf(b) ?? -1) - (hitOf(a) ?? -1)
      : sort === "odds" ? (b.i.quote?.price ?? -9999) - (a.i.quote?.price ?? -9999)
      : a.p.commence.localeCompare(b.p.commence));
  const active = [plusOnly, hotOnly, favOnly, plusEv, minHit !== "0"].filter(Boolean).length + markets.length + books.length;
  const loadingCount = logs.filter((l) => l.isFetching).length;
  const reset = () => { setPlusOnly(false); setHotOnly(false); setFavOnly(false); setPlusEv(false); setMinHit("0"); setMarkets([]); setBooks([]); };
  const leagueLabel = LEAGUES.find((l) => l.id === league)?.label;
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm font-bold ${on ? "border-primary bg-primary text-primary-foreground" : ""}`;
  const toggle = (set: React.Dispatch<React.SetStateAction<string[]>>, v: string) => set((x) => (x.includes(v) ? x.filter((y) => y !== v) : [...x, v]));
  return (
    <>
      <PageHeader title="Props" right={<DataNotice live={data.live} error={data.error} />}><LeagueTabs value={league} onChange={(l) => navigate({ to: ".", search: (prev) => ({ ...prev, league: l }) })} /></PageHeader>
      <div className="mx-auto max-w-6xl px-4">
        <div className="sticky top-0 z-30 -mx-4 space-y-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:top-14">
          <DayPicker value={day || todayISO()} onChange={(d) => { setGame("all"); navigate({ to: ".", search: (prev) => ({ ...prev, day: d }) }); }} />
          {matchups.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {["all", ...matchups].map((m) => <button key={m} onClick={() => setGame(m)} className={`shrink-0 ${chip(game === m)}`}>{m === "all" ? "All games" : m}</button>)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-w-48 flex-1 items-center gap-2 rounded-full border bg-card px-4 py-2"><Search className="size-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players…" className="w-full bg-transparent text-sm outline-hidden" /></label>
            <button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"><SlidersHorizontal className="size-4" />Filters{active > 0 && ` · ${active}`}</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Pills items={[{ id: "Over", label: "Over" }, { id: "Under", label: "Under" }]} value={side} onChange={setSide} />
            <Pills items={[{ id: "5", label: "L5" }, { id: "10", label: "L10" }, { id: "20", label: "L20" }]} value={range} onChange={setRange} />
            <button onClick={() => setHotOnly((v) => !v)} className={chip(hotOnly)}>🔥 Hot</button>
            <button onClick={() => setFavOnly((v) => !v)} className={chip(favOnly)}>Favorable matchup</button>
            <button onClick={() => setPlusEv((v) => !v)} className={chip(plusEv)}>+EV</button>
            <button onClick={() => { const on = !(minHit === "100" && range === "5"); setRange("5"); setMinHit(on ? "100" : "0"); }} className={chip(minHit === "100" && range === "5")}>💯 L5</button>
            <button onClick={() => { const on = !(minHit === "100" && range === "10"); setRange("10"); setMinHit(on ? "100" : "0"); }} className={chip(minHit === "100" && range === "10")}>💯 L10</button>
          </div>
        </div>
        {loadingCount > 0 && <p className="pt-3 text-xs font-bold text-muted-foreground">Crunching game logs… {loadingCount} left</p>}
        {list.length === 0 ? <Empty title={`There are currently no active player props for ${leagueLabel} matching your filters`} /> : (
          <div className="grid gap-3 py-4 md:grid-cols-2 lg:grid-cols-3">{list.slice(0, shown).map(({ p, i, loading }) => <PropCard key={p.id} p={p} side={side} range={range} i={i} loading={loading} day={day} />)}</div>
        )}
        {list.length > shown && <button onClick={() => setShown((n) => n + 60)} className="mb-4 w-full rounded-xl border py-2.5 text-sm font-bold">Show more ({list.length - shown} left)</button>}
        <p className="pb-6 text-xs text-muted-foreground">{data.live ? "Lines from The Odds API. Hit rates, streaks and defense ranks from real games (ESPN). Edgeline score blends recent hit rate with the books' no-vig price, adjusted for matchup." : "Season-average projections use current ESPN rosters and stats; sample lines are clearly labeled and are not sportsbook prices."}</p>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader><SheetTitle>Current filters</SheetTitle></SheetHeader>
          <div className="space-y-6 px-4 pb-6">
            <div><p className="mb-2 text-sm font-bold">Sort by</p><div className="flex flex-wrap gap-2">{([["score", "Edgeline score"], ["hit", "Hit rate"], ["odds", "Best odds"], ["time", "Start time"]] as const).map(([k, l]) => <button key={k} onClick={() => setSort(k)} className={chip(sort === k)}>{l}</button>)}</div></div>
            <div><p className="mb-2 text-sm font-bold">Minimum hit rate (L{range})</p><div className="flex flex-wrap gap-2">{["0", "60", "70", "80", "100"].map((v) => <button key={v} onClick={() => setMinHit(v)} className={chip(minHit === v)}>{v === "0" ? "Any" : v === "100" ? "100%" : `${v}%+`}</button>)}</div></div>
            <div><p className="mb-2 text-sm font-bold">Markets</p><div className="flex flex-wrap gap-2">{allMarkets.map((m) => <button key={m} onClick={() => toggle(setMarkets, m)} className={chip(markets.includes(m))}>{m}</button>)}</div></div>
            <div><p className="mb-2 text-sm font-bold">Sportsbooks</p><div className="flex flex-wrap gap-2">{allBooks.map((b) => <button key={b} onClick={() => toggle(setBooks, b)} className={chip(books.includes(b))}>{bookName(b)}</button>)}</div></div>
            <label className="flex items-center justify-between text-sm font-bold">Hot streaks only<Switch checked={hotOnly} onCheckedChange={setHotOnly} /></label>
            <label className="flex items-center justify-between text-sm font-bold">Favorable matchups only<Switch checked={favOnly} onCheckedChange={setFavOnly} /></label>
            <label className="flex items-center justify-between text-sm font-bold">Positive EV only<Switch checked={plusEv} onCheckedChange={setPlusEv} /></label>
            <label className="flex items-center justify-between text-sm font-bold">Plus-money only<Switch checked={plusOnly} onCheckedChange={setPlusOnly} /></label>
            <div className="flex gap-2"><button onClick={reset} className="flex-1 rounded-xl border py-2.5 text-sm font-bold">Reset</button><button onClick={() => setOpen(false)} className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground">Show {list.length} results</button></div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function PropCard({ p, side, range, i, loading, day }: { p: LiveProp; side: Side; range: Range; i: Insight; loading: boolean; day: string }) {
  const quote = i.quote;
  if (!quote && !p.projection) return null;
  const pct = i.rates[rangeKey[range]];
  const ev = i.model?.ev;
  return (
    <Link to="/props/$id" params={{ id: p.id }} search={{ league: p.league, side, ...(day ? { day } : {}) }} className="block rounded-2xl border bg-card p-3 shadow-card transition-colors hover:border-primary">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-hero font-display font-black">{p.player.split(" ").map((x) => x[0]).join("").slice(0, 3)}</span>
        <div className="min-w-0"><p className="truncate font-extrabold">{p.player} – {p.market}</p><p className="text-sm text-muted-foreground">{side} {p.line} · {p.matchup}</p></div>
        {quote ? <OddsButton id={`prop-${p.id}-${side}`} label={`${p.player} ${side} ${p.line} ${p.market}`} detail={p.matchup} price={quote.price} book={quote.book} /> : <span className="rounded-md border px-2 py-1 text-xs font-extrabold text-muted-foreground">Projection</span>}
      </div>
      {p.result && <ResultBadge r={p.result} side={side} market={p.market} />}
      <div className="mt-2"><InsightBadges i={i} /></div>
      <div className="mt-2 grid grid-cols-4 gap-1 border-t pt-2 text-center text-[11px] font-bold text-muted-foreground">
        <span>{fmtDay(p.commence)} {fmtTime(p.commence)}</span>
        <span>L{range} {loading ? "…" : pct === null ? "—" : <span className={pct >= 60 ? "text-success" : "text-foreground"}>{pct}%</span>}</span>
        <span>Score {i.model ? <span className={i.model.score >= 60 ? "text-success" : "text-foreground"}>{i.model.score}</span> : "—"}</span>
        <span>EV {ev === null || ev === undefined ? "—" : <span className={ev > 0 ? "text-success" : "text-foreground"}>{ev > 0 ? "+" : ""}{(ev * 100).toFixed(1)}%</span>}</span>
      </div>
      {quote && <p className="sr-only">Best price {formatAmerican(quote.price)} at {bookName(quote.book)}</p>}
    </Link>
  );
}
