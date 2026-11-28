"use client";

/**
 * Main dashboard overview. Pure and props-driven so the public landing page
 * can render the exact same UI with clearly-labelled demo data.
 */

import React, { useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  addDays,
  differenceInCalendarDays,
  format,
  isSameDay,
  parseISO,
  subDays,
} from "date-fns";
import { es } from "date-fns/locale";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  ListTodo,
  Plus,
  Sparkles,
  Target,
} from "lucide-react";
import type { Task, TaskList } from "@/types";
import type { ActivityItem } from "@/stores/activityStore";
import { PRIORITY_CONFIG } from "@/lib/priority";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });

export const PRIORITY_HEX: Record<string, string> = {
  urgent: "#ef4444",
  high: "#f97316",
  medium: "#f59e0b",
  normal: "#64748b",
  low: "#22c55e",
};

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  normal: 3,
  low: 4,
};

const ACTION_TEXT: Record<string, string> = {
  completed: "completó",
  created: "creó",
  updated: "editó",
  deleted: "eliminó",
  commented: "comentó en",
  assigned: "asignó",
  archived: "archivó",
  restored: "restauró",
  invited: "invitó a",
  joined: "se unió a",
};

export interface DashboardOverviewProps {
  userName: string;
  lists: TaskList[];
  tasks: Task[];
  activities: ActivityItem[];
  /** Reference "now" — injectable so demo/SSR output is stable. */
  now?: Date;
  isDark?: boolean;
  /** Landing-page demo: links are inert and a demo badge is shown. */
  demo?: boolean;
  onCreateList?: () => void;
  canCreateList?: boolean;
}

function toISODate(d: Date) {
  return format(d, "yyyy-MM-dd");
}

function dueLabel(dueDate: string, today: Date) {
  const d = parseISO(dueDate);
  const diff = differenceInCalendarDays(d, today);
  if (diff < 0) {
    const n = Math.abs(diff);
    return { text: n === 1 ? "Venció ayer" : `Vencida hace ${n} días`, tone: "error" as const };
  }
  if (diff === 0) return { text: "Hoy", tone: "warning" as const };
  if (diff === 1) return { text: "Mañana", tone: "default" as const };
  if (diff < 7) {
    const w = format(d, "EEEE", { locale: es });
    return { text: w.charAt(0).toUpperCase() + w.slice(1), tone: "default" as const };
  }
  return { text: format(d, "d MMM", { locale: es }), tone: "default" as const };
}

function greeting(now: Date) {
  const h = now.getHours();
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** Link that becomes a plain element in demo mode. */
function MaybeLink({
  demo,
  href,
  className,
  children,
  ...rest
}: {
  demo?: boolean;
  href: string;
  className?: string;
  children: React.ReactNode;
} & React.AriaAttributes) {
  if (demo) return <div className={className}>{children}</div>;
  return (
    <Link href={href} className={className} {...rest}>
      {children}
    </Link>
  );
}

function CardHeader({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold leading-tight truncate" style={{ color: "var(--text-primary)" }}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-[12px] leading-tight mt-0.5 truncate" style={{ color: "var(--text-tertiary)" }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action}
    </div>
  );
}

function SeeAll({ demo, href, label = "Ver todo" }: { demo?: boolean; href: string; label?: string }) {
  return (
    <MaybeLink
      demo={demo}
      href={href}
      className="text-[12px] font-medium flex items-center gap-1 flex-shrink-0 hover:underline"
    >
      <span style={{ color: "var(--text-link)" }} className="flex items-center gap-1">
        {label} <ArrowRight size={12} />
      </span>
    </MaybeLink>
  );
}

export default function DashboardOverview({
  userName,
  lists,
  tasks,
  activities,
  now: nowProp,
  isDark,
  demo,
  onCreateList,
  canCreateList = true,
}: DashboardOverviewProps) {
  const now = useMemo(() => nowProp ?? new Date(), [nowProp]);
  const todayISO = toISODate(now);

  const data = useMemo(() => {
    const listIds = new Set(lists.map((l) => l.id));
    const active = tasks.filter((t) => listIds.has(t.listId) && t.status !== "archived");
    const pending = active.filter((t) => t.status === "pending");
    const completed = active.filter((t) => t.status === "completed");
    const overdue = pending.filter((t) => t.dueDate && t.dueDate < todayISO);
    const dueToday = pending.filter((t) => t.dueDate === todayISO);

    const weekStart = subDays(now, 6);
    const prevStart = subDays(now, 13);
    const completedAt = (t: Task) => {
      if (!t.completedAt) return null;
      const d = parseISO(t.completedAt);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const doneThisWeek = completed.filter((t) => {
      const d = completedAt(t);
      return d && differenceInCalendarDays(d, weekStart) >= 0 && differenceInCalendarDays(now, d) >= 0;
    }).length;
    const donePrevWeek = completed.filter((t) => {
      const d = completedAt(t);
      return d && differenceInCalendarDays(d, prevStart) >= 0 && differenceInCalendarDays(weekStart, d) > 0;
    }).length;

    const week = Array.from({ length: 7 }, (_, i) => {
      const day = subDays(now, 6 - i);
      return {
        label: format(day, "EEE", { locale: es }).replace(".", ""),
        done: completed.filter((t) => {
          const d = completedAt(t);
          return d && isSameDay(d, day);
        }).length,
        created: active.filter((t) => {
          const d = parseISO(t.createdAt);
          return !Number.isNaN(d.getTime()) && isSameDay(d, day);
        }).length,
      };
    });

    // Focus: overdue → today → upcoming → undated; then by priority.
    const focus = [...pending]
      .sort((a, b) => {
        const da = a.dueDate ?? "9999-99-99";
        const db = b.dueDate ?? "9999-99-99";
        if (da !== db) return da < db ? -1 : 1;
        return (PRIORITY_RANK[a.priority ?? "normal"] ?? 3) - (PRIORITY_RANK[b.priority ?? "normal"] ?? 3);
      })
      .slice(0, 7);

    const perList = new Map<string, { pending: number; completed: number }>();
    for (const t of active) {
      const s = perList.get(t.listId) ?? { pending: 0, completed: 0 };
      if (t.status === "completed") s.completed += 1;
      else s.pending += 1;
      perList.set(t.listId, s);
    }

    const priorities = (["urgent", "high", "medium", "low"] as const).map((p) => ({
      key: p,
      label: PRIORITY_CONFIG[p]?.label ?? p,
      count: pending.filter((t) => t.priority === p).length,
    }));
    const noPriority = pending.filter((t) => !t.priority || t.priority === "normal").length;

    const upcoming = pending.filter((t) => {
      if (!t.dueDate) return false;
      return t.dueDate > todayISO && t.dueDate <= toISODate(addDays(now, 7));
    }).length;

    return {
      active,
      pending,
      completed,
      overdue,
      dueToday,
      upcoming,
      doneThisWeek,
      donePrevWeek,
      week,
      focus,
      perList,
      priorities,
      noPriority,
      completionRate: active.length ? Math.round((completed.length / active.length) * 100) : 0,
    };
  }, [lists, tasks, now, todayISO]);

  const listName = (id: string) => lists.find((l) => l.id === id)?.name ?? "";
  const firstName = userName.split(" ")[0] || userName;

  const summary =
    data.overdue.length > 0
      ? `Tienes ${data.dueToday.length} ${data.dueToday.length === 1 ? "tarea" : "tareas"} para hoy y ${data.overdue.length} ${data.overdue.length === 1 ? "vencida" : "vencidas"}.`
      : data.dueToday.length > 0
        ? `Tienes ${data.dueToday.length} ${data.dueToday.length === 1 ? "tarea" : "tareas"} para hoy.`
        : data.pending.length > 0
          ? "No tienes tareas para hoy. Buen momento para adelantar pendientes."
          : "Todo al día. ¡Buen trabajo!";

  const weekDelta = data.doneThisWeek - data.donePrevWeek;

  const kpis = [
    {
      label: "Pendientes",
      value: data.pending.length,
      hint: `en ${lists.length} ${lists.length === 1 ? "lista" : "listas"}`,
      icon: Circle,
      color: "var(--accent)",
      bg: "var(--accent-soft)",
    },
    {
      label: "Para hoy",
      value: data.dueToday.length,
      hint: data.upcoming > 0 ? `${data.upcoming} en los próximos 7 días` : "Nada más esta semana",
      icon: CalendarDays,
      color: "var(--text-warning)",
      bg: "var(--bg-warning)",
    },
    {
      label: "Vencidas",
      value: data.overdue.length,
      hint: data.overdue.length > 0 ? "Requieren atención" : "Ninguna vencida",
      icon: AlertTriangle,
      color: data.overdue.length > 0 ? "var(--text-error)" : "var(--text-tertiary)",
      bg: data.overdue.length > 0 ? "var(--bg-error)" : "var(--bg-secondary)",
    },
    {
      label: "Completadas",
      value: data.doneThisWeek,
      hint:
        weekDelta === 0
          ? "Últimos 7 días"
          : `7 días · ${weekDelta > 0 ? "+" : ""}${weekDelta} vs. anterior`,
      icon: CheckCircle2,
      color: "var(--text-success)",
      bg: "var(--bg-success)",
    },
  ];

  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const chartOptions: ApexCharts.ApexOptions = {
    chart: {
      type: "bar",
      toolbar: { show: false },
      fontFamily: "inherit",
      background: "transparent",
      animations: { enabled: !demo, speed: 400 },
      zoom: { enabled: false },
    },
    colors: [isDark ? "#3b82f6" : "#2563eb", isDark ? "#334155" : "#cbd5e1"],
    plotOptions: { bar: { columnWidth: "52%", borderRadius: 4, borderRadiusApplication: "end" } },
    dataLabels: { enabled: false },
    stroke: { show: true, width: 2, colors: ["transparent"] },
    grid: {
      borderColor: isDark ? "rgba(148,163,184,0.12)" : "rgba(148,163,184,0.25)",
      strokeDashArray: 4,
      padding: { left: 4, right: 4, top: -8 },
    },
    xaxis: {
      categories: data.week.map((d) => d.label),
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: { style: { colors: axisColor, fontSize: "11px" } },
    },
    yaxis: {
      min: 0,
      forceNiceScale: true,
      decimalsInFloat: 0,
      labels: { style: { colors: axisColor, fontSize: "11px" }, formatter: (v) => String(Math.round(v)) },
    },
    legend: {
      position: "top",
      horizontalAlign: "right",
      fontSize: "12px",
      labels: { colors: axisColor },
      markers: { size: 5, shape: "circle" },
    },
    tooltip: { theme: isDark ? "dark" : "light", y: { formatter: (v) => `${v} ${v === 1 ? "tarea" : "tareas"}` } },
    states: { hover: { filter: { type: "darken" } } },
  };

  const priorityTotal = data.priorities.reduce((s, p) => s + p.count, 0) + data.noPriority;

  return (
    <div className="space-y-5">
      {/* Greeting */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium first-letter:uppercase" style={{ color: "var(--text-tertiary)" }}>
            {format(now, "EEEE, d 'de' MMMM", { locale: es })}
          </p>
          <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.015em] mt-0.5" style={{ color: "var(--text-primary)" }}>
            {greeting(now)}, {firstName}
          </h1>
          <p className="text-[14px] mt-1" style={{ color: "var(--text-secondary)" }}>
            {summary}
          </p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <MaybeLink demo={demo} href="/calendar" className="tl-btn tl-btn-secondary">
            <CalendarDays size={15} /> Calendario
          </MaybeLink>
          {onCreateList || demo ? (
            <button
              type="button"
              onClick={onCreateList}
              disabled={!canCreateList}
              className="tl-btn tl-btn-primary"
              tabIndex={demo ? -1 : undefined}
            >
              <Plus size={15} /> Nueva lista
            </button>
          ) : null}
        </div>
      </section>

      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Indicadores">
        {kpis.map((k) => (
          <div key={k.label} className="tl-card p-4 flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium truncate" style={{ color: "var(--text-secondary)" }}>
                {k.label}
              </span>
              <span className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: k.bg, color: k.color }}>
                <k.icon size={15} />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-[28px] font-semibold leading-none tabular-nums tracking-tight" style={{ color: "var(--text-primary)" }}>
                {k.value}
              </p>
              <p className="text-[12px] mt-1.5 truncate" style={{ color: "var(--text-tertiary)" }}>
                {k.hint}
              </p>
            </div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          {/* Focus */}
          <section className="tl-card overflow-hidden">
            <CardHeader
              icon={<Target size={16} />}
              title="En foco"
              subtitle="Vencidas, de hoy y próximas, por prioridad"
              action={<SeeAll demo={demo} href="/calendar" label="Calendario" />}
            />
            {data.focus.length === 0 ? (
              <div className="px-5 pb-6 pt-2 flex items-center gap-3">
                <span className="w-9 h-9 rounded-full flex items-center justify-center" style={{ backgroundColor: "var(--bg-success)", color: "var(--text-success)" }}>
                  <Sparkles size={16} />
                </span>
                <p className="text-[14px]" style={{ color: "var(--text-secondary)" }}>
                  No tienes tareas pendientes. ¡Todo al día!
                </p>
              </div>
            ) : (
              <ul className="pb-2">
                {data.focus.map((t) => {
                  const due = t.dueDate ? dueLabel(t.dueDate, now) : null;
                  return (
                    <li key={t.id}>
                      <MaybeLink
                        demo={demo}
                        href={`/lists/${t.listId}?task=${encodeURIComponent(t.id)}`}
                        className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-[var(--bg-hover)] min-w-0"
                      >
                        <span
                          className="w-[18px] h-[18px] rounded-full border-2 flex-shrink-0"
                          style={{ borderColor: PRIORITY_HEX[t.priority ?? "normal"] ?? "var(--border-input)" }}
                          aria-hidden
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-[14px] font-medium truncate" style={{ color: "var(--text-primary)" }}>
                            {t.title}
                          </p>
                          <p className="text-[12px] truncate" style={{ color: "var(--text-tertiary)" }}>
                            {listName(t.listId)}
                            {t.priority && t.priority !== "normal" && PRIORITY_CONFIG[t.priority] && (
                              <> · {PRIORITY_CONFIG[t.priority].label}</>
                            )}
                          </p>
                          {due && (
                            <p
                              className="sm:hidden text-[12px] font-medium mt-0.5"
                              style={{ color: due.tone === "error" ? "var(--text-error)" : due.tone === "warning" ? "var(--text-warning)" : "var(--text-secondary)" }}
                            >
                              {due.text}
                              {t.dueTime && due.tone !== "error" ? ` · ${t.dueTime}` : ""}
                            </p>
                          )}
                        </div>
                        {due && (
                          <span
                            className="tl-badge flex-shrink-0 !font-medium !hidden sm:!inline-flex"
                            style={{
                              backgroundColor:
                                due.tone === "error" ? "var(--bg-error)" : due.tone === "warning" ? "var(--bg-warning)" : "var(--bg-secondary)",
                              color:
                                due.tone === "error" ? "var(--text-error)" : due.tone === "warning" ? "var(--text-warning)" : "var(--text-secondary)",
                            }}
                          >
                            <Clock size={12} />
                            {due.text}
                            {t.dueTime && due.tone !== "error" ? ` · ${t.dueTime}` : ""}
                          </span>
                        )}
                      </MaybeLink>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Productivity */}
          <section className="tl-card overflow-hidden">
            <CardHeader
              icon={<Activity size={16} />}
              title="Productividad semanal"
              subtitle={`${data.doneThisWeek} completadas en los últimos 7 días · ${data.completionRate}% de avance general`}
            />
            <div className="px-3 pb-3 h-[240px]">
              <Chart
                type="bar"
                height={230}
                options={chartOptions}
                series={[
                  { name: "Completadas", data: data.week.map((d) => d.done) },
                  { name: "Creadas", data: data.week.map((d) => d.created) },
                ]}
              />
            </div>
          </section>
        </div>

        {/* Right column */}
        <div className="space-y-4 min-w-0">
          {/* Lists */}
          <section className="tl-card overflow-hidden">
            <CardHeader
              icon={<ListTodo size={16} />}
              title="Mis listas"
              subtitle={`${lists.length} ${lists.length === 1 ? "lista" : "listas"}`}
              action={<SeeAll demo={demo} href="/dashboard?section=lists&view=todas" />}
            />
            <ul className="pb-2">
              {[...lists]
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                .slice(0, 5)
                .map((l) => {
                  const s = data.perList.get(l.id) ?? { pending: 0, completed: 0 };
                  const total = s.pending + s.completed;
                  const pct = total ? Math.round((s.completed / total) * 100) : 0;
                  const accent = l.color || "var(--accent)";
                  return (
                    <li key={l.id}>
                      <MaybeLink
                        demo={demo}
                        href={`/lists/${l.id}`}
                        className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-[var(--bg-hover)] min-w-0"
                      >
                        <span
                          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-[15px]"
                          style={{ backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`, color: accent }}
                        >
                          {l.icon || <ListTodo size={15} />}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[13px] font-medium truncate" style={{ color: "var(--text-primary)" }}>
                              {l.name}
                            </p>
                            <span className="text-[11px] tabular-nums flex-shrink-0" style={{ color: "var(--text-tertiary)" }}>
                              {s.pending} pend.
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: accent }} />
                          </div>
                        </div>
                      </MaybeLink>
                    </li>
                  );
                })}
            </ul>
          </section>

          {/* Priorities */}
          <section className="tl-card overflow-hidden">
            <CardHeader icon={<AlertTriangle size={16} />} title="Pendientes por prioridad" />
            <div className="px-5 pb-5">
              <div className="flex h-2 rounded-full overflow-hidden gap-0.5" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                {priorityTotal > 0 &&
                  [...data.priorities, { key: "normal", label: "Sin prioridad", count: data.noPriority }].map(
                    (p) =>
                      p.count > 0 && (
                        <div key={p.key} style={{ width: `${(p.count / priorityTotal) * 100}%`, backgroundColor: PRIORITY_HEX[p.key] }} />
                      ),
                  )}
              </div>
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5">
                {[...data.priorities, { key: "normal", label: "Sin prioridad", count: data.noPriority }].map((p) => (
                  <li key={p.key} className="flex items-center gap-2 text-[13px] min-w-0">
                    <span className="tl-dot" style={{ backgroundColor: PRIORITY_HEX[p.key] }} />
                    <span className="truncate" style={{ color: "var(--text-secondary)" }}>
                      {p.label}
                    </span>
                    <span className="ml-auto font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
                      {p.count}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Recent activity */}
          <section className="tl-card overflow-hidden">
            <CardHeader
              icon={<Activity size={16} />}
              title="Actividad reciente"
              action={<SeeAll demo={demo} href="/activity" />}
            />
            {activities.length === 0 ? (
              <p className="px-5 pb-5 text-[13px]" style={{ color: "var(--text-tertiary)" }}>
                Aún no hay actividad. Aquí verás lo que pasa en tus listas.
              </p>
            ) : (
              <ul className="pb-2">
                {activities.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <MaybeLink
                      demo={demo}
                      href={
                        a.listId
                          ? a.targetType === "task" && a.action !== "deleted"
                            ? `/lists/${a.listId}?task=${encodeURIComponent(a.targetId)}`
                            : `/lists/${a.listId}`
                          : "/activity"
                      }
                      className="flex items-start gap-3 px-5 py-2.5 transition-colors hover:bg-[var(--bg-hover)] min-w-0"
                    >
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold flex-shrink-0 overflow-hidden"
                        style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                      >
                        {a.userPhotoURL ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={a.userPhotoURL} alt="" className="w-full h-full object-cover" />
                        ) : (
                          a.userName.charAt(0).toUpperCase()
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] leading-snug" style={{ color: "var(--text-secondary)" }}>
                          <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                            {a.userName}
                          </span>{" "}
                          {ACTION_TEXT[a.action] ?? "actualizó"}{" "}
                          <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                            {a.targetName}
                          </span>
                        </p>
                        <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--text-tertiary)" }}>
                          {[a.listName || a.teamName, formatRelative(a.timestamp, now)].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </MaybeLink>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function formatRelative(iso: string, now: Date) {
  const d = parseISO(iso);
  if (Number.isNaN(d.getTime())) return "";
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return "ahora";
  if (mins < 60) return `hace ${mins} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.floor(h / 24);
  if (days === 1) return "ayer";
  if (days < 7) return `hace ${days} días`;
  return format(d, "d MMM", { locale: es });
}

