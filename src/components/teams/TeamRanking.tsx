"use client";

// ============================================
// TASKLYN — Team ranking board
// Real-time ranking computed from Firestore task data of every list of
// the selected team(s). Used by /ranking and by the team "Ranking" tab.
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Crown,
  Medal,
  Award,
  Radio,
  Target,
  Trophy,
  Users,
} from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import Dropdown from "@/components/ui/Dropdown";
import { useTeamTasks } from "@/hooks/useTeamTasks";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import {
  subscribeToTeamMembers,
  type SubcollectionTeamMember,
} from "@/lib/firestore";
import {
  computeRanking,
  RANKING_PERIOD_LABELS,
  RANKING_SORT_LABELS,
  type RankingMemberInput,
  type RankingPeriod,
  type RankingRow,
  type RankingSort,
} from "@/lib/ranking";
import { cn } from "@/lib/utils";
import type { Team } from "@/types";

interface TeamRankingProps {
  teams: Team[];
  currentUserId: string;
  /** Lock the board to one team (team detail page): hides the team filter. */
  fixedTeamId?: string;
  /** Initial team selection when not fixed. */
  defaultTeamId?: string;
}

const ROLE_LABEL: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  member: "Técnico",
  viewer: "Solo lectura",
};

const PERIOD_OPTIONS = (
  Object.keys(RANKING_PERIOD_LABELS) as RankingPeriod[]
).map((value) => ({ value, label: RANKING_PERIOD_LABELS[value] }));

const SORT_OPTIONS = (Object.keys(RANKING_SORT_LABELS) as RankingSort[]).map(
  (value) => ({ value, label: RANKING_SORT_LABELS[value] }),
);

/** Live members (subcollection) of each team, merged with legacy arrays. */
function useMembersOfTeams(teams: Team[]) {
  const teamKey = teams
    .map((t) => t.id)
    .sort()
    .join(",");
  const [byTeam, setByTeam] = useState<
    Record<string, SubcollectionTeamMember[]>
  >({});

  useEffect(() => {
    const ids = teamKey ? teamKey.split(",") : [];
    const unsubs = ids.map((teamId) =>
      subscribeToTeamMembers(teamId, (members) =>
        setByTeam((prev) => ({ ...prev, [teamId]: members })),
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [teamKey]);

  return useMemo(() => {
    const merged = new Map<string, RankingMemberInput>();
    const put = (m: RankingMemberInput) => {
      const prev = merged.get(m.userId);
      merged.set(m.userId, {
        userId: m.userId,
        name: prev?.name || m.name,
        email: prev?.email || m.email,
        photoURL: prev?.photoURL || m.photoURL,
        role: prev?.role ?? m.role,
      });
    };
    teams.forEach((team) => {
      (byTeam[team.id] ?? []).forEach((m) =>
        put({
          userId: m.userId,
          name: m.name,
          email: m.email,
          photoURL: m.photoURL,
          role: m.role,
        }),
      );
      team.members?.forEach((m) =>
        put({ userId: m.userId, name: "", role: m.role }),
      );
      team.memberIds?.forEach((id) => put({ userId: id, name: "" }));
      if (team.owner) put({ userId: team.owner, name: "", role: "owner" });
    });
    return [...merged.values()];
  }, [teams, byTeam]);
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1)
    return (
      <span className="w-9 h-9 rounded-xl flex items-center justify-center bg-amber-400/15">
        <Crown size={18} className="text-amber-500" />
      </span>
    );
  if (rank === 2)
    return (
      <span className="w-9 h-9 rounded-xl flex items-center justify-center bg-slate-400/15">
        <Medal size={18} className="text-slate-400" />
      </span>
    );
  if (rank === 3)
    return (
      <span className="w-9 h-9 rounded-xl flex items-center justify-center bg-orange-400/15">
        <Award size={18} className="text-orange-500" />
      </span>
    );
  return (
    <span
      className="w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold tabular-nums"
      style={{
        backgroundColor: "var(--bg-secondary)",
        color: "var(--text-secondary)",
      }}
    >
      {rank}
    </span>
  );
}

function PositionChange({ row }: { row: RankingRow }) {
  if (row.previousRank === null || row.completed === 0) return null;
  const diff = row.previousRank - row.rank;
  if (diff === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[11px] font-semibold",
        diff > 0 ? "text-emerald-600" : "text-red-500",
      )}
      title={`Posición anterior: ${row.previousRank}`}
    >
      {diff > 0 ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
      {Math.abs(diff)}
    </span>
  );
}

function StatCard({
  label,
  value,
  hint,
  Icon,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: React.ReactNode;
  Icon: React.ElementType;
  tone: string;
}) {
  return (
    <div
      className="p-4 rounded-2xl border min-w-0"
      style={{
        backgroundColor: "var(--bg-card)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        <span
          className={cn(
            "w-7 h-7 rounded-lg flex items-center justify-center",
            tone,
          )}
        >
          <Icon size={14} />
        </span>
        <span
          className="text-xs font-medium truncate"
          style={{ color: "var(--text-secondary)" }}
        >
          {label}
        </span>
      </div>
      <p
        className="text-2xl font-bold tabular-nums"
        style={{ color: "var(--text-primary)" }}
      >
        {value}
      </p>
      {hint && (
        <p className="text-[11px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
          {hint}
        </p>
      )}
    </div>
  );
}

export default function TeamRanking({
  teams,
  currentUserId,
  fixedTeamId,
  defaultTeamId,
}: TeamRankingProps) {
  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [teams],
  );
  const [selectedTeam, setSelectedTeam] = useState<string>(
    fixedTeamId ??
      (defaultTeamId && teams.some((t) => t.id === defaultTeamId)
        ? defaultTeamId
        : "all"),
  );
  const [period, setPeriod] = useState<RankingPeriod>("month");
  const [sort, setSort] = useState<RankingSort>("completed");

  // A team that disappears (left / deleted) falls back to "all".
  const teamId =
    fixedTeamId ??
    (selectedTeam !== "all" && teams.some((t) => t.id === selectedTeam)
      ? selectedTeam
      : "all");

  const scopeTeams = useMemo(
    () =>
      teamId === "all" ? sortedTeams : sortedTeams.filter((t) => t.id === teamId),
    [sortedTeams, teamId],
  );
  const scopeIds = useMemo(() => scopeTeams.map((t) => t.id), [scopeTeams]);

  const { tasks, loading } = useTeamTasks(scopeIds);
  const rawMembers = useMembersOfTeams(scopeTeams);
  const { profiles } = useUserProfiles(
    rawMembers.filter((m) => !m.name).map((m) => m.userId),
  );
  const members = useMemo(
    () =>
      rawMembers.map((m) => {
        const p = profiles.get(m.userId);
        return {
          ...m,
          name: m.name || p?.name || "Usuario",
          photoURL: m.photoURL || p?.photoURL,
          email: m.email || p?.email,
        };
      }),
    [rawMembers, profiles],
  );

  const { rows, summary } = useMemo(
    () => computeRanking(tasks, members, period, sort),
    [tasks, members, period, sort],
  );

  const podium = rows.filter((r) => r.completed > 0).slice(0, 3);
  const delta = summary.completed - summary.previousCompleted;

  const teamOptions = [
    { value: "all", label: "Todos mis equipos" },
    ...sortedTeams.map((t) => ({ value: t.id, label: t.name })),
  ];

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto] gap-3 p-3 sm:p-4 rounded-2xl border items-end"
        style={{
          backgroundColor: "var(--bg-card)",
          borderColor: "var(--border-color)",
        }}
      >
        {!fixedTeamId && (
          <Dropdown
            label="Equipo"
            value={teamId}
            options={teamOptions}
            onChange={setSelectedTeam}
            fullWidth
            menuMinWidth={220}
          />
        )}
        <Dropdown
          label="Período"
          value={period}
          options={PERIOD_OPTIONS}
          onChange={setPeriod}
          fullWidth
          menuMinWidth={200}
        />
        <Dropdown
          label="Ordenar por"
          value={sort}
          options={SORT_OPTIONS}
          onChange={setSort}
          fullWidth
          menuMinWidth={210}
        />
        <div
          className={cn(
            "flex items-center gap-1.5 text-xs h-10",
            fixedTeamId ? "lg:col-span-2 lg:justify-end" : "lg:justify-end",
          )}
          style={{ color: "var(--text-tertiary)" }}
        >
          <Radio size={13} className="text-emerald-500" />
          Actualización en tiempo real
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl animate-pulse"
                style={{ backgroundColor: "var(--bg-secondary)" }}
              />
            ))}
          </div>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-16 rounded-xl animate-pulse"
              style={{ backgroundColor: "var(--bg-secondary)" }}
            />
          ))}
        </div>
      ) : (
        <>
          {/* Indicators */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Completadas"
              value={summary.completed}
              Icon={CheckCircle2}
              tone="bg-emerald-500/10 text-emerald-600"
              hint={
                period === "all"
                  ? "Desde el inicio"
                  : delta === 0
                    ? "Igual que el período anterior"
                    : `${delta > 0 ? "+" : ""}${delta} vs. período anterior`
              }
            />
            <StatCard
              label="Pendientes asignadas"
              value={summary.pending}
              Icon={Clock}
              tone="bg-amber-500/10 text-amber-600"
              hint={
                summary.overdue > 0
                  ? `${summary.overdue} vencida${summary.overdue === 1 ? "" : "s"}`
                  : "Ninguna vencida"
              }
            />
            <StatCard
              label="Cumplimiento"
              value={`${summary.completionRate}%`}
              Icon={Target}
              tone="bg-blue-500/10 text-blue-600"
              hint="Completadas / (completadas + pendientes)"
            />
            <StatCard
              label="Miembros con actividad"
              value={`${summary.activeMembers}/${rows.length}`}
              Icon={Users}
              tone="bg-violet-500/10 text-violet-600"
              hint={
                scopeTeams.length === 1
                  ? scopeTeams[0].name
                  : `${scopeTeams.length} equipos`
              }
            />
          </div>

          {/* Podium */}
          {podium.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {podium.map((row) => (
                <motion.div
                  key={row.userId}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: (row.rank - 1) * 0.05 }}
                  className={cn(
                    "relative p-4 rounded-2xl border flex items-center gap-3 min-w-0",
                    row.rank === 1 && "sm:order-2",
                    row.rank === 2 && "sm:order-1",
                    row.rank === 3 && "sm:order-3",
                  )}
                  style={{
                    backgroundColor: "var(--bg-card)",
                    borderColor:
                      row.rank === 1
                        ? "rgba(245,158,11,0.45)"
                        : "var(--border-color)",
                    boxShadow:
                      row.rank === 1
                        ? "0 10px 30px -18px rgba(245,158,11,0.6)"
                        : undefined,
                  }}
                >
                  <RankBadge rank={row.rank} />
                  <Avatar name={row.name} photoURL={row.photoURL} size="md" />
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-sm font-semibold truncate"
                      style={{ color: "var(--text-primary)" }}
                      title={row.name}
                    >
                      {row.name}
                      {row.userId === currentUserId && (
                        <span className="ml-1 text-[11px] font-medium text-blue-600">
                          (Tú)
                        </span>
                      )}
                    </p>
                    <p
                      className="text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {row.completed}{" "}
                      {row.completed === 1 ? "completada" : "completadas"} ·{" "}
                      {row.completionRate}%
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          {/* Full table */}
          {rows.length === 0 ? (
            <div className="text-center py-14">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3"
                style={{ backgroundColor: "var(--bg-secondary)" }}
              >
                <Trophy size={26} style={{ color: "var(--text-tertiary)" }} />
              </div>
              <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                Sin miembros para mostrar
              </p>
              <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
                Únete a un equipo o invita a tu equipo para ver el ranking.
              </p>
            </div>
          ) : (
            <div
              className="rounded-2xl border overflow-hidden"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-color)",
              }}
            >
              <div
                className="hidden md:grid grid-cols-[3rem_minmax(0,1fr)_6.5rem_6.5rem_9rem_6.5rem] gap-3 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide border-b"
                style={{
                  color: "var(--text-tertiary)",
                  borderColor: "var(--border-color)",
                }}
              >
                <span>#</span>
                <span>Miembro</span>
                <span className="text-right">Completadas</span>
                <span className="text-right">Pendientes</span>
                <span>Cumplimiento</span>
                <span className="text-right">A tiempo</span>
              </div>
              <ul>
                {rows.map((row, index) => {
                  const isMe = row.userId === currentUserId;
                  const inactive = row.completed === 0 && row.pending === 0;
                  return (
                    <li
                      key={row.userId}
                      className={cn(
                        "grid grid-cols-[2.5rem_minmax(0,1fr)_auto] md:grid-cols-[3rem_minmax(0,1fr)_6.5rem_6.5rem_9rem_6.5rem] gap-x-3 gap-y-2 items-center px-4 py-3",
                        index > 0 && "border-t",
                        inactive && "opacity-60",
                      )}
                      style={{
                        borderColor: "var(--border-divider, var(--border-color))",
                        backgroundColor: isMe
                          ? "rgba(59,130,246,0.06)"
                          : undefined,
                      }}
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <RankBadge rank={row.rank} />
                        <PositionChange row={row} />
                      </div>
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={row.name}
                          photoURL={row.photoURL}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p
                            className="text-sm font-semibold truncate"
                            style={{ color: "var(--text-primary)" }}
                            title={row.name}
                          >
                            {row.name}
                            {isMe && (
                              <span className="ml-1 text-[11px] font-medium text-blue-600">
                                (Tú)
                              </span>
                            )}
                          </p>
                          <p
                            className="text-[11px] truncate"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {row.role ? ROLE_LABEL[row.role] ?? "Miembro" : "Miembro"}
                            {inactive && " · Sin actividad en el período"}
                          </p>
                        </div>
                      </div>
                      {/* Mobile: compact numbers */}
                      <div className="md:hidden text-right">
                        <p
                          className="text-lg font-bold tabular-nums leading-tight"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {row.completed}
                        </p>
                        <p className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>
                          completadas
                        </p>
                      </div>
                      <div
                        className="md:hidden col-span-3 flex items-center gap-3 text-[11px] pl-[3.25rem]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <span>{row.pending} pendientes</span>
                        {row.overdue > 0 && (
                          <span className="text-red-500">{row.overdue} vencidas</span>
                        )}
                        <span>{row.completionRate}% cumplimiento</span>
                        {row.onTimeRate !== null && (
                          <span>{row.onTimeRate}% a tiempo</span>
                        )}
                      </div>
                      {/* Desktop columns */}
                      <span
                        className="hidden md:block text-right text-sm font-bold tabular-nums"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {row.completed}
                      </span>
                      <span
                        className="hidden md:block text-right text-sm tabular-nums"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {row.pending}
                        {row.overdue > 0 && (
                          <span
                            className="ml-1 inline-flex items-center gap-0.5 text-[11px] text-red-500"
                            title={`${row.overdue} vencidas`}
                          >
                            <AlertTriangle size={10} />
                            {row.overdue}
                          </span>
                        )}
                      </span>
                      <div className="hidden md:flex items-center gap-2">
                        <div
                          className="flex-1 h-1.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: "var(--bg-secondary)" }}
                        >
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-[width] duration-500"
                            style={{ width: `${row.completionRate}%` }}
                          />
                        </div>
                        <span
                          className="text-xs font-semibold tabular-nums w-9 text-right"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {row.completionRate}%
                        </span>
                      </div>
                      <span
                        className="hidden md:block text-right text-sm tabular-nums"
                        style={{ color: "var(--text-secondary)" }}
                        title={
                          row.withDueDate > 0
                            ? `${row.onTime} de ${row.withDueDate} con fecha límite`
                            : "Sin tareas con fecha límite"
                        }
                      >
                        {row.onTimeRate === null ? "—" : `${row.onTimeRate}%`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
