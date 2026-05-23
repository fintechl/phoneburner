import Image from "next/image";
import { ArrowUpRight, BarChart3, PhoneCall, TriangleAlert, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getDashboardSnapshot } from "@/lib/db";
import { cn } from "@/lib/utils";

export const revalidate = 0;
export const runtime = "nodejs";

function formatInteger(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatSignedInteger(value: number): string {
  return `${value > 0 ? "+" : ""}${formatInteger(value)}`;
}

function formatSignedPoints(value: number): string {
  return `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)} pts`;
}

function formatDateLabel(date: string): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default function Page() {
  const snapshot = getDashboardSnapshot();
  const digest = snapshot.weekly_digest.data;
  const bestTeam = [...snapshot.team_snapshots].sort(
    (left, right) =>
      right.connected_last_7 - left.connected_last_7 ||
      right.connect_rate_last_7 - left.connect_rate_last_7 ||
      left.name.localeCompare(right.name),
  )[0];
  const connectedDelta = snapshot.monday_number - snapshot.connected_prior_7;
  const rateDelta = snapshot.connect_rate_last_7 - snapshot.connect_rate_prior_7;
  const maxDailyTotal = Math.max(...digest.map((entry) => entry.total_count), 1);

  return (
    <main className="mx-auto max-w-content px-4 py-4 sm:px-6 sm:py-8">
      <section className="overflow-hidden rounded-[28px] border border-border bg-[radial-gradient(circle_at_top_left,rgba(99,102,241,0.28),transparent_35%),linear-gradient(135deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02))]">
        <div className="flex flex-col gap-8 px-5 py-6 sm:px-8 sm:py-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-5 flex items-center gap-3">
              <div className="rounded-2xl border border-white/10 bg-black/20 p-2">
                <Image
                  src="/logo.png"
                  alt="ArmorHQ logo"
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-xl"
                />
              </div>
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.28em] text-muted">
                  Dana&apos;s team pulse
                </p>
                <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">
                  Is the floor getting better week to week?
                </h1>
              </div>
            </div>
            <p className="max-w-xl text-sm leading-6 text-muted sm:text-base">
              Monday starts with one number, then two follow-up questions: which team is
              lifting volume, and which reps need a conversation before the next shift.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <a
              href="/api/weekly-digest"
              className={cn(buttonVariants({ size: "sm" }), "rounded-full")}
            >
              Weekly digest JSON
              <ArrowUpRight className="h-4 w-4" />
            </a>
            <a
              href="/api/weekly-digest.csv"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}
            >
              CSV export
              <ArrowUpRight className="h-4 w-4" />
            </a>
            {bestTeam ? (
              <a
                href={`/api/teams/${encodeURIComponent(bestTeam.name)}/summary`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "rounded-full",
                )}
              >
                {bestTeam.name} team API
                <ArrowUpRight className="h-4 w-4" />
              </a>
            ) : null}
          </div>
        </div>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        <Card className="border-white/10 bg-white/[0.04]">
          <CardHeader className="pb-4">
            <CardDescription className="flex items-center gap-2 text-xs uppercase tracking-[0.22em]">
              <PhoneCall className="h-4 w-4" />
              Connected last 7 days
            </CardDescription>
            <CardTitle className="text-4xl sm:text-5xl">{formatInteger(snapshot.monday_number)}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted">
              Dana&apos;s Monday number. Live count of connected calls in the rolling 7-day
              window through right now.
            </p>
            <p className={cn("text-sm font-medium", connectedDelta >= 0 ? "text-success" : "text-warning")}>
              {formatSignedInteger(connectedDelta)} vs. the prior 7-day window
            </p>
          </CardContent>
        </Card>

        <Card className="border-white/10 bg-white/[0.04]">
          <CardHeader className="pb-4">
            <CardDescription className="flex items-center gap-2 text-xs uppercase tracking-[0.22em]">
              <BarChart3 className="h-4 w-4" />
              Connect rate
            </CardDescription>
            <CardTitle className="text-4xl sm:text-5xl">
              {formatPercent(snapshot.connect_rate_last_7)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted">
              Connected conversations divided by total calls over the same rolling 7 days.
            </p>
            <p className={cn("text-sm font-medium", rateDelta >= 0 ? "text-success" : "text-warning")}>
              {formatSignedPoints(rateDelta)} week over week
            </p>
          </CardContent>
        </Card>

        <Card className="border-white/10 bg-white/[0.04]">
          <CardHeader className="pb-4">
            <CardDescription className="flex items-center gap-2 text-xs uppercase tracking-[0.22em]">
              <Users className="h-4 w-4" />
              Best team this week
            </CardDescription>
            <CardTitle className="text-3xl sm:text-4xl">{bestTeam?.name ?? "No team data"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {bestTeam ? (
              <>
                <p className="text-sm text-muted">
                  {formatInteger(bestTeam.connected_last_7)} connected calls from{" "}
                  {formatInteger(bestTeam.total_last_7)} attempts in the rolling 7-day window.
                </p>
                <p className="text-sm font-medium text-success">
                  {formatPercent(bestTeam.connect_rate_last_7)} connect rate
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">No team activity available yet.</p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="border-white/10 bg-card/90">
          <CardHeader>
            <CardDescription className="text-xs uppercase tracking-[0.22em]">
              28-day activity
            </CardDescription>
            <CardTitle>Volume and connected conversations</CardTitle>
            <p className="text-sm text-muted">
              Bar height tracks total calls by day. The indigo fill shows how many of those
              conversations connected.
            </p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto pb-2">
              <div className="flex min-w-[720px] items-end gap-3">
                {digest.map((entry, index) => {
                  const totalHeight = Math.max(8, (entry.total_count / maxDailyTotal) * 100);
                  const connectedHeight =
                    entry.total_count === 0
                      ? 0
                      : Math.max(6, (entry.connected_count / entry.total_count) * totalHeight);

                  return (
                    <div key={entry.date} className="flex flex-1 flex-col items-center gap-3">
                      <div className="w-full rounded-3xl border border-white/5 bg-white/[0.03] px-2 py-3">
                        <div className="flex h-44 items-end">
                          <div
                            className="relative w-full overflow-hidden rounded-full bg-white/10"
                            style={{ height: `${totalHeight}%` }}
                          >
                            <div
                              className="absolute inset-x-0 bottom-0 rounded-full bg-accent"
                              style={{ height: `${connectedHeight}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="text-center">
                        <p className="font-mono text-[11px] text-foreground">
                          {formatInteger(entry.connected_count)}
                        </p>
                        <p className="text-[11px] text-muted">
                          {index % 7 === 0 || index === digest.length - 1
                            ? formatDateLabel(entry.date)
                            : "\u00A0"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-white/10 bg-card/90">
          <CardHeader>
            <CardDescription className="flex items-center gap-2 text-xs uppercase tracking-[0.22em]">
              <TriangleAlert className="h-4 w-4" />
              Monday morning list
            </CardDescription>
            <CardTitle>Who Dana should talk to first</CardTitle>
            <p className="text-sm text-muted">
              Priority is driven by no activity first, then the sharpest connect-rate slide
              relative to the rep&apos;s prior week and team baseline.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.monday_priorities.map((agent, index) => (
              <div
                key={agent.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {index + 1}. {agent.name}
                    </p>
                    <p className="text-sm text-muted">{agent.team}</p>
                  </div>
                  <a
                    href={`/api/agents/${agent.id}/scorecard`}
                    className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 px-2")}
                  >
                    Scorecard
                  </a>
                </div>
                <p className="mt-3 text-sm text-foreground">{agent.reason}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-muted">
                  <div>
                    <p className="font-mono text-foreground">
                      {formatInteger(agent.connected_last_7)}
                    </p>
                    <p>connected this week</p>
                  </div>
                  <div>
                    <p className="font-mono text-foreground">
                      {formatPercent(agent.connect_rate_last_7)}
                    </p>
                    <p>current connect rate</p>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section className="mt-6 grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card className="border-white/10 bg-card/90">
          <CardHeader>
            <CardDescription className="text-xs uppercase tracking-[0.22em]">
              Team breakdown
            </CardDescription>
            <CardTitle>Where the floor is improving</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Team</TableHead>
                  <TableHead className="text-right">Connected</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Vs prior</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.team_snapshots.map((team) => {
                  const teamRateDelta =
                    team.connect_rate_last_7 - team.connected_prior_7 / Math.max(team.total_prior_7, 1);

                  return (
                    <TableRow key={team.name}>
                      <TableCell className="font-medium">
                        <div className="flex items-center justify-between gap-3">
                          <span>{team.name}</span>
                          <a
                            href={`/api/teams/${encodeURIComponent(team.name)}/summary`}
                            className={cn(
                              buttonVariants({ variant: "ghost", size: "sm" }),
                              "h-7 px-2 text-xs",
                            )}
                          >
                            API
                          </a>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatInteger(team.connected_last_7)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatInteger(team.total_last_7)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatPercent(team.connect_rate_last_7)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-mono",
                          teamRateDelta >= 0 ? "text-success" : "text-warning",
                        )}
                      >
                        {formatSignedPoints(teamRateDelta)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="border-white/10 bg-card/90">
          <CardHeader>
            <CardDescription className="text-xs uppercase tracking-[0.22em]">
              Top agents
            </CardDescription>
            <CardTitle>Most connected conversations this week</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agent</TableHead>
                  <TableHead className="text-right">Connected</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.top_agents.map((agent) => (
                  <TableRow key={agent.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p>{agent.name}</p>
                          <p className="text-xs text-muted">{agent.team}</p>
                        </div>
                        <a
                          href={`/api/agents/${agent.id}/scorecard`}
                          className={cn(
                            buttonVariants({ variant: "ghost", size: "sm" }),
                            "h-7 px-2 text-xs",
                          )}
                        >
                          API
                        </a>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatInteger(agent.connected_count)}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatInteger(agent.total_count)}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatPercent(agent.connect_rate)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
