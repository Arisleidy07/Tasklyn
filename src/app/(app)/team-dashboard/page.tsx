"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  BarChart3,
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  TrendingUp,
  Target,
  Award,
  Activity,
  Plus,
  FolderOpen,
  ArrowUp,
  ArrowDown,
  Minus,
} from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import { showToast } from "@/stores/toastStore";
import Header from "@/components/layout/Header";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import Avatar from "@/components/ui/Avatar";
import Dropdown from "@/components/ui/Dropdown";
import { useTeamTasks } from "@/hooks/useTeamTasks";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import {
  computeRanking,
  getPeriodRange,
  RANKING_PERIOD_LABELS,
  type RankingPeriod,
} from "@/lib/ranking";
import { getTeamMemberIds, getTeamRole } from "@/lib/teamUtils";
import { cn } from "@/lib/utils";
import type { Goal, Task } from "@/types";

const DAY = 24 * 60 * 60 * 1000;
const cardClass =
  "rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]";

const PERIOD_OPTIONS = (
  Object.keys(RANKING_PERIOD_LABELS) as RankingPeriod[]
).map((value) => ({ value, label: RANKING_PERIOD_LABELS[value] }));

const ms = (iso: string | null | undefined) => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
};

const isCompleted = (t: Task) =>
  (t.status === "completed" || t.status === "archived") && !!t.completedAt;

// ---- Activity chart (completed vs created per bucket) ----
interface Bucket {
  label: string;
  title: string;
  start: number;
  end: number;
}

function buildBuckets(period: RankingPeriod, now: Date): Bucket[] {
  const startOfDay = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  if (period === "today" || period === "week") {
    return Array.from({ length: 7 }, (_, i) => {
      const day = startOfDay(new Date(now.getTime() - (6 - i) * DAY));
      return {
        label: day.toLocaleDateString("es-ES", { weekday: "short" }).slice(0, 3),
        title: day.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" }),
        start: day.getTime(),
        end: day.getTime() + DAY,
      };
    });
  }
  if (period === "month") {
    // 30 days grouped in 6 blocks of 5 days for legibility.
    const first = startOfDay(new Date(now.getTime() - 29 * DAY));
    return Array.from({ length: 6 }, (_, i) => {
      const start = first.getTime() + i * 5 * DAY;
      const s = new Date(start);
      const e = new Date(start + 4 * DAY);
      return {
        label: s.toLocaleDateString("es-ES", { day: "numeric", month: "short" }),
        title: `${s.toLocaleDateString("es-ES", { day: "numeric", month: "short" })} – ${e.toLocaleDateString("es-ES", { day: "numeric", month: "short" })}`,
        start,
        end: start + 5 * DAY,
      };
    });
  }
  // year / all: last 12 calendar months
  return Array.from({ length: 12 }, (_, i) => {
    const s = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    const e = new Date(now.getFullYear(), now.getMonth() - (10 - i), 1);
    return {
      label: s.toLocaleDateString("es-ES", { month: "short" }).replace(".", ""),
      title: s.toLocaleDateString("es-ES", { month: "long", year: "numeric" }),
      start: s.getTime(),
      end: e.getTime(),
    };
  });
}

function ActivityChart({
  data,
}: {
  data: { label: string; title: string; completed: number; created: number }[];
}) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.completed, d.created)));
  return (
    <div className="h-48 flex items-end gap-1.5 sm:gap-3">
      {data.map((d) => (
        <div
          key={d.title}
          className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5"
          title={`${d.title}: ${d.completed} completadas · ${d.created} creadas`}
        >
          <div className="w-full flex-1 flex items-end justify-center gap-0.5 sm:gap-1">
            <div
              className="w-full max-w-[18px] rounded-t-md bg-gradient-to-t from-blue-500 to-indigo-500 transition-[height] duration-500"
              style={{ height: `${(d.completed / max) * 100}%`, minHeight: d.completed ? 3 : 0 }}
            />
            <div
              className="w-full max-w-[18px] rounded-t-md bg-amber-400/60 transition-[height] duration-500"
              style={{ height: `${(d.created / max) * 100}%`, minHeight: d.created ? 3 : 0 }}
            />
          </div>
          <span className="text-[10px] capitalize truncate max-w-full text-[var(--text-tertiary)]">
            {d.label}
          </span>
        </div>
      ))}
    </div>
  );
}

function DonutChart({ completed, total }: { completed: number; total: number }) {
  const size = 140;
  const r = (size - 22) / 2;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  const pct = total > 0 ? completed / total : 0;
  return (
    <svg width={size} height={size} role="img" aria-label={`${Math.round(pct * 100)}% completado`}>
      <circle cx={c} cy={c} r={r} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={14} />
      <circle
        cx={c}
        cy={c}
        r={r}
        fill="none"
        stroke="#4f46e5"
        strokeWidth={14}
        strokeDasharray={`${pct * circ} ${circ}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${c} ${c})`}
        style={{ transition: "stroke-dasharray 0.8s ease" }}
      />
      <text x={c} y={c - 2} textAnchor="middle" fontSize={20} fontWeight="bold" fill="currentColor">
        {Math.round(pct * 100)}%
      </text>
      <text x={c} y={c + 15} textAnchor="middle" fontSize={10} fill="currentColor" fillOpacity={0.5}>
        completado
      </text>
    </svg>
  );
}

// ---- Goals ----
type GoalType = "tasks" | "completion";
type GoalPeriod = Goal["period"];

const GOAL_PERIOD_LABEL: Record<GoalPeriod, string> = {
  weekly: "Semanal",
  monthly: "Mensual",
  quarterly: "Trimestral",
};

/** Live progress of a goal computed from the team's real tasks. */
function goalProgress(goal: Goal, tasks: Task[]): number {
  if (goal.type === "custom") return goal.currentValue || 0;
  const start = ms(goal.startDate) ?? 0;
  const end = ms(goal.endDate) ?? Date.now();
  const done = tasks.filter((t) => {
    if (!isCompleted(t)) return false;
    const at = ms(t.completedAt);
    return at !== null && at >= start && at <= end;
  }).length;
  if (goal.type === "tasks") return done;
  const pending = tasks.filter((t) => t.status === "pending").length;
  return done + pending > 0 ? Math.round((done / (done + pending)) * 100) : 0;
}

function CreateGoalModal({
  isOpen,
  onClose,
  teamId,
  userId,
}: {
  isOpen: boolean;
  onClose: () => void;
  teamId: string;
  userId: string;
}) {
  const createGoal = useTeamStore((s) => s.createGoal);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("50");
  const [period, setPeriod] = useState<GoalPeriod>("monthly");
  const [type, setType] = useState<GoalType>("tasks");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const targetNum = Number(target);
  const validTarget =
    Number.isInteger(targetNum) &&
    targetNum >= 1 &&
    targetNum <= (type === "completion" ? 100 : 99999);

  const reset = () => {
    setTitle("");
    setTarget("50");
    setPeriod("monthly");
    setType("tasks");
    setError("");
  };

  const handleClose = () => {
    if (saving) return;
    reset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !validTarget) return;
    setSaving(true);
    setError("");
    // Goals follow the calendar: this week (Mon–Sun), this month or this
    // quarter, so tasks already completed in the period count.
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    let next: Date;
    if (period === "weekly") {
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      next = new Date(start);
      next.setDate(start.getDate() + 7);
    } else if (period === "monthly") {
      start.setDate(1);
      next = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    } else {
      start.setMonth(Math.floor(start.getMonth() / 3) * 3, 1);
      next = new Date(start.getFullYear(), start.getMonth() + 3, 1);
    }
    const end = new Date(next.getTime() - 1);
    try {
      await createGoal({
        teamId,
        title: title.trim(),
        description: "",
        targetValue: targetNum,
        currentValue: 0,
        type,
        period,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        createdBy: userId,
        achieved: false,
      });
      showToast({ variant: "success", message: "Meta creada" });
      reset();
      onClose();
    } catch (err) {
      setError(
        (err as { code?: string }).code === "permission-denied"
          ? "No tienes permisos para crear metas en este equipo."
          : "No se pudo crear la meta. Inténtalo de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    backgroundColor: "var(--bg-input)",
    border: "1px solid var(--border-input)",
    color: "var(--text-primary)",
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Nueva meta"
      description="Define un objetivo medible para el equipo"
      size="md"
      icon={<Target size={18} />}
      disableClose={saving}
      footer={
        <div className="flex gap-3">
          <Button variant="outline" onClick={handleClose} disabled={saving} className="flex-1 h-10">
            Cancelar
          </Button>
          <Button
            type="submit"
            form="goal-form"
            disabled={saving || !title.trim() || !validTarget}
            isLoading={saving}
            className="flex-1 h-10"
          >
            {saving ? "Guardando…" : "Crear meta"}
          </Button>
        </div>
      }
    >
      <form id="goal-form" onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="goal-title" className="block text-sm font-medium text-[var(--text-secondary)]">
            Título <span className="text-red-500">*</span>
          </label>
          <input
            id="goal-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej: 200 tareas completadas este mes"
            autoFocus
            maxLength={80}
            className="w-full px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
            style={inputStyle}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Dropdown<GoalType>
            label="Tipo"
            value={type}
            onChange={(v) => {
              setType(v);
              if (v === "completion" && Number(target) > 100) setTarget("90");
            }}
            fullWidth
            menuMinWidth={240}
            options={[
              { value: "tasks", label: "Tareas completadas", description: "Cantidad de tareas cerradas en el período" },
              { value: "completion", label: "% de cumplimiento", description: "Completadas frente a pendientes" },
            ]}
          />
          <Dropdown<GoalPeriod>
            label="Período"
            value={period}
            onChange={setPeriod}
            fullWidth
            options={[
              { value: "weekly", label: "Semanal (7 días)" },
              { value: "monthly", label: "Mensual" },
              { value: "quarterly", label: "Trimestral" },
            ]}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="goal-target" className="block text-sm font-medium text-[var(--text-secondary)]">
            Objetivo ({type === "completion" ? "% del 1 al 100" : "número de tareas"})
          </label>
          <input
            id="goal-target"
            type="number"
            inputMode="numeric"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            min={1}
            max={type === "completion" ? 100 : 99999}
            className="w-full px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
            style={inputStyle}
          />
          {!validTarget && target !== "" && (
            <p className="text-xs" style={{ color: "var(--text-error)" }}>
              Introduce un número entero entre 1 y {type === "completion" ? 100 : 99999}.
            </p>
          )}
        </div>
        <p className="text-xs text-[var(--text-tertiary)]">
          El progreso se calcula automáticamente con las tareas del equipo
          completadas en la semana, mes o trimestre en curso.
        </p>
        {error && (
          <p role="alert" className="text-sm" style={{ color: "var(--text-error)" }}>
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

// ---- KPI card ----
function KPICard({
  title,
  value,
  hint,
  icon: Icon,
  tone,
  trend,
  loading,
}: {
  title: string;
  value: string | number;
  hint?: string;
  icon: React.ElementType;
  tone: string;
  trend?: number | null;
  loading?: boolean;
}) {
  return (
    <div className={cn(cardClass, "p-4 sm:p-5 min-w-0")}>
      <div className="flex items-center justify-between mb-3">
        <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center", tone)}>
          <Icon size={18} />
        </span>
        {trend !== undefined && trend !== null && !loading && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded-full",
              trend > 0
                ? "bg-emerald-500/10 text-emerald-500"
                : trend < 0
                  ? "bg-red-500/10 text-red-500"
                  : "bg-[var(--bg-secondary)] text-[var(--text-tertiary)]",
            )}
            title="Frente al período anterior"
          >
            {trend > 0 ? <ArrowUp size={10} /> : trend < 0 ? <ArrowDown size={10} /> : <Minus size={10} />}
            {Math.abs(trend)}
          </span>
        )}
      </div>
      {loading ? (
        <div className="h-8 w-14 rounded-md animate-pulse bg-[var(--bg-secondary)]" />
      ) : (
        <p className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
          {value}
        </p>
      )}
      <p className="text-sm font-medium mt-0.5 text-[var(--text-secondary)] truncate">{title}</p>
      {hint && <p className="text-xs mt-0.5 text-[var(--text-tertiary)] truncate">{hint}</p>}
    </div>
  );
}

export default function TeamDashboardPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const teams = useTeamStore((s) => s.teams);
  const teamsReady = useTeamStore((s) => s.teamsReady);
  const goals = useTeamStore((s) => s.goals);
  const goalsLoading = useTeamStore((s) => s.goalsLoading);

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [teams],
  );
  // Starts on the team last chosen elsewhere in the app (store currentTeam).
  const [selectedId, setSelectedId] = useState<string | null>(
    () => useTeamStore.getState().currentTeam?.id ?? null,
  );
  const team =
    sortedTeams.find((t) => t.id === selectedId) ?? sortedTeams[0] ?? null;
  const teamId = team?.id ?? "";

  const [period, setPeriod] = useState<RankingPeriod>("month");
  const [showGoalModal, setShowGoalModal] = useState(false);

  // Keep the app-wide "current team" in sync with this selector.
  useEffect(() => {
    if (!team) return;
    const store = useTeamStore.getState();
    if (store.currentTeam?.id !== team.id) store.setCurrentTeam(team);
  }, [team]);

  useEffect(() => {
    if (!teamId) return;
    const store = useTeamStore.getState();
    store.subscribeToGoals(teamId);
    return () => store.unsubscribeFromGoals();
  }, [teamId]);

  const { tasks, listTeam, loading } = useTeamTasks(teamId ? [teamId] : []);

  // Reference time for relative ranges, refreshed whenever the data or the
  // filters change (no ticking clock needed).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [tasks, period, teamId]);

  const memberIds = useMemo(() => (team ? getTeamMemberIds(team) : []), [team]);
  const { profiles } = useUserProfiles(memberIds);
  const members = useMemo(
    () =>
      team
        ? memberIds.map((uid) => {
            const p = profiles.get(uid);
            const isMe = uid === user?.id;
            return {
              userId: uid,
              name: (isMe ? user?.name : p?.name) || p?.name || "Usuario",
              photoURL: (isMe ? user?.photoURL : p?.photoURL) || p?.photoURL,
              role: getTeamRole(team, uid) ?? "member",
            };
          })
        : [],
    [team, memberIds, profiles, user],
  );

  const stats = useMemo(() => {
    const { start, end, previous } = getPeriodRange(period, now);
    const todayISO = now.toLocaleDateString("en-CA");
    let completedNow = 0;
    let completedPrev = 0;
    let createdNow = 0;
    let pending = 0;
    let overdue = 0;
    let activeCompleted = 0;
    let active = 0;
    tasks.forEach((t) => {
      if (t.status !== "archived") {
        active++;
        if (t.status === "completed") activeCompleted++;
      }
      if (t.status === "pending") {
        pending++;
        if (t.dueDate && t.dueDate.slice(0, 10) < todayISO) overdue++;
      }
      if (isCompleted(t)) {
        const at = ms(t.completedAt);
        if (at !== null && at >= start && at < end) completedNow++;
        if (previous && at !== null && at >= previous.start && at < previous.end)
          completedPrev++;
      }
      const created = ms(t.createdAt);
      if (created !== null && created >= start && created < end) createdNow++;
    });
    const rate =
      completedNow + pending > 0
        ? Math.round((completedNow / (completedNow + pending)) * 100)
        : 0;
    return {
      completedNow,
      trend: previous ? completedNow - completedPrev : null,
      createdNow,
      pending,
      overdue,
      rate,
      active,
      activeCompleted,
    };
  }, [tasks, period, now]);

  const chartData = useMemo(
    () =>
      buildBuckets(period, now).map((b) => {
        let completed = 0;
        let created = 0;
        tasks.forEach((t) => {
          const done = isCompleted(t) ? ms(t.completedAt) : null;
          if (done !== null && done >= b.start && done < b.end) completed++;
          const c = ms(t.createdAt);
          if (c !== null && c >= b.start && c < b.end) created++;
        });
        return { label: b.label, title: b.title, completed, created };
      }),
    [tasks, period, now],
  );

  const ranking = useMemo(
    () => computeRanking(tasks, members, period, "completed", now),
    [tasks, members, period, now],
  );
  const topMembers = ranking.rows.filter((r) => r.completed > 0).slice(0, 5);
  const maxCompleted = Math.max(1, ...topMembers.map((r) => r.completed));

  const sortedGoals = useMemo(
    () =>
      goals
        .filter((g) => g.teamId === teamId)
        .map((g) => ({ goal: g, value: goalProgress(g, tasks) }))
        .sort((a, b) => (ms(a.goal.endDate) ?? 0) - (ms(b.goal.endDate) ?? 0)),
    [goals, tasks, teamId],
  );

  if (!user) return null;

  if (!teamsReady) {
    return (
      <>
        <Header title="Panel de Equipo" description="Cargando…" showMenuButton />
        <div className="p-3 sm:p-4 md:p-8 max-w-[1400px] mx-auto grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-32 rounded-2xl animate-pulse bg-[var(--bg-secondary)]" />
          ))}
        </div>
      </>
    );
  }

  if (!team) {
    return (
      <>
        <Header
          title="Panel de Equipo"
          description="Estadísticas de tus equipos"
          showMenuButton
        />
        <div className="p-8 text-center">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 bg-[var(--bg-secondary)]">
            <BarChart3 size={28} className="text-[var(--text-tertiary)]" />
          </div>
          <h3 className="text-lg font-semibold mb-2 text-[var(--text-primary)]">
            Sin equipos aún
          </h3>
          <p className="text-sm mb-5 text-[var(--text-secondary)]">
            Crea o únete a un equipo para ver sus estadísticas aquí.
          </p>
          <Button onClick={() => router.push("/teams")}>Ir a Equipos</Button>
        </div>
      </>
    );
  }

  const myRole = getTeamRole(team, user.id);
  const canCreateGoals = myRole !== null && myRole !== "viewer";
  const periodLabel = RANKING_PERIOD_LABELS[period].toLowerCase();

  return (
    <>
      <Header
        title="Panel de Equipo"
        description={team.name}
        showMenuButton={true}
        actions={
          <Button
            variant="outline"
            size="sm"
            className="hidden sm:inline-flex"
            onClick={() => router.push(`/teams/${team.id}`)}
          >
            Abrir equipo
          </Button>
        }
      />

      <div className="p-3 sm:p-4 md:p-8 space-y-5 sm:space-y-6 max-w-[1400px] mx-auto pb-24 md:pb-8">
        {/* Filters */}
        <div className={cn(cardClass, "p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,18rem)_minmax(0,14rem)_1fr] gap-3 items-end")}>
          <Dropdown
            label="Equipo"
            value={team.id}
            options={sortedTeams.map((t) => ({ value: t.id, label: t.name }))}
            onChange={setSelectedId}
            disabled={sortedTeams.length < 2}
            fullWidth
            menuMinWidth={220}
          />
          <Dropdown
            label="Período"
            value={period}
            options={PERIOD_OPTIONS}
            onChange={setPeriod}
            fullWidth
            menuMinWidth={200}
          />
          <p className="hidden lg:block text-xs text-right text-[var(--text-tertiary)] pb-3">
            Datos en tiempo real de todas las listas del equipo
          </p>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
          <KPICard
            title="Completadas"
            value={stats.completedNow}
            hint={RANKING_PERIOD_LABELS[period]}
            icon={CheckCircle2}
            tone="bg-emerald-500/10 text-emerald-500"
            trend={stats.trend}
            loading={loading}
          />
          <KPICard
            title="Creadas"
            value={stats.createdNow}
            hint={RANKING_PERIOD_LABELS[period]}
            icon={Plus}
            tone="bg-blue-500/10 text-blue-500"
            loading={loading}
          />
          <KPICard
            title="Pendientes"
            value={stats.pending}
            hint="Abiertas ahora"
            icon={Clock}
            tone="bg-amber-500/10 text-amber-500"
            loading={loading}
          />
          <KPICard
            title="Vencidas"
            value={stats.overdue}
            hint={stats.overdue > 0 ? "Requieren atención" : "Todo al día"}
            icon={AlertTriangle}
            tone="bg-red-500/10 text-red-500"
            loading={loading}
          />
          <KPICard
            title="Cumplimiento"
            value={`${stats.rate}%`}
            hint="Completadas vs. pendientes"
            icon={TrendingUp}
            tone="bg-indigo-500/10 text-indigo-500"
            loading={loading}
          />
          <KPICard
            title="Miembros activos"
            value={`${ranking.summary.activeMembers}/${members.length}`}
            hint={`${listTeam.size} lista${listTeam.size !== 1 ? "s" : ""}`}
            icon={Users}
            tone="bg-violet-500/10 text-violet-500"
            loading={loading}
          />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(cardClass, "lg:col-span-2 p-5 sm:p-6")}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl flex items-center justify-center bg-blue-500/10 text-blue-500">
                  <Activity size={18} />
                </span>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">Actividad</h3>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {period === "today" || period === "week"
                      ? "Últimos 7 días"
                      : period === "month"
                        ? "Últimos 30 días"
                        : "Últimos 12 meses"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
                  Completadas
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/60" />
                  Creadas
                </span>
              </div>
            </div>
            {loading ? (
              <div className="h-48 rounded-xl animate-pulse bg-[var(--bg-secondary)]" />
            ) : (
              <ActivityChart data={chartData} />
            )}
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className={cn(cardClass, "p-5 sm:p-6 flex flex-col")}
          >
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp size={18} className="text-indigo-500" />
              <h3 className="font-semibold text-[var(--text-primary)]">Estado actual</h3>
            </div>
            <div className="flex-1 flex items-center justify-center text-[var(--text-primary)]">
              {loading ? (
                <div className="w-[140px] h-[140px] rounded-full animate-pulse bg-[var(--bg-secondary)]" />
              ) : (
                <DonutChart completed={stats.activeCompleted} total={stats.active} />
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 mt-4 text-center">
              <div className="p-3 rounded-xl bg-emerald-500/10">
                <p className="text-xl font-bold text-emerald-500 tabular-nums">
                  {stats.activeCompleted}
                </p>
                <p className="text-xs mt-0.5 text-[var(--text-secondary)]">Completadas</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10">
                <p className="text-xl font-bold text-amber-500 tabular-nums">
                  {stats.pending}
                </p>
                <p className="text-xs mt-0.5 text-[var(--text-secondary)]">Pendientes</p>
              </div>
            </div>
          </motion.section>
        </div>

        {/* Goals + members */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
          <section className={cn(cardClass, "p-5 sm:p-6")}>
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-emerald-500/10 text-emerald-500">
                  <Target size={18} />
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold text-[var(--text-primary)]">Metas del equipo</h3>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {sortedGoals.length} meta{sortedGoals.length !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>
              {canCreateGoals && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Plus size={14} />}
                  className="flex-shrink-0 whitespace-nowrap"
                  onClick={() => setShowGoalModal(true)}
                >
                  Nueva meta
                </Button>
              )}
            </div>
            {goalsLoading ? (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <div key={i} className="h-12 rounded-xl animate-pulse bg-[var(--bg-secondary)]" />
                ))}
              </div>
            ) : sortedGoals.length === 0 ? (
              <div className="text-center py-8 border-2 border-dashed rounded-xl border-[var(--border-color)]">
                <Target size={24} className="mx-auto mb-2 text-[var(--text-tertiary)]" />
                <p className="text-sm text-[var(--text-secondary)]">Sin metas definidas</p>
                {canCreateGoals && (
                  <button
                    type="button"
                    onClick={() => setShowGoalModal(true)}
                    className="mt-2 text-sm font-medium hover:underline"
                    style={{ color: "var(--text-link)" }}
                  >
                    Crear la primera meta
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-4">
                {sortedGoals.slice(0, 5).map(({ goal, value }) => {
                  const pct =
                    goal.targetValue > 0
                      ? Math.min((value / goal.targetValue) * 100, 100)
                      : 0;
                  const endMs = ms(goal.endDate);
                  const daysLeft =
                    endMs === null ? null : Math.ceil((endMs - now.getTime()) / DAY);
                  const achieved = pct >= 100;
                  return (
                    <li key={goal.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium truncate text-[var(--text-primary)]">
                          {goal.title}
                        </span>
                        <span className="flex-shrink-0 tabular-nums text-[var(--text-secondary)]">
                          {loading ? "…" : value}/{goal.targetValue}
                          {goal.type === "completion" ? "%" : ""}
                        </span>
                      </div>
                      <div className="w-full rounded-full h-2 bg-[var(--bg-tertiary)] overflow-hidden">
                        <div
                          className={cn(
                            "h-2 rounded-full transition-[width] duration-700",
                            achieved
                              ? "bg-emerald-500"
                              : pct >= 60
                                ? "bg-blue-500"
                                : "bg-amber-500",
                          )}
                          style={{ width: `${loading ? 0 : pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs text-[var(--text-tertiary)]">
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                          {GOAL_PERIOD_LABEL[goal.period] ?? goal.period}
                        </span>
                        <span className={cn(achieved && "text-emerald-500 font-medium")}>
                          {achieved
                            ? "Meta cumplida"
                            : daysLeft === null
                              ? ""
                              : daysLeft > 0
                                ? `${daysLeft} día${daysLeft !== 1 ? "s" : ""} restante${daysLeft !== 1 ? "s" : ""}`
                                : "Finalizada"}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={cn(cardClass, "p-5 sm:p-6")}>
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl flex items-center justify-center bg-amber-500/10 text-amber-500">
                  <Award size={18} />
                </span>
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">Productividad por miembro</h3>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Completadas · {periodLabel}
                  </p>
                </div>
              </div>
              <Link
                href={`/teams/${team.id}?tab=ranking`}
                className="text-xs font-medium hover:underline whitespace-nowrap"
                style={{ color: "var(--text-link)" }}
              >
                Ranking →
              </Link>
            </div>
            {loading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-9 rounded-xl animate-pulse bg-[var(--bg-secondary)]" />
                ))}
              </div>
            ) : topMembers.length === 0 ? (
              <p className="text-sm text-center py-8 text-[var(--text-tertiary)]">
                Nadie ha completado tareas en este período.
              </p>
            ) : (
              <ul className="space-y-3">
                {topMembers.map((m, idx) => (
                  <li key={m.userId} className="flex items-center gap-3">
                    <span className="w-6 text-center text-sm font-bold text-[var(--text-tertiary)] tabular-nums">
                      {idx < 3 ? ["🥇", "🥈", "🥉"][idx] : idx + 1}
                    </span>
                    <Avatar name={m.name} photoURL={m.photoURL} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-sm font-medium truncate text-[var(--text-primary)]">
                          {m.name}
                          {m.userId === user.id && (
                            <span className="ml-1 text-[11px] text-blue-500">(Tú)</span>
                          )}
                        </p>
                        <span className="text-sm font-bold tabular-nums ml-2 text-[var(--text-primary)]">
                          {m.completed}
                        </span>
                      </div>
                      <div className="w-full rounded-full h-1.5 bg-[var(--bg-tertiary)] overflow-hidden">
                        <div
                          className="h-1.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-[width] duration-500"
                          style={{ width: `${(m.completed / maxCompleted) * 100}%` }}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <Link
          href={`/teams/${team.id}`}
          className="sm:hidden flex items-center justify-center gap-2 h-11 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-sm font-medium text-[var(--text-primary)]"
        >
          <FolderOpen size={15} /> Abrir equipo
        </Link>
      </div>

      {canCreateGoals && (
        <CreateGoalModal
          isOpen={showGoalModal}
          onClose={() => setShowGoalModal(false)}
          teamId={team.id}
          userId={user.id}
        />
      )}
    </>
  );
}
