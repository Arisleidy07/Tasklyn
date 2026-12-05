// ============================================
// TASKLYN — Team ranking (pure calculation)
// Shared by /ranking and the team "Ranking" tab so both always agree.
// ============================================

import type { Task } from "@/types";

export type RankingPeriod = "today" | "week" | "month" | "year" | "all";
export type RankingSort = "completed" | "rate" | "onTime";

export const RANKING_PERIOD_LABELS: Record<RankingPeriod, string> = {
  today: "Hoy",
  week: "Últimos 7 días",
  month: "Últimos 30 días",
  year: "Último año",
  all: "Todo el historial",
};

export const RANKING_SORT_LABELS: Record<RankingSort, string> = {
  completed: "Tareas completadas",
  rate: "Tasa de cumplimiento",
  onTime: "Entregas a tiempo",
};

export interface RankingMemberInput {
  userId: string;
  name: string;
  email?: string;
  photoURL?: string;
  role?: string;
}

export interface RankingRow extends RankingMemberInput {
  /** Tasks this member completed inside the period. */
  completed: number;
  /** Tasks assigned to this member still open at the end of the period. */
  pending: number;
  /** Open assigned tasks whose due date already passed. */
  overdue: number;
  /** Completed tasks that had a due date and met it. */
  onTime: number;
  /** Completed tasks that had a due date (denominator for onTimeRate). */
  withDueDate: number;
  /** completed / (completed + pending), 0–100. */
  completionRate: number;
  /** onTime / withDueDate, 0–100 (null when nothing had a due date). */
  onTimeRate: number | null;
  /** Completed in the previous period of the same length. */
  previousCompleted: number;
  rank: number;
  /** Rank in the previous period (null when the member had no activity). */
  previousRank: number | null;
}

export interface RankingSummary {
  completed: number;
  pending: number;
  overdue: number;
  completionRate: number;
  activeMembers: number;
  previousCompleted: number;
}

const DAY = 24 * 60 * 60 * 1000;

/** [start, end) of the selected period and of the one right before it. */
export function getPeriodRange(period: RankingPeriod, now = new Date()) {
  const end = now.getTime();
  let start: number;
  if (period === "today") {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    start = d.getTime();
  } else if (period === "week") start = end - 7 * DAY;
  else if (period === "month") start = end - 30 * DAY;
  else if (period === "year") start = end - 365 * DAY;
  else start = Number.NEGATIVE_INFINITY;
  const length = end - start;
  const previous =
    period === "all"
      ? null
      : period === "today"
        ? { start: start - DAY, end: start }
        : { start: start - length, end: start };
  return { start, end, previous };
}

const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
};

/** A task counts as done only while it stays completed (or was archived done). */
const isDone = (task: Task) =>
  (task.status === "completed" || task.status === "archived") &&
  !!task.completedAt &&
  !!task.completedBy;

/** End of the due day (local), so "due today" completed tonight is on time. */
const dueDeadline = (task: Task): number | null => {
  if (!task.dueDate) return null;
  const day = task.dueDate.slice(0, 10);
  const time = task.dueTime && /^\d{2}:\d{2}/.test(task.dueTime)
    ? `${task.dueTime.slice(0, 5)}:59`
    : "23:59:59";
  const t = new Date(`${day}T${time}`).getTime();
  return Number.isFinite(t) ? t : null;
};

function completedIn(tasks: Task[], userId: string, start: number, end: number) {
  return tasks.filter((task) => {
    if (!isDone(task) || task.completedBy !== userId) return false;
    const at = ms(task.completedAt);
    return at !== null && at >= start && at < end;
  });
}

function rankRows<T extends { completed: number; completionRate: number; onTime: number; onTimeRate: number | null; name: string }>(
  rows: T[],
  sort: RankingSort,
): T[] {
  const key = (r: T) =>
    sort === "rate"
      ? [r.completionRate, r.completed, r.onTime]
      : sort === "onTime"
        ? [r.onTimeRate ?? -1, r.onTime, r.completed]
        : [r.completed, r.completionRate, r.onTime];
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) {
      if (kb[i] !== ka[i]) return kb[i] - ka[i];
    }
    return a.name.localeCompare(b.name, "es");
  });
}

/**
 * Rank team members over a period from real task data.
 * Only tasks of the selected team(s) must be passed in.
 */
export function computeRanking(
  tasks: Task[],
  members: RankingMemberInput[],
  period: RankingPeriod,
  sort: RankingSort = "completed",
  now = new Date(),
): { rows: RankingRow[]; summary: RankingSummary } {
  const { start, end, previous } = getPeriodRange(period, now);
  const nowMs = now.getTime();

  const rows = members.map((member) => {
    const done = completedIn(tasks, member.userId, start, end);
    const openAssigned = tasks.filter((task) => {
      if (task.assignedTo !== member.userId) return false;
      if (task.status === "archived" || isDone(task)) return false;
      const created = ms(task.createdAt);
      return created === null || created < end;
    });
    const withDue = done.filter((task) => dueDeadline(task) !== null);
    const onTime = withDue.filter(
      (task) => (ms(task.completedAt) ?? Infinity) <= (dueDeadline(task) ?? 0),
    ).length;
    const overdue = openAssigned.filter((task) => {
      const deadline = dueDeadline(task);
      return deadline !== null && deadline < nowMs;
    }).length;
    const completed = done.length;
    const pending = openAssigned.length;
    return {
      ...member,
      completed,
      pending,
      overdue,
      onTime,
      withDueDate: withDue.length,
      completionRate:
        completed + pending > 0
          ? Math.round((completed / (completed + pending)) * 100)
          : 0,
      onTimeRate:
        withDue.length > 0 ? Math.round((onTime / withDue.length) * 100) : null,
      previousCompleted: previous
        ? completedIn(tasks, member.userId, previous.start, previous.end).length
        : 0,
      rank: 0,
      previousRank: null as number | null,
    };
  });

  const ranked = rankRows(rows, sort);
  ranked.forEach((row, index) => {
    row.rank = index + 1;
  });

  // Previous-period ranking (by completed tasks) for position changes.
  if (previous) {
    const prevOrder = [...rows]
      .filter((r) => r.previousCompleted > 0)
      .sort(
        (a, b) =>
          b.previousCompleted - a.previousCompleted ||
          a.name.localeCompare(b.name, "es"),
      );
    prevOrder.forEach((row, index) => {
      row.previousRank = index + 1;
    });
  }

  const completed = rows.reduce((s, r) => s + r.completed, 0);
  const pending = rows.reduce((s, r) => s + r.pending, 0);
  return {
    rows: ranked,
    summary: {
      completed,
      pending,
      overdue: rows.reduce((s, r) => s + r.overdue, 0),
      completionRate:
        completed + pending > 0
          ? Math.round((completed / (completed + pending)) * 100)
          : 0,
      activeMembers: rows.filter((r) => r.completed > 0 || r.pending > 0)
        .length,
      previousCompleted: rows.reduce((s, r) => s + r.previousCompleted, 0),
    },
  };
}
