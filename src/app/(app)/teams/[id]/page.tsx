"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  Users,
  Crown,
  Shield,
  User,
  Eye,
  Plus,
  Settings,
  Trash2,
  ChevronRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
  TrendingUp,
  BarChart3,
  ArrowLeft,
  FolderOpen,
  Star,
  Edit3,
  History,
  Trophy,
  Link2,
  Calendar,
  ClipboardList,
  Loader2,
  LogOut,
} from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import { useListStore } from "@/stores/listStore";
import { showToast } from "@/stores/toastStore";
import { notifyUser } from "@/lib/notify";
import Header from "@/components/layout/Header";
import ConfirmDeleteDialog from "@/components/ui/ConfirmDeleteDialog";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import TeamImage from "@/components/ui/TeamImage";
import Dropdown from "@/components/ui/Dropdown";
import CreateListModal from "@/components/lists/CreateListModal";
import {
  SortableListContainer,
  SortableListItem,
} from "@/components/lists/SortableListContainer";
import DeleteTeamModal from "@/components/teams/DeleteTeamModal";
import EditTeamModal from "@/components/teams/EditTeamModal";
import TeamInviteModal from "@/components/teams/TeamInviteModal";
import TeamRanking from "@/components/teams/TeamRanking";
import ReportsList from "@/components/reports/ReportsList";
import ReportDetail from "@/components/reports/ReportDetail";
import { useTeamTasks } from "@/hooks/useTeamTasks";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import { computeRanking } from "@/lib/ranking";
import { openLinkedReportTask } from "@/lib/reportNavigation";
import { subscribeToTeamActivity, type TeamActivityEntry } from "@/lib/firestore";
import {
  TEAM_ROLE_DESCRIPTION,
  TEAM_ROLE_LABEL,
  formatShortDate,
} from "@/lib/teamUtils";
import { cn } from "@/lib/utils";
import type { Task, TaskList, TeamRole } from "@/types";

type TabId = "panel" | "lists" | "members" | "ranking" | "reports" | "config";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "panel", label: "Panel", icon: BarChart3 },
  { id: "lists", label: "Listas", icon: FolderOpen },
  { id: "members", label: "Miembros", icon: Users },
  { id: "ranking", label: "Ranking", icon: Trophy },
  { id: "reports", label: "Reportes", icon: ClipboardList },
  { id: "config", label: "Configuración", icon: Settings },
];

const isTabId = (v: string | null): v is TabId =>
  !!v && TABS.some((t) => t.id === v);

const ROLE_ICON: Record<TeamRole, React.ElementType> = {
  owner: Crown,
  admin: Shield,
  member: User,
  viewer: Eye,
};

const ROLE_BADGE: Record<TeamRole, string> = {
  owner: "bg-amber-500/10 text-amber-500",
  admin: "bg-blue-500/10 text-blue-500",
  member: "bg-[var(--bg-secondary)] text-[var(--text-secondary)]",
  viewer: "bg-[var(--bg-secondary)] text-[var(--text-tertiary)]",
};

const ROLE_ORDER: Record<TeamRole, number> = {
  owner: 0,
  admin: 1,
  member: 2,
  viewer: 3,
};

interface MemberRow {
  id: string;
  name: string;
  email: string;
  photoURL?: string;
  role: TeamRole;
  joinedAt: string;
  completedTasks: number;
  openTasks: number;
}

const cardClass =
  "rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]";

function RoleBadge({ role }: { role: TeamRole }) {
  const Icon = ROLE_ICON[role];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full whitespace-nowrap",
        ROLE_BADGE[role],
      )}
    >
      <Icon size={11} />
      {TEAM_ROLE_LABEL[role]}
    </span>
  );
}

function PageSkeleton() {
  return (
    <div className="p-3 sm:p-4 md:p-8 max-w-[1200px] mx-auto space-y-6">
      <div className="h-12 rounded-xl animate-pulse bg-[var(--bg-secondary)]" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl animate-pulse bg-[var(--bg-secondary)]"
          />
        ))}
      </div>
      <div className="h-28 rounded-2xl animate-pulse bg-[var(--bg-secondary)]" />
    </div>
  );
}

export default function TeamDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const teamId = params.id as string;

  const user = useAuthStore((s) => s.user);
  const team = useTeamStore(
    (s) => s.teams.find((t) => t.id === teamId) ?? null,
  );
  const teamsReady = useTeamStore((s) => s.teamsReady);
  const subMembers = useTeamStore((s) => s.teamMembers[teamId]);
  const subMembersLoading = useTeamStore(
    (s) => s.teamMembersLoading[teamId] !== false,
  );
  const lists = useListStore((s) => s.lists);
  const reorderLists = useListStore((s) => s.reorderLists);

  // Tab lives in the URL (?tab=) so refresh, back and deep links work.
  const tabParam = searchParams.get("tab");
  const activeTab: TabId = isTabId(tabParam) ? tabParam : "panel";
  const setActiveTab = (tab: TabId) => {
    const next = new URLSearchParams(searchParams.toString());
    if (tab === "panel") next.delete("tab");
    else next.set("tab", tab);
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  };

  const { tasks: allTeamTasks, loading: teamTasksLoading } = useTeamTasks(
    teamId ? [teamId] : [],
  );
  const [reportDetailId, setReportDetailId] = useState<string | null>(null);
  const [activityLog, setActivityLog] = useState<TeamActivityEntry[] | null>(
    null,
  );
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showCreateListModal, setShowCreateListModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [savingSetting, setSavingSetting] = useState(false);
  // Set once the team was deleted here, so the page does not flash
  // "not found" while navigating away.
  const [leaving, setLeaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [transferTo, setTransferTo] = useState("");
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const [transferLoading, setTransferLoading] = useState(false);
  const [leaveLoading, setLeaveLoading] = useState(false);

  // Live members subcollection.
  useEffect(() => {
    if (!teamId) return;
    const store = useTeamStore.getState();
    store.subscribeToMembersForTeam(teamId);
    return () => store.unsubscribeFromMembersForTeam(teamId);
  }, [teamId]);

  // Latest team movements for the panel preview (full log: Historial).
  useEffect(() => {
    if (!teamId) return;
    return subscribeToTeamActivity(teamId, setActivityLog, 5);
  }, [teamId]);

  // ── Members: subcollection (authoritative) merged with legacy arrays ──
  const rawMembers = useMemo(() => {
    if (!team) return [];
    const map = new Map<
      string,
      {
        userId: string;
        role: TeamRole;
        joinedAt: string;
        name?: string;
        email?: string;
        photoURL?: string;
      }
    >();
    (subMembers ?? []).forEach((m) =>
      map.set(m.userId, {
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt,
        name: m.name,
        email: m.email,
        photoURL: m.photoURL,
      }),
    );
    team.members?.forEach((m) => {
      if (!map.has(m.userId))
        map.set(m.userId, { userId: m.userId, role: m.role, joinedAt: m.joinedAt });
    });
    team.memberIds?.forEach((id) => {
      if (!map.has(id))
        map.set(id, { userId: id, role: "member", joinedAt: team.createdAt });
    });
    const owner = map.get(team.owner);
    map.set(team.owner, {
      ...(owner ?? { userId: team.owner, joinedAt: team.createdAt }),
      role: "owner",
    });
    return [...map.values()];
  }, [team, subMembers]);

  const { profiles } = useUserProfiles(
    rawMembers.filter((m) => !m.name || !m.photoURL).map((m) => m.userId),
  );

  const teamTasks = useMemo(
    () => allTeamTasks.filter((t) => t.status !== "archived"),
    [allTeamTasks],
  );

  const members: MemberRow[] = useMemo(() => {
    const completed = new Map<string, number>();
    const open = new Map<string, number>();
    teamTasks.forEach((t) => {
      if (t.status === "completed" && t.completedBy)
        completed.set(t.completedBy, (completed.get(t.completedBy) ?? 0) + 1);
      else if (t.status === "pending" && t.assignedTo)
        open.set(t.assignedTo, (open.get(t.assignedTo) ?? 0) + 1);
    });
    return rawMembers
      .map((m) => {
        const p = profiles.get(m.userId);
        const isMe = m.userId === user?.id;
        return {
          id: m.userId,
          name: m.name || p?.name || (isMe ? user?.name : "") || "Usuario",
          email: m.email || p?.email || (isMe ? user?.email : "") || "",
          photoURL: m.photoURL || p?.photoURL || (isMe ? user?.photoURL : undefined),
          role: m.role,
          joinedAt: m.joinedAt,
          completedTasks: completed.get(m.userId) ?? 0,
          openTasks: open.get(m.userId) ?? 0,
        };
      })
      .sort(
        (a, b) =>
          ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
          a.name.localeCompare(b.name, "es"),
      );
  }, [rawMembers, profiles, teamTasks, user]);

  const userRole: TeamRole =
    (team && user && team.owner === user.id
      ? "owner"
      : rawMembers.find((m) => m.userId === user?.id)?.role) ?? "viewer";
  const isOwner = userRole === "owner";
  const isOwnerOrAdmin = isOwner || userRole === "admin";

  // Copy legacy members[] entries missing from the subcollection (owners and
  // admins only — nobody else can write member docs). Runs once per team.
  const migratedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!team || !isOwnerOrAdmin || subMembersLoading) return;
    if (migratedRef.current === team.id) return;
    const have = new Set((subMembers ?? []).map((m) => m.userId));
    if (!team.members?.some((m) => !have.has(m.userId))) return;
    migratedRef.current = team.id;
    useTeamStore
      .getState()
      .migrateMembers(team.id)
      .catch(() => {
        // Non-fatal: the legacy array keeps the member list complete.
      });
  }, [team, isOwnerOrAdmin, subMembersLoading, subMembers]);

  // Panel highlights use the same calculation as the Ranking tab.
  const highlights = useMemo(
    () =>
      computeRanking(
        allTeamTasks,
        members.map((m) => ({
          userId: m.id,
          name: m.name,
          photoURL: m.photoURL,
          role: m.role,
        })),
        "month",
      ).rows.filter((r) => r.completed > 0),
    [allTeamTasks, members],
  );

  const teamLists = useMemo(
    () =>
      lists
        .filter((l) => l.teamId === teamId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [lists, teamId],
  );

  const tasksByList = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    teamTasks.forEach((t: Task) => {
      const s = map.get(t.listId) ?? { total: 0, done: 0 };
      s.total++;
      if (t.status === "completed") s.done++;
      map.set(t.listId, s);
    });
    return map;
  }, [teamTasks]);

  const counts = useMemo(() => {
    const todayISO = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD local
    let completed = 0;
    let pending = 0;
    let overdue = 0;
    teamTasks.forEach((t) => {
      if (t.status === "completed") completed++;
      else {
        pending++;
        if (t.dueDate && t.dueDate.slice(0, 10) < todayISO) overdue++;
      }
    });
    return { completed, pending, overdue, total: teamTasks.length };
  }, [teamTasks]);

  if (!user) return null;
  if (!team && (leaving || !teamsReady)) return <PageSkeleton />;

  if (!team) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-[var(--bg-secondary)] flex items-center justify-center mx-auto mb-4">
            <Users size={24} className="text-[var(--text-tertiary)]" />
          </div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-1">
            Equipo no disponible
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mb-5">
            El equipo no existe, fue eliminado o ya no formas parte de él.
          </p>
          <Button variant="outline" onClick={() => router.push("/teams")}>
            <ArrowLeft size={16} className="mr-1.5" /> Volver a equipos
          </Button>
        </div>
      </div>
    );
  }

  const completionRate =
    counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0;
  const statsLoading = teamTasksLoading;

  // Admins manage technicians and viewers; only the owner manages admins.
  const canManageMember = (memberId: string, memberRole: TeamRole) => {
    if (memberId === user.id || memberId === team.owner) return false;
    if (isOwner) return true;
    return userRole === "admin" && (memberRole === "member" || memberRole === "viewer");
  };

  const errorMessage = (e: unknown, fallback: string) =>
    (e as { code?: string })?.code === "permission-denied"
      ? "No tienes permisos para realizar esta acción."
      : fallback;

  const handleRemoveMember = async (memberId: string, name: string) => {
    const target = members.find((m) => m.id === memberId);
    if (!target || !canManageMember(memberId, target.role)) return;
    setActionLoading(memberId);
    try {
      await useTeamStore.getState().removeTeamMember(teamId, memberId);
      showToast({ variant: "success", message: `${name} ya no forma parte del equipo` });
      void notifyUser({
        userId: memberId,
        type: "removed_from_team",
        title: `Ya no formas parte de ${team.name}`,
        body: `${user.name} te quitó del equipo`,
        data: { teamId },
      });
    } catch (e) {
      showToast({
        variant: "error",
        message: errorMessage(e, "No se pudo quitar al miembro."),
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleRoleChange = async (memberId: string, role: TeamRole) => {
    if (!isOwner || memberId === team.owner || role === "owner") return;
    const target = members.find((m) => m.id === memberId);
    if (!target || target.role === role) return;
    setActionLoading(memberId);
    try {
      await useTeamStore.getState().updateTeamMemberRole(teamId, memberId, role);
      showToast({
        variant: "success",
        message: `${target.name} ahora es ${TEAM_ROLE_LABEL[role]}`,
      });
    } catch (e) {
      showToast({
        variant: "error",
        message: errorMessage(e, "No se pudo cambiar el rol."),
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleTransfer = async () => {
    if (!isOwner || !transferTo) return;
    const target = members.find((m) => m.id === transferTo);
    if (!target) return;
    setTransferLoading(true);
    try {
      await useTeamStore.getState().transferOwnership(teamId, user.id, target.id);
      showToast({
        variant: "success",
        message: `${target.name} es ahora el propietario. Tú sigues como administrador.`,
      });
      setConfirmTransfer(false);
      setTransferTo("");
    } catch (e) {
      showToast({
        variant: "error",
        message: errorMessage(e, "No se pudo transferir el equipo."),
      });
    } finally {
      setTransferLoading(false);
    }
  };

  const handleToggleInvites = async () => {
    if (!isOwner || savingSetting) return;
    const next = !(team.settings?.allowInvites ?? true);
    setSavingSetting(true);
    try {
      await useTeamStore.getState().updateTeam(teamId, {
        settings: {
          allowInvites: next,
          allowMemberCreateLists: team.settings?.allowMemberCreateLists ?? true,
        },
      });
    } catch (e) {
      showToast({
        variant: "error",
        message: errorMessage(e, "No se pudo guardar la configuración."),
      });
    } finally {
      setSavingSetting(false);
    }
  };

  const handleDeleteTeam = async () => {
    if (!isOwner) return;
    const name = team.name;
    try {
      setLeaving(true);
      await useTeamStore.getState().deleteTeam(teamId);
    } catch {
      setLeaving(false);
      throw new Error(
        "No se pudo eliminar el equipo. Verifica tus permisos e inténtalo de nuevo.",
      );
    }
    showToast({ variant: "success", message: `Equipo “${name}” eliminado` });
    router.replace("/teams");
  };

  const handleLeaveTeam = async () => {
    if (isOwner) return;
    const name = team.name;
    const ownerId = team.owner;
    setLeaveLoading(true);
    setLeaving(true);
    try {
      await useTeamStore.getState().leaveTeam(teamId, user.id);
    } catch (e) {
      setLeaving(false);
      setLeaveLoading(false);
      showToast({
        variant: "error",
        message: errorMessage(e, "No se pudo salir del equipo. Inténtalo de nuevo."),
      });
      return;
    }
    void notifyUser({
      userId: ownerId,
      type: "removed_from_team",
      title: `${user.name} salió de ${name}`,
      body: "Dejó el equipo por decisión propia",
      data: { teamId },
    });
    showToast({ variant: "success", message: `Saliste del equipo “${name}”` });
    router.replace("/teams");
  };

  const renderListRow = (list: TaskList, index: number) => {
    const s = tasksByList.get(list.id) ?? { total: 0, done: 0 };
    const progress = s.total > 0 ? Math.round((s.done / s.total) * 100) : 0;
    return (
      <Link
        href={`/lists/${list.id}`}
        className="group flex items-center gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:border-blue-500/40 hover:shadow-sm transition-[border-color,box-shadow]"
        style={{ animationDelay: `${index * 30}ms` }}
      >
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 text-lg"
          style={{ backgroundColor: (list.color || "#6366f1") + "20" }}
        >
          {list.icon || "📋"}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm sm:text-base text-[var(--text-primary)] truncate">
            {list.name}
          </p>
          <div className="flex items-center gap-3 mt-1.5">
            <span className="text-xs text-[var(--text-tertiary)] whitespace-nowrap">
              {statsLoading ? "…" : `${s.done}/${s.total} completadas`}
            </span>
            <div className="flex-1 h-1 bg-[var(--bg-secondary)] rounded-full overflow-hidden max-w-[220px]">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${statsLoading ? 0 : progress}%`,
                  backgroundColor: list.color || "#3b82f6",
                }}
              />
            </div>
            <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)] w-9 text-right">
              {statsLoading ? "" : `${progress}%`}
            </span>
          </div>
        </div>
        <ChevronRight
          size={18}
          className="flex-shrink-0 text-[var(--text-tertiary)] transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    );
  };

  return (
    <>
      <Header
        title={
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="flex-shrink-0">
              <TeamImage
                teamId={team.id}
                name={team.name}
                photoURL={team.photoURL}
                size="md"
                color={team.color}
              />
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate" title={team.name}>
                {team.name}
              </span>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  onClick={() => setShowEditModal(true)}
                  className="tl-icon-btn tl-icon-btn-sm flex-shrink-0"
                  title="Editar equipo"
                  aria-label="Editar equipo"
                >
                  <Edit3 size={14} />
                </button>
              )}
            </div>
          </div>
        }
        description={`${members.length} miembro${members.length !== 1 ? "s" : ""} · ${TEAM_ROLE_LABEL[userRole]}`}
        showMenuButton={true}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push("/teams")}
              title="Volver a equipos"
              aria-label="Volver a equipos"
            >
              <ArrowLeft size={14} className="sm:mr-1" />
              <span className="hidden sm:inline">Equipos</span>
            </Button>
            {isOwnerOrAdmin && (
              <Button
                size="sm"
                onClick={() => setShowInviteModal(true)}
                icon={<Plus size={14} />}
              >
                Invitar
              </Button>
            )}
          </div>
        }
      />

      <div className="p-3 sm:p-4 md:p-8 max-w-[1200px] mx-auto pb-24 md:pb-8">
        {/* ── Tab bar ── */}
        <div
          role="tablist"
          aria-label="Secciones del equipo"
          className="flex items-center gap-0.5 p-1 bg-[var(--bg-secondary)] rounded-xl w-full overflow-x-auto mb-6 sm:mb-8 scrollbar-none"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors duration-150 flex-shrink-0",
                  active
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                )}
              >
                <tab.icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ══ TAB: PANEL ══════════════════════════════════════════════════════ */}
        {activeTab === "panel" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-5 sm:space-y-6"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {[
                {
                  label: "Tareas activas",
                  value: counts.total,
                  Icon: BarChart3,
                  tone: "bg-blue-500/10 text-blue-500",
                },
                {
                  label: "Completadas",
                  value: counts.completed,
                  Icon: CheckCircle2,
                  tone: "bg-emerald-500/10 text-emerald-500",
                },
                {
                  label: "Pendientes",
                  value: counts.pending,
                  Icon: Clock,
                  tone: "bg-amber-500/10 text-amber-500",
                },
                {
                  label: "Vencidas",
                  value: counts.overdue,
                  Icon: AlertTriangle,
                  tone: "bg-red-500/10 text-red-500",
                },
              ].map((s) => (
                <div key={s.label} className={cn(cardClass, "p-4")}>
                  <div
                    className={cn(
                      "w-9 h-9 rounded-xl flex items-center justify-center mb-3",
                      s.tone,
                    )}
                  >
                    <s.Icon size={17} />
                  </div>
                  {statsLoading ? (
                    <div className="h-8 w-12 rounded-md animate-pulse bg-[var(--bg-secondary)]" />
                  ) : (
                    <p className="text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                      {s.value}
                    </p>
                  )}
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {s.label}
                  </p>
                </div>
              ))}
            </div>

            {/* Progress */}
            <div className={cn(cardClass, "p-5")}>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp size={16} className="text-blue-500" />
                  <span className="font-semibold text-[var(--text-primary)]">
                    Progreso del equipo
                  </span>
                </div>
                <span className="text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                  {statsLoading ? "—" : `${completionRate}%`}
                </span>
              </div>
              <div className="h-2.5 w-full bg-[var(--bg-secondary)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-[width] duration-700 ease-out"
                  style={{ width: `${statsLoading ? 0 : completionRate}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-3 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {counts.completed} completadas
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  {counts.pending} pendientes
                </span>
                {counts.overdue > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500" />
                    {counts.overdue} vencidas
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <FolderOpen size={12} />
                  {teamLists.length} lista{teamLists.length !== 1 ? "s" : ""}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
              {/* Highlights */}
              <div className={cn(cardClass, "p-5")}>
                <div className="flex items-center justify-between mb-4 gap-2">
                  <div className="flex items-center gap-2">
                    <Star size={16} className="text-amber-500" />
                    <h3 className="font-semibold text-[var(--text-primary)]">
                      Destacados del mes
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("ranking")}
                    className="text-xs font-medium hover:underline whitespace-nowrap"
                    style={{ color: "var(--text-link)" }}
                  >
                    Ver ranking →
                  </button>
                </div>
                {statsLoading ? (
                  <div className="space-y-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-10 bg-[var(--bg-secondary)] rounded-lg animate-pulse"
                      />
                    ))}
                  </div>
                ) : highlights.length === 0 ? (
                  <p className="text-sm text-[var(--text-tertiary)] text-center py-6">
                    Sin tareas completadas en los últimos 30 días.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border-color)]">
                    {highlights.slice(0, 3).map((m, idx) => (
                      <li key={m.userId} className="flex items-center gap-3 py-2.5">
                        <span className="text-base w-6 text-center" aria-hidden>
                          {["🥇", "🥈", "🥉"][idx]}
                        </span>
                        <Avatar name={m.name} photoURL={m.photoURL} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {m.name}
                            {m.userId === user.id && (
                              <span className="ml-1 text-[11px] text-blue-500">
                                (Tú)
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[var(--text-tertiary)]">
                            {m.completed}{" "}
                            {m.completed === 1 ? "tarea completada" : "tareas completadas"}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                          {m.completionRate}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Recent activity */}
              <div className={cn(cardClass, "p-5")}>
                <div className="flex items-center justify-between mb-4 gap-2">
                  <div className="flex items-center gap-2">
                    <History size={16} className="text-indigo-500" />
                    <h3 className="font-semibold text-[var(--text-primary)]">
                      Actividad reciente
                    </h3>
                  </div>
                  <Link
                    href={`/history?team=${teamId}`}
                    className="text-xs font-medium hover:underline whitespace-nowrap"
                    style={{ color: "var(--text-link)" }}
                  >
                    Ver historial →
                  </Link>
                </div>
                {activityLog === null ? (
                  <div className="space-y-3">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-10 bg-[var(--bg-secondary)] rounded-lg animate-pulse"
                      />
                    ))}
                  </div>
                ) : activityLog.length === 0 ? (
                  <p className="text-sm text-[var(--text-tertiary)] text-center py-6">
                    Sin movimientos registrados.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {activityLog.map((entry) => {
                      const when = new Date(entry.timestamp);
                      const who = entry.userName || "Usuario";
                      // Some entries already start with the person's name.
                      const detail = (entry.detail || "").startsWith(who)
                        ? entry.detail.slice(who.length).trimStart()
                        : entry.detail;
                      return (
                        <li key={entry.id} className="flex items-start gap-3">
                          <Avatar
                            name={who}
                            photoURL={entry.userPhotoURL}
                            size="sm"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-[var(--text-secondary)] break-words">
                              <span className="font-medium text-[var(--text-primary)]">
                                {who}
                              </span>{" "}
                              {detail}
                            </p>
                            {!Number.isNaN(when.getTime()) && (
                              <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
                                {when.toLocaleString("es-ES", {
                                  day: "numeric",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* ══ TAB: LISTAS ═════════════════════════════════════════════════════ */}
        {activeTab === "lists" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[var(--text-secondary)]">
                {teamLists.length} lista{teamLists.length !== 1 ? "s" : ""}
                {isOwnerOrAdmin && teamLists.length > 1 && (
                  <span className="hidden sm:inline font-normal text-[var(--text-tertiary)]">
                    {" "}
                    · arrastra para reordenar
                  </span>
                )}
              </p>
              {isOwnerOrAdmin && (
                <Button
                  size="sm"
                  icon={<Plus size={14} />}
                  onClick={() => setShowCreateListModal(true)}
                >
                  Nueva lista
                </Button>
              )}
            </div>

            {teamLists.length === 0 ? (
              <div className="text-center py-16 px-4 border-2 border-dashed border-[var(--border-color)] rounded-2xl">
                <FolderOpen
                  size={32}
                  className="text-[var(--text-tertiary)] mx-auto mb-3"
                />
                <p className="font-medium text-[var(--text-secondary)]">
                  Este equipo aún no tiene listas
                </p>
                <p className="text-sm text-[var(--text-tertiary)] mt-1 mb-4">
                  {isOwnerOrAdmin
                    ? "Crea la primera lista para empezar a asignar tareas."
                    : "Cuando un administrador cree listas aparecerán aquí."}
                </p>
                {isOwnerOrAdmin && (
                  <Button
                    size="sm"
                    icon={<Plus size={14} />}
                    onClick={() => setShowCreateListModal(true)}
                  >
                    Crear primera lista
                  </Button>
                )}
              </div>
            ) : isOwnerOrAdmin ? (
              <SortableListContainer
                lists={teamLists}
                onReorder={(newOrder) => reorderLists(newOrder.map((l) => l.id))}
              >
                {(list, index, total, moveUp, moveDown) => (
                  <SortableListItem
                    key={list.id}
                    list={list}
                    index={index}
                    total={total}
                    onMoveUp={moveUp}
                    onMoveDown={moveDown}
                    showMoveButtons
                  >
                    {renderListRow(list, index)}
                  </SortableListItem>
                )}
              </SortableListContainer>
            ) : (
              <div className="space-y-2">
                {teamLists.map((list, index) => (
                  <div key={list.id}>{renderListRow(list, index)}</div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* ══ TAB: MIEMBROS ════════════════════════════════════════════════════ */}
        {activeTab === "members" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-3"
          >
            <ul className={cn(cardClass, "divide-y divide-[var(--border-color)] overflow-hidden")}>
              {members.map((member) => {
                const manageable = canManageMember(member.id, member.role);
                const busy = actionLoading === member.id;
                const joined = formatShortDate(member.joinedAt);
                return (
                  <li
                    key={member.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3 p-4"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <Avatar name={member.name} photoURL={member.photoURL} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="font-semibold text-sm text-[var(--text-primary)] truncate">
                            {member.name}
                            {member.id === user.id && (
                              <span className="ml-1 text-[11px] font-medium text-blue-500">
                                (Tú)
                              </span>
                            )}
                          </p>
                          {!(isOwner && member.id !== team.owner) && (
                            <RoleBadge role={member.role} />
                          )}
                        </div>
                        {member.email && (
                          <p className="text-xs text-[var(--text-secondary)] truncate">
                            {member.email}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-[var(--text-tertiary)]">
                          <span className="flex items-center gap-1">
                            <CheckCircle2 size={11} />
                            {statsLoading ? "…" : member.completedTasks} completadas
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock size={11} />
                            {statsLoading ? "…" : member.openTasks} pendientes
                          </span>
                          {joined && (
                            <span className="flex items-center gap-1">
                              <Calendar size={11} />
                              Desde {joined}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isOwner && member.id !== team.owner ? (
                      <div className="flex items-center gap-2 sm:flex-shrink-0 pl-[52px] sm:pl-0">
                        <Dropdown<TeamRole>
                          size="sm"
                          ariaLabel={`Rol de ${member.name}`}
                          value={member.role}
                          onChange={(role) => handleRoleChange(member.id, role)}
                          disabled={busy}
                          menuMinWidth={260}
                          options={(["admin", "member", "viewer"] as TeamRole[]).map(
                            (role) => ({
                              value: role,
                              label: TEAM_ROLE_LABEL[role],
                              description: TEAM_ROLE_DESCRIPTION[role],
                            }),
                          )}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPendingRemoval({ id: member.id, name: member.name })
                          }
                          disabled={busy}
                          title="Quitar del equipo"
                          aria-label={`Quitar a ${member.name} del equipo`}
                          className="tl-icon-btn tl-icon-btn-danger disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                        </button>
                      </div>
                    ) : manageable ? (
                      <div className="flex items-center gap-2 sm:flex-shrink-0 pl-[52px] sm:pl-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingRemoval({ id: member.id, name: member.name })
                          }
                          disabled={busy}
                          title="Quitar del equipo"
                          aria-label={`Quitar a ${member.name} del equipo`}
                          className="tl-icon-btn tl-icon-btn-danger disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : (
                            <Trash2 size={15} />
                          )}
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-[var(--border-color)] text-[var(--text-secondary)] hover:border-blue-500 hover:text-blue-600 transition-colors"
              >
                <Plus size={16} />
                <span className="text-sm font-medium">Invitar miembro al equipo</span>
              </button>
            )}
          </motion.div>
        )}

        {/* ══ TAB: RANKING ═════════════════════════════════════════════════════ */}
        {activeTab === "ranking" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <TeamRanking teams={[team]} fixedTeamId={teamId} currentUserId={user.id} />
          </motion.div>
        )}

        {/* ══ TAB: REPORTES ════════════════════════════════════════════════════ */}
        {activeTab === "reports" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            {reportDetailId ? (
              <ReportDetail
                reportId={reportDetailId}
                onBack={() => setReportDetailId(null)}
                onNavigateToTask={(report) => void openLinkedReportTask(report, router)}
                onDeleted={() => setReportDetailId(null)}
              />
            ) : (
              <ReportsList
                fixedTeamId={teamId}
                onReportClick={(report) => setReportDetailId(report.id)}
              />
            )}
          </motion.div>
        )}

        {/* ══ TAB: CONFIGURACIÓN ═══════════════════════════════════════════════ */}
        {activeTab === "config" && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="max-w-2xl space-y-5"
          >
            {/* Team info */}
            <section className={cn(cardClass, "p-5")}>
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Información del equipo
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Nombre, descripción, color y foto.
                  </p>
                </div>
                {isOwnerOrAdmin && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Edit3 size={14} />}
                    onClick={() => setShowEditModal(true)}
                  >
                    Editar
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <TeamImage
                  teamId={team.id}
                  name={team.name}
                  photoURL={team.photoURL}
                  size="lg"
                  color={team.color}
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--text-primary)] truncate">
                    {team.name}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] line-clamp-2">
                    {team.description || "Sin descripción"}
                  </p>
                  {formatShortDate(team.createdAt) && (
                    <p className="text-[11px] text-[var(--text-tertiary)] mt-1">
                      Creado el {formatShortDate(team.createdAt)}
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Invitations */}
            {isOwnerOrAdmin && (
              <section className={cn(cardClass, "p-5 space-y-4")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <Link2 size={15} className="text-[var(--text-secondary)]" />
                      Invitaciones por enlace
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Genera enlaces de un solo uso, compártelos y revoca los que
                      ya no necesites.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowInviteModal(true)}
                  >
                    Gestionar
                  </Button>
                </div>

                <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border-color)]">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Los administradores pueden invitar
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {isOwner
                        ? "Si lo desactivas, solo tú podrás generar enlaces."
                        : "Solo el propietario puede cambiar esta opción."}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={team.settings?.allowInvites !== false}
                    aria-label="Los administradores pueden invitar"
                    disabled={!isOwner || savingSetting}
                    onClick={handleToggleInvites}
                    className={cn(
                      "relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed",
                      team.settings?.allowInvites !== false
                        ? "bg-blue-600"
                        : "bg-[var(--bg-tertiary)]",
                      (!isOwner || savingSetting) && "opacity-60",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-5 w-5 rounded-full bg-white shadow transition-transform",
                        team.settings?.allowInvites !== false
                          ? "translate-x-[22px]"
                          : "translate-x-0.5",
                      )}
                    />
                  </button>
                </div>
              </section>
            )}

            {/* Your role */}
            <section className={cn(cardClass, "p-5")}>
              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
                Tu rol en el equipo
              </h3>
              <div className="flex items-center gap-3">
                <RoleBadge role={userRole} />
                <p className="text-xs text-[var(--text-secondary)]">
                  {TEAM_ROLE_DESCRIPTION[userRole]}
                </p>
              </div>
            </section>

            {/* Leave team (everyone but the owner) */}
            {!isOwner && (
              <section className="p-5 rounded-2xl border border-red-500/30 bg-red-500/[0.04]">
                <h3 className="text-sm font-semibold mb-1.5 flex items-center gap-2 text-red-500">
                  <LogOut size={15} /> Salir del equipo
                </h3>
                <p className="text-xs mb-4 text-[var(--text-secondary)]">
                  Dejarás de ver las listas, tareas y reportes de este equipo.
                  Para volver necesitarás una nueva invitación.
                </p>
                <Button
                  variant="danger"
                  size="sm"
                  icon={<LogOut size={14} />}
                  onClick={() => setConfirmLeave(true)}
                >
                  Salir del equipo
                </Button>
              </section>
            )}

            {/* Ownership transfer (owner only) */}
            {isOwner && members.some((m) => m.id !== team.owner) && (
              <section className="p-5 rounded-2xl border border-[var(--border-color)]">
                <h3 className="text-sm font-semibold mb-1.5 flex items-center gap-2 text-[var(--text-primary)]">
                  <Crown size={15} /> Transferir propiedad
                </h3>
                <p className="text-xs mb-4 text-[var(--text-secondary)]">
                  La nueva persona propietaria administrará el equipo y su
                  suscripción. Tú pasarás a ser administrador. No se pierde
                  ninguna lista, tarea ni reporte.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="sm:w-72">
                    <Dropdown<string>
                      size="sm"
                      ariaLabel="Nuevo propietario"
                      value={transferTo}
                      fullWidth
                      onChange={(id) => setTransferTo(id)}
                      options={[
                        { value: "", label: "Elige un miembro" },
                        ...members
                          .filter((m) => m.id !== team.owner)
                          .map((m) => ({ value: m.id, label: m.name })),
                      ]}
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!transferTo}
                    onClick={() => setConfirmTransfer(true)}
                  >
                    Transferir
                  </Button>
                </div>
              </section>
            )}

            {/* Danger zone */}
            {isOwner && (
              <section className="p-5 rounded-2xl border border-red-500/30 bg-red-500/[0.04]">
                <h3 className="text-sm font-semibold mb-1.5 flex items-center gap-2 text-red-500">
                  <AlertTriangle size={15} /> Zona peligrosa
                </h3>
                <p className="text-xs mb-4 text-[var(--text-secondary)]">
                  Eliminar el equipo borra sus listas, tareas, miembros e
                  historial de forma permanente. Esta acción no se puede deshacer.
                </p>
                <Button
                  variant="danger"
                  size="sm"
                  icon={<Trash2 size={14} />}
                  onClick={() => setShowDeleteModal(true)}
                >
                  Eliminar equipo
                </Button>
              </section>
            )}
          </motion.div>
        )}
      </div>

      <TeamInviteModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        team={team}
        currentUser={{ id: user.id, name: user.name, plan: user.plan }}
        userRole={userRole}
        memberCount={members.length}
      />

      <CreateListModal
        isOpen={showCreateListModal}
        onClose={() => setShowCreateListModal(false)}
        defaultTeamId={teamId}
      />

      <ConfirmDeleteDialog
        isOpen={!!pendingRemoval}
        onClose={() => setPendingRemoval(null)}
        onConfirm={async () => {
          if (!pendingRemoval) return;
          await handleRemoveMember(pendingRemoval.id, pendingRemoval.name);
          setPendingRemoval(null);
        }}
        loading={!!pendingRemoval && actionLoading === pendingRemoval.id}
        title="Quitar del equipo"
        confirmLabel="Quitar"
        message={
          <>
            ¿Quitar a <strong>{pendingRemoval?.name}</strong> del equipo? Perderá
            el acceso a las listas del equipo.
          </>
        }
      />

      <ConfirmDeleteDialog
        isOpen={confirmTransfer}
        onClose={() => !transferLoading && setConfirmTransfer(false)}
        onConfirm={handleTransfer}
        loading={transferLoading}
        title="Transferir propiedad"
        confirmLabel="Transferir"
        message={
          <>
            <strong>{members.find((m) => m.id === transferTo)?.name}</strong>{" "}
            será el nuevo propietario de “{team.name}”. Tú quedarás como
            administrador y no podrás deshacerlo sin que esa persona te lo
            devuelva.
          </>
        }
      />

      <ConfirmDeleteDialog
        isOpen={confirmLeave}
        onClose={() => !leaveLoading && setConfirmLeave(false)}
        onConfirm={handleLeaveTeam}
        loading={leaveLoading}
        title="Salir del equipo"
        confirmLabel="Salir"
        message={
          <>
            ¿Seguro que quieres salir de <strong>{team.name}</strong>? Perderás el
            acceso a sus listas y tareas.
          </>
        }
      />

      <DeleteTeamModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteTeam}
        team={team}
        listCount={teamLists.length}
        memberCount={members.length}
      />

      <EditTeamModal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        team={team}
        onSave={async (updates) => {
          await useTeamStore.getState().updateTeam(teamId, updates);
          showToast({ variant: "success", message: "Equipo actualizado" });
        }}
      />
    </>
  );
}
