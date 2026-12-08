import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadInjuries, loadPlayerLog, loadTeamTable, loadProps, loadTeamForm, loadTrends } from "./stats.server";

const leagueSchema = z.enum(["nba", "nfl", "ncaaf", "ncaab", "nhl", "mlb", "soccer"]);

export const getProps = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ league: leagueSchema }).parse(d))
  .handler(async ({ data }) => loadProps(data.league));

export const getPlayerLog = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ league: leagueSchema, player: z.string().min(1).max(80), marketKey: z.string().max(40) }).parse(d))
  .handler(async ({ data }) => loadPlayerLog(data.league, data.player, data.marketKey));

export const getInjuries = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ league: leagueSchema }).parse(d))
  .handler(async ({ data }) => loadInjuries(data.league));

export const getTeamForm = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ league: leagueSchema, team: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data }) => loadTeamForm(data.league, data.team));

export const getTrends = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ league: leagueSchema, day: z.string() }).parse(d))
  .handler(async ({ data }) => loadTrends(data.league, data.day));

export const getTeamTable = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ league: leagueSchema }).parse(d))
  .handler(async ({ data }) => loadTeamTable(data.league));
