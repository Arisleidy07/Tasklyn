"use client";

import { useShallow } from "zustand/react/shallow";
import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { useAuthStore } from "@/stores/authStore";
import { useTaskStore } from "@/stores/taskStore";
import { useTeamStore } from "@/stores/teamStore";
import { useListStore } from "@/stores/listStore";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import Header from "@/components/layout/Header";
import ActivityFeed from "@/components/history/ActivityFeed";
import Dropdown from "@/components/ui/Dropdown";
import { useTeamTasks } from "@/hooks/useTeamTasks";
import {
  subscribeToTeamActivity,
  type TeamActivityEntry,
} from "@/lib/firestore";
import Avatar from "@/components/ui/Avatar";
import {
  History,
  Search,
  Calendar,
  FileText,
  Edit3,
  Archive,
  Trash2,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  UserPlus,
  Activity,
  Users,
} from "lucide-react";
import {
  format,
  parseISO,
  isToday,
  isYesterday,
  formatDistanceToNow,
} from "date-fns";
import { es } from "date-fns/locale";

interface HistoryEntry {
  id: string;
  action: string;
  performedBy: string;
  performedByName: string;
  performedByPhoto?: string;
  performedAt: string;
  taskTitle: string;
  taskId: string;
  listName: string;
  listId: string;
  details?: string;
  completedBy?: string | null;
  completedByName?: string;
  assignedTo?: string;
  assignedToName?: string;
  teamId?: string;
  /** Task no longer exists (deleted): no link to open it. */
  gone?: boolean;
  /** Free text for member events (no task involved). */
  subject?: string;
}

interface HistoryCardProps {
  entry: HistoryEntry;
  isCurrentUser: boolean;
}

function HistoryCard({ entry, isCurrentUser }: HistoryCardProps) {
  const getActionIcon = (action: string) => {
    switch (action) {
      case "created":
        return <FileText size={16} className="text-blue-500" />;
      case "updated":
        return <Edit3 size={16} className="text-yellow-500" />;
      case "completed":
        return <CheckCircle2 size={16} className="text-green-500" />;
      case "archived":
        return <Archive size={16} style={{ color: "var(--text-tertiary)" }} />;
      case "deleted":
        return <Trash2 size={16} className="text-red-500" />;
      case "assigned":
        return <Users size={16} className="text-purple-500" />;
      case "restored":
        return <RotateCcw size={16} className="text-teal-500" />;
      case "member":
        return <UserPlus size={16} className="text-indigo-500" />;
      default:
        return <Activity size={16} style={{ color: "var(--text-tertiary)" }} />;
    }
  };

  const getActionText = (action: string) => {
    switch (action) {
      case "created":
        return "creó";
      case "updated":
        return "actualizó";
      case "completed":
        return "completó";
      case "archived":
        return "archivó";
      case "deleted":
        return "eliminó";
      case "assigned":
        return "asignó";
      case "restored":
        return "restauró";
      case "member":
        return "";
      default:
        return "modificó";
    }
  };

  const getActionStyle = (action: string): React.CSSProperties => {
    switch (action) {
      case "created":
        return {
          backgroundColor: "rgba(37,99,235,0.07)",
          color: "#2563eb",
          border: "1px solid rgba(37,99,235,0.2)",
        };
      case "updated":
        return {
          backgroundColor: "rgba(202,138,4,0.07)",
          color: "#ca8a04",
          border: "1px solid rgba(202,138,4,0.2)",
        };
      case "completed":
        return {
          backgroundColor: "rgba(22,163,74,0.07)",
          color: "#16a34a",
          border: "1px solid rgba(22,163,74,0.2)",
        };
      case "archived":
        return {
          backgroundColor: "var(--bg-secondary)",
          color: "var(--text-secondary)",
          border: "1px solid var(--border-color)",
        };
      case "deleted":
        return {
          backgroundColor: "rgba(239,68,68,0.07)",
          color: "#dc2626",
          border: "1px solid rgba(239,68,68,0.2)",
        };
      case "assigned":
        return {
          backgroundColor: "rgba(147,51,234,0.07)",
          color: "#9333ea",
          border: "1px solid rgba(147,51,234,0.2)",
        };
      default:
        return {
          backgroundColor: "var(--bg-secondary)",
          color: "var(--text-secondary)",
          border: "1px solid var(--border-color)",
        };
    }
  };

  const performedAt = parseISO(entry.performedAt);
  const timeAgo = formatDistanceToNow(performedAt, {
    addSuffix: true,
    locale: es,
  });

  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      whileHover={{ x: 4 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-start gap-3 sm:gap-4 p-3 sm:p-4 rounded-xl border transition-all duration-200 overflow-hidden"
      style={
        isCurrentUser
          ? {
              backgroundColor: "rgba(37,99,235,0.04)",
              borderColor: "rgba(37,99,235,0.2)",
            }
          : {
              backgroundColor: "var(--bg-card)",
              borderColor: "var(--border-color)",
            }
      }
    >
      {/* Action Icon */}
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
        style={getActionStyle(entry.action)}
      >
        {getActionIcon(entry.action)}
      </div>

      {/* User Avatar */}
      <Avatar
        name={entry.performedByName}
        photoURL={entry.performedByPhoto}
        size="sm"
      />

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p
              className="text-sm break-words"
              style={{ color: "var(--text-primary)" }}
            >
              <span className="font-medium">{entry.performedByName}</span>{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {entry.subject ?? getActionText(entry.action)}
              </span>{" "}
              {entry.taskTitle && (
                <span
                  className="font-medium block line-clamp-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  &quot;{entry.taskTitle}&quot;
                </span>
              )}
            </p>

            {/* Additional details */}
            {entry.assignedToName && (
              <p
                className="text-sm mt-1"
                style={{ color: "var(--text-secondary)" }}
              >
                asignado a{" "}
                <span className="font-medium">{entry.assignedToName}</span>
              </p>
            )}

            {entry.completedByName &&
              entry.completedByName !== entry.performedByName && (
                <p
                  className="text-sm mt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  realizado por{" "}
                  <span className="font-medium">{entry.completedByName}</span>
                </p>
              )}

            {entry.details && (
              <p
                className="text-sm mt-1 italic break-words"
                style={{ color: "var(--text-tertiary)" }}
              >
                {entry.details}
              </p>
            )}

            <div
              className="flex items-center gap-3 mt-2 text-xs"
              style={{ color: "var(--text-tertiary)" }}
            >
              {entry.listName && (
                <span className="flex items-center gap-1 min-w-0 truncate">
                  <FileText size={12} className="flex-shrink-0" />
                  {entry.listName}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Calendar size={12} />
                {timeAgo}
              </span>
            </div>
          </div>

          {entry.taskId && entry.listId && !entry.gone && (
            <Link
              href={`/lists/${entry.listId}?task=${entry.taskId}`}
              className="tl-icon-btn tl-icon-btn-sm flex-shrink-0"
              title="Abrir tarea"
              aria-label={`Abrir tarea ${entry.taskTitle}`}
            >
              <ExternalLink size={14} />
            </Link>
          )}
        </div>
      </div>
    </motion.div>
  );
}

interface HistoryGroupProps {
  date: string;
  entries: HistoryEntry[];
  currentUserId: string;
}

function HistoryGroup({ date, entries, currentUserId }: HistoryGroupProps) {
  const isTodayGroup = isToday(parseISO(date));
  const isYesterdayGroup = isYesterday(parseISO(date));

  const getGroupTitle = () => {
    if (isTodayGroup) return "Hoy";
    if (isYesterdayGroup) return "Ayer";
    return format(parseISO(date), "d 'de' MMMM", { locale: es });
  };

  return (
    <div className="space-y-3">
      <div
        className="sticky top-0 z-10 backdrop-blur-sm py-2"
        style={{
          backgroundColor:
            "color-mix(in srgb, var(--bg-page) 95%, transparent)",
        }}
      >
        <h3
          className="text-sm font-semibold"
          style={{ color: "var(--text-secondary)" }}
        >
          {getGroupTitle()}
        </h3>
      </div>

      <div className="space-y-2">
        {entries.map((entry, index) => (
          <HistoryCard
            key={`${entry.id}-${index}`}
            entry={entry}
            isCurrentUser={entry.performedBy === currentUserId}
          />
        ))}
      </div>
    </div>
  );
}

const ACTION_OPTIONS = [
  { value: "all", label: "Todas las acciones" },
  { value: "created", label: "Creadas" },
  { value: "updated", label: "Editadas" },
  { value: "assigned", label: "Asignadas" },
  { value: "completed", label: "Completadas" },
  { value: "archived", label: "Archivadas" },
  { value: "restored", label: "Restauradas" },
  { value: "deleted", label: "Eliminadas" },
  { value: "member", label: "Miembros del equipo" },
];

/** Team activity → history action ("" = covered by task data already). */
const TEAM_ACTION_MAP: Partial<Record<TeamActivityEntry["action"], string>> = {
  task_updated: "updated",
  task_assigned: "assigned",
  task_archived: "archived",
  task_restored: "restored",
  task_deleted: "deleted",
  member_joined: "member",
  member_removed: "member",
  member_role_changed: "member",
};

export default function HistoryPage() {
  const { user } = useAuthStore(
    useShallow((s) => ({ user: s.user })),
  );
  const storeTasks = useTaskStore((s) => s.tasks);
  const { teams } = useTeamStore(useShallow((s) => ({ teams: s.teams })));
  const { lists } = useListStore(useShallow((s) => ({ lists: s.lists })));
  const searchParams = useSearchParams();
  const teamParam = searchParams.get("team");
  const tab: "tareas" | "actividad" =
    searchParams.get("tab") === "actividad" ? "actividad" : "tareas";

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAction, setSelectedAction] = useState<string>("all");
  const [selectedUser, setSelectedUser] = useState<string>("all");
  const [selectedTeam, setSelectedTeam] = useState<string>(
    teamParam ?? "all",
  );
  // Follow ?team= when it changes (e.g. "Ver historial" from a team).
  const [prevTeamParam, setPrevTeamParam] = useState(teamParam);
  if (teamParam !== prevTeamParam) {
    setPrevTeamParam(teamParam);
    if (teamParam) setSelectedTeam(teamParam);
  }

  const teamIds = useMemo(() => teams.map((t) => t.id), [teams]);
  const teamName = useMemo(
    () => new Map(teams.map((t) => [t.id, t.name])),
    [teams],
  );

  // Every task of the user's teams (all team lists) + personal/shared lists.
  const { tasks: teamTasks, listTeam } = useTeamTasks(teamIds);
  const tasks = useMemo(() => {
    const byId = new Map(storeTasks.map((t) => [t.id, t]));
    teamTasks.forEach((t) => {
      if (!byId.has(t.id)) byId.set(t.id, t);
    });
    return [...byId.values()];
  }, [storeTasks, teamTasks]);

  // Team activity log: edits, archive/restore, deletions, member events.
  const [activity, setActivity] = useState<Record<string, TeamActivityEntry[]>>(
    {},
  );
  const teamKey = [...teamIds].sort().join(",");
  useEffect(() => {
    if (!teamKey) return;
    const unsubs = teamKey.split(",").map((teamId) =>
      subscribeToTeamActivity(
        teamId,
        (entries) => setActivity((prev) => ({ ...prev, [teamId]: entries })),
        300,
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [teamKey]);

  const listName = useMemo(() => {
    const m = new Map(lists.map((l) => [l.id, l.name]));
    return (id: string | undefined) => (id ? (m.get(id) ?? "") : "");
  }, [lists]);
  const teamOfList = useMemo(() => {
    const m = new Map<string, string>(listTeam);
    lists.forEach((l) => {
      if (l.teamId) m.set(l.id, l.teamId);
    });
    return m;
  }, [lists, listTeam]);

  // Collect all foreign UIDs for batch profile resolution (before early return)
  const allUids = useMemo(() => {
    if (!user) return [];
    const uids = new Set<string>();
    tasks.forEach((task) => {
      if (task.createdBy) uids.add(task.createdBy);
      if (task.completedBy) uids.add(task.completedBy);
      if (task.performedBy) uids.add(task.performedBy);
      if (task.assignedTo) uids.add(task.assignedTo);
      if (task.archivedBy) uids.add(task.archivedBy);
      task.history?.forEach((h) => {
        if (h.performedBy) uids.add(h.performedBy);
        if (h.completedBy) uids.add(h.completedBy);
        if (h.assignedTo) uids.add(h.assignedTo);
      });
    });
    Object.values(activity)
      .flat()
      .forEach((a) => {
        const to = a.metadata?.assignedTo;
        if (typeof to === "string") uids.add(to);
      });
    uids.delete(user.id);
    return [...uids];
  }, [tasks, activity, user]);

  const { profiles } = useUserProfiles(allUids);

  const historyData = useMemo<HistoryEntry[]>(() => {
    if (!user) return [];
    const resolveName = (uid: string | undefined) => {
      if (!uid) return undefined;
      if (uid === user.id) return user.name;
      return profiles.get(uid)?.name ?? "Cargando...";
    };
    const resolvePhoto = (uid: string | undefined) => {
      if (!uid) return undefined;
      if (uid === user.id) return user.photoURL;
      return profiles.get(uid)?.photoURL;
    };

    const history: HistoryEntry[] = [];
    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const logged = new Set<string>(); // `${taskId}:${action}` from team log

    Object.values(activity)
      .flat()
      .forEach((a) => {
        const action = TEAM_ACTION_MAP[a.action];
        if (!action) return;
        const task = a.entityType === "task" ? taskById.get(a.entityId) : undefined;
        const listId =
          task?.listId ??
          (typeof a.metadata?.listId === "string" ? a.metadata.listId : "");
        if (a.entityType === "task") logged.add(`${a.entityId}:${action}`);
        const assignedTo =
          typeof a.metadata?.assignedTo === "string"
            ? a.metadata.assignedTo
            : undefined;
        history.push({
          id: `activity-${a.teamId}-${a.id}`,
          action,
          performedBy: a.userId,
          performedByName: resolveName(a.userId) ?? a.userName ?? "Usuario",
          performedByPhoto: resolvePhoto(a.userId) ?? a.userPhotoURL,
          performedAt: a.timestamp,
          taskTitle: a.entityType === "task" ? (task?.title ?? a.entityName) : "",
          taskId: a.entityType === "task" ? a.entityId : "",
          listName: listName(listId),
          listId,
          details:
            action === "updated" || action === "member" ? a.detail : undefined,
          subject:
            action === "member"
              ? a.action === "member_joined"
                ? "se unió al equipo"
                : a.action === "member_removed"
                  ? "actualizó los miembros del equipo"
                  : "cambió un rol en el equipo"
              : undefined,
          assignedTo,
          assignedToName: assignedTo ? resolveName(assignedTo) : undefined,
          teamId: a.teamId,
          gone: a.entityType === "task" && !task,
        });
      });

    tasks.forEach((task) => {
      const base = {
        taskTitle: task.title,
        taskId: task.id,
        listName: listName(task.listId),
        listId: task.listId,
        teamId: teamOfList.get(task.listId) ?? task.teamId,
      };
      history.push({
        ...base,
        id: `${task.id}-created`,
        action: "created",
        performedBy: task.createdBy,
        performedByName: resolveName(task.createdBy) ?? "Cargando...",
        performedByPhoto: resolvePhoto(task.createdBy),
        performedAt: task.createdAt,
        details: "Tarea creada",
      });

      if (task.completedAt && task.completedBy) {
        history.push({
          ...base,
          id: `${task.id}-completed`,
          action: "completed",
          performedBy: task.completedBy,
          performedByName: resolveName(task.completedBy) ?? "Cargando...",
          performedByPhoto: resolvePhoto(task.completedBy),
          performedAt: task.completedAt,
          details: "Tarea marcada como completada",
          completedBy: task.performedBy ?? null,
          completedByName: resolveName(task.performedBy ?? undefined),
        });
      }

      // Assignment made at creation (later reassignments come from the log).
      if (task.assignedTo && !logged.has(`${task.id}:assigned`)) {
        history.push({
          ...base,
          id: `${task.id}-assigned`,
          action: "assigned",
          performedBy: task.createdBy,
          performedByName: resolveName(task.createdBy) ?? "Cargando...",
          performedByPhoto: resolvePhoto(task.createdBy),
          performedAt: task.createdAt,
          details: "Tarea asignada",
          assignedTo: task.assignedTo,
          assignedToName: resolveName(task.assignedTo),
        });
      }

      if (
        task.status === "archived" &&
        task.archivedAt &&
        !logged.has(`${task.id}:archived`)
      ) {
        const by = task.archivedBy ?? task.createdBy;
        history.push({
          ...base,
          id: `${task.id}-archived`,
          action: "archived",
          performedBy: by,
          performedByName: resolveName(by) ?? "Cargando...",
          performedByPhoto: resolvePhoto(by),
          performedAt: task.archivedAt,
          details: "Tarea archivada",
        });
      }

      task.history?.forEach((historyEntry) => {
        const storedName = historyEntry.performedByName;
        history.push({
          ...base,
          id: `${task.id}-history-${historyEntry.id}`,
          action: historyEntry.action,
          performedBy: historyEntry.performedBy,
          performedByName:
            resolveName(historyEntry.performedBy) ?? storedName ?? "Usuario",
          performedByPhoto: resolvePhoto(historyEntry.performedBy),
          performedAt: historyEntry.performedAt,
          details: historyEntry.details,
          completedBy: historyEntry.completedBy,
          completedByName: resolveName(historyEntry.completedBy),
          assignedTo: historyEntry.assignedTo,
          assignedToName: resolveName(historyEntry.assignedTo),
        });
      });
    });

    history.sort(
      (a, b) =>
        new Date(b.performedAt).getTime() - new Date(a.performedAt).getTime(),
    );
    return history;
  }, [tasks, activity, profiles, user, listName, teamOfList]);

  const userOptions = useMemo(() => {
    const seen = new Map<string, string>();
    historyData.forEach((e) => {
      if (e.performedBy && !seen.has(e.performedBy)) {
        seen.set(e.performedBy, e.performedByName);
      }
    });
    const others = [...seen.entries()]
      .filter(([id]) => id !== user?.id)
      .sort((a, b) => a[1].localeCompare(b[1], "es"))
      .map(([value, label]) => ({ value, label }));
    return [
      { value: "all", label: "Todos los usuarios" },
      ...(user ? [{ value: user.id, label: `${user.name} (Yo)` }] : []),
      ...others,
    ];
  }, [historyData, user]);

  const teamOptions = useMemo(
    () => [
      { value: "all", label: "Todo (equipos y personal)" },
      ...[...teams]
        .sort((a, b) => a.name.localeCompare(b.name, "es"))
        .map((t) => ({ value: t.id, label: t.name })),
      { value: "personal", label: "Solo listas personales" },
    ],
    [teams],
  );

  // Filter history data
  const q = searchQuery.trim().toLowerCase();
  const filteredHistory = historyData.filter((entry) => {
    const matchesSearch =
      !q ||
      entry.taskTitle.toLowerCase().includes(q) ||
      entry.performedByName.toLowerCase().includes(q) ||
      entry.listName.toLowerCase().includes(q) ||
      (entry.details ?? "").toLowerCase().includes(q);
    const matchesAction =
      selectedAction === "all" ||
      entry.action === selectedAction ||
      (selectedAction === "updated" && entry.action.endsWith("_changed"));
    const matchesUser =
      selectedUser === "all" || entry.performedBy === selectedUser;
    const matchesTeam =
      selectedTeam === "all" ||
      (selectedTeam === "personal" ? !entry.teamId : entry.teamId === selectedTeam);
    return matchesSearch && matchesAction && matchesUser && matchesTeam;
  });

  // Group by local date
  const groupedHistory = filteredHistory.reduce(
    (groups, entry) => {
      const date = format(new Date(entry.performedAt), "yyyy-MM-dd");
      if (!groups[date]) {
        groups[date] = [];
      }
      groups[date].push(entry);
      return groups;
    },
    {} as Record<string, HistoryEntry[]>,
  );

  if (!user) return null;

  const activeTeamName =
    selectedTeam !== "all" && selectedTeam !== "personal"
      ? teamName.get(selectedTeam)
      : undefined;
  const hasFilters =
    !!q ||
    selectedAction !== "all" ||
    selectedUser !== "all" ||
    selectedTeam !== "all";

  return (
    <>
      <Header
        title="Historial"
        description={
          tab === "actividad"
            ? "Todo lo que ocurre en tus listas y equipos, en tiempo real"
            : activeTeamName
              ? `Creación, edición, asignación, finalización y archivado de tareas · ${activeTeamName}`
              : "Creación, edición, asignación, finalización y archivado de tareas"
        }
        showMenuButton={true}
      />

      <nav
        role="tablist"
        aria-label="Secciones del historial"
        className="flex gap-1 px-3 sm:px-4 md:px-8 pt-3 max-w-[1200px] mx-auto"
      >
        {([
          { id: "tareas", label: "Tareas", href: "/history" },
          { id: "actividad", label: "Actividad", href: "/history?tab=actividad" },
        ] as const).map((t) => (
          <Link
            key={t.id}
            href={t.href}
            role="tab"
            aria-selected={tab === t.id}
            replace
            className="px-4 h-9 inline-flex items-center rounded-lg text-sm font-medium transition-colors"
            style={{
              backgroundColor: tab === t.id ? "var(--bg-secondary)" : "transparent",
              color: tab === t.id ? "var(--text-primary)" : "var(--text-secondary)",
            }}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "actividad" ? (
        <ActivityFeed />
      ) : (
      <div className="p-3 sm:p-4 md:p-8 space-y-6 max-w-[1200px] mx-auto pb-24 md:pb-8">
        {/* Search and Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] gap-3">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-tertiary)" }}
            />
            <input
              type="text"
              placeholder="Buscar en el historial..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Buscar en el historial"
              className="w-full h-10 pl-10 pr-4 rounded-[10px] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{
                border: "1px solid var(--border-input)",
                backgroundColor: "var(--bg-input)",
                color: "var(--text-primary)",
              }}
            />
          </div>
          <Dropdown
            ariaLabel="Filtrar por equipo"
            value={selectedTeam}
            options={teamOptions}
            onChange={setSelectedTeam}
            fullWidth
            menuMinWidth={230}
          />
          <Dropdown
            ariaLabel="Filtrar por acción"
            value={selectedAction}
            options={ACTION_OPTIONS}
            onChange={setSelectedAction}
            fullWidth
            menuMinWidth={210}
          />
          <Dropdown
            ariaLabel="Filtrar por usuario"
            value={selectedUser}
            options={userOptions}
            onChange={setSelectedUser}
            fullWidth
            menuMinWidth={220}
          />
        </div>

        {/* History Content */}
        {Object.keys(groupedHistory).length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-16"
          >
            <div
              className="w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-4"
              style={{ backgroundColor: "var(--bg-secondary)" }}
            >
              <History size={32} style={{ color: "var(--text-tertiary)" }} />
            </div>
            <h3
              className="text-xl font-semibold mb-2"
              style={{ color: "var(--text-primary)" }}
            >
              Sin historial
            </h3>
            <p
              className="max-w-sm mx-auto"
              style={{ color: "var(--text-secondary)" }}
            >
              {hasFilters
                ? "No se encontraron actividades con los filtros seleccionados."
                : "No hay actividades registradas aún."}
            </p>
          </motion.div>
        ) : (
          <div className="space-y-6">
            {Object.entries(groupedHistory).map(([date, entries]) => (
              <HistoryGroup
                key={date}
                date={date}
                entries={entries}
                currentUserId={user.id}
              />
            ))}
          </div>
        )}
      </div>
      )}
    </>
  );
}
