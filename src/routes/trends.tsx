import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { DataNotice, Empty, HitBar, LeagueTabs, OddsButton, PageHeader } from "@/components/app/ui";
import { fmtDay, fmtTime, todayISO } from "@/lib/dates";
import { getTrends } from "@/lib/stats.functions";
import { LEAGUES, type LeagueId } from "@/lib/sports";

const isLeague = (v: unknown): v is LeagueId => LEAGUES.some((l) => l.id === v);
const trendsQuery = (league: LeagueId) => queryOptions({ queryKey: ["trends", league], queryFn: () => getTrends({ data: { league, day: todayISO() } }), staleTime: 10 * 60_000 });

export const Route = createFileRoute("/trends")({
  validateSearch: (s: Record<string, unknown>): { league?: LeagueId } => (isLeague(s["league"]) ? { league: s["league"] } : {}),
  loaderDeps: ({ search }) => ({ league: search.league ?? "nba" }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(trendsQuery(deps.league)),
  head: () => ({ meta: [{ title: "Betting trends — Edgeline" }, { name: "description", content: "Real team trends from recent results for upcoming games." }, { property: "og:title", content: "Betting trends — Edgeline" }, { property: "og:description", content: "Real team trends from recent results for upcoming games." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  errorComponent: () => <div className="p-10 text-center font-bold">Couldn't load trends.</div>,
  notFoundComponent: () => <div className="p-10 text-center font-bold">Not found.</div>,
  component: TrendsPage,
});

function TrendsPage() {
  const { league = "nba" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(trendsQuery(league));
  return (
    <>
      <PageHeader title="Trends" right={<DataNotice live={data.live} />}><LeagueTabs value={league} onChange={(l) => navigate({ to: ".", search: { league: l } })} /></PageHeader>
      {data.trends.length === 0 ? <div className="mx-auto max-w-6xl px-4"><Empty title={`No upcoming ${LEAGUES.find((l) => l.id === league)?.label} games with trends right now`} /></div> : (
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-4 md:grid-cols-2 lg:grid-cols-3">
          {data.trends.map((t) => (
            <article key={t.id} className="flex flex-col rounded-2xl border bg-card p-4 shadow-card">
              <Link to="/games/$league/$id" params={{ league, id: t.gameId }} className="text-sm font-bold hover:text-primary">{t.team}</Link>
              <p className="text-xs text-muted-foreground">{t.matchup} · {fmtDay(t.when)} {fmtTime(t.when)}</p>
              <p className="mt-3 flex-1 font-display text-lg leading-snug font-extrabold">{t.headline}</p>
              <div className="mt-4 flex items-center justify-between rounded-xl border p-2"><span className="text-sm font-bold">{t.bet}</span><OddsButton id={`trend-${t.id}`} label={t.bet} detail={t.matchup} price={t.price} book={t.book} /></div>
              <div className="mt-3"><HitBar pct={t.pct} /><p className="mt-1 text-xs font-bold"><span className="text-success">{t.pct}%</span> <span className="text-muted-foreground">{t.sample}</span></p></div>
            </article>
          ))}
        </div>
      )}
      <p className="mx-auto max-w-6xl px-4 pb-6 text-xs text-muted-foreground">Trends built from each team's real recent results (ESPN) and today's live lines.</p>
    </>
  );
}
