"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import { useTaskStore } from "@/stores/taskStore";
import { useListStore } from "@/stores/listStore";
import Header from "@/components/layout/Header";
import ConfirmDeleteDialog from "@/components/ui/ConfirmDeleteDialog";
import Button from "@/components/ui/Button";
import Avatar from "@/components/ui/Avatar";
import TeamImage from "@/components/ui/TeamImage";
import CreateListModal from "@/components/lists/CreateListModal";
import DeleteTeamModal from "@/components/teams/DeleteTeamModal";
import EditTeamModal from "@/components/teams/EditTeamModal";
import TeamInviteModal from "@/components/teams/TeamInviteModal";
import TeamRanking from "@/components/teams/TeamRanking";
import Dropdown from "@/components/ui/Dropdown";
import { useTeamTasks } from "@/hooks/useTeamTasks";
import { computeRanking } from "@/lib/ranking";
import {
  SortableListContainer,
  SortableListItem,
} from "@/components/lists/SortableListContainer";
import {
  Users,
  Crown,
  Shield,
  User,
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
  X,
  Check,
  History,
  Trophy,
  Link2,
  Calendar,
  AlertCircle,
  ClipboardList,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getUser,
  subscribeToTeamActivity,
  type TeamActivityEntry,
} from "@/lib/firestore";
import type { User as UserType } from "@/types";
import type { SubcollectionTeamMember } from "@/lib/firestore";
import ReportsList from "@/components/reports/ReportsList";
import ReportDetail from "@/components/reports/ReportDetail";
import { openLinkedReportTask } from "@/lib/reportNavigation";

interface MemberProfile extends UserType {
  role: "owner" | "admin" | "member" | "viewer";
  joinedAt: string;
  completedTasks: number;
  totalTasks: number;
}

type TabId =
  | "panel"
  | "lists"
  | "members"
  | "ranking"
  | "reports"
  | "config";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "panel", label: "Panel", icon: BarChart3 },
  { id: "lists", label: "Listas", icon: FolderOpen },
  { id: "members", label: "Miembros", icon: Users },
  { id: "ranking", label: "Ranking", icon: Trophy },
  { id: "reports", label: "Reportes", icon: ClipboardList },
  { id: "config", label: "Config.", icon: Settings },
];

const isTabId = (v: string | null): v is TabId =>
  !!v && TABS.some((t) => t.id === v);

function getRoleIcon(role: string) {
  if (role === "owner") return <Crown size={12} className="text-yellow-500" />;
  if (role === "admin")
    return <Shield size={12} style={{ color: "var(--text-tertiary)" }} />;
  return <User size={12} className="text-[var(--text-tertiary)]" />;
}
function getRoleLabel(role: string) {
  if (role === "owner") return "Propietario";
  if (role === "admin") return "Administrador";
  if (role === "viewer") return "Solo lectura";
  return "Técnico";
}
function getRoleBadge(role: string) {
  if (role === "owner") return "bg-yellow-50 text-yellow-700 border-yellow-200";
  if (role === "admin") return "border";
  return "border";
}

export default function TeamDetailPage() {
  const params = useParams();
  const router = useRouter();
  const teamId = params.id as string;
  const { user } = useAuthStore();
  const {
    getTeamById,
    getTeamMembers,
    subscribeToMembersForTeam,
    unsubscribeFromMembersForTeam,
    migrateMembers,
    removeTeamMember,
    updateTeamMemberRole,
    updateTeam,
  } = useTeamStore();
  const tasks = useTaskStore((s) => s.tasks);
  const { lists, reorderLists } = useListStore();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  const [activeTab, setActiveTab] = useState<TabId>(
    isTabId(tabParam) ? tabParam : "panel",
  );
  // Every list of the team (not only those shared with the viewer).
  const { tasks: allTeamTasks, loading: teamTasksLoading } = useTeamTasks(
    teamId ? [teamId] : [],
  );
  const [reportDetailId, setReportDetailId] = useState<string | null>(null);
  const [memberProfiles, setMemberProfiles] = useState<MemberProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [activityLog, setActivityLog] = useState<TeamActivityEntry[]>([]);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{ id: string; name: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [showCreateListModal, setShowCreateListModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);

  const team = getTeamById(teamId);
  const subcollectionMembers = getTeamMembers(teamId);

  // Subscribe to subcollection members + trigger migration for existing teams
  useEffect(() => {
    if (!teamId) return;
    subscribeToMembersForTeam(teamId);
    // Migrate legacy members[] to subcollection (idempotent, safe)
    migrateMembers(teamId).catch(() => {
      // Migration failure is non-fatal — legacy fallback still works
    });
    return () => unsubscribeFromMembersForTeam(teamId);
  }, [teamId]);

  // Derive member list: prefer subcollection, fall back to legacy array
  const activeMembers: Array<{
    userId: string;
    role: "owner" | "admin" | "member" | "viewer";
    joinedAt: string;
    name?: string;
    photoURL?: string;
  }> = Array.from(
    new Map(
      [
        ...(subcollectionMembers.length > 0
          ? subcollectionMembers
          : team?.members || []),
        ...(team &&
        !(
          subcollectionMembers.length > 0 ? subcollectionMembers : team.members
        ).some((member) => member.userId === team.owner)
          ? [
              {
                userId: team.owner,
                role: "owner" as const,
                joinedAt: team.createdAt,
              },
            ]
          : []),
        ...(user &&
        !(
          subcollectionMembers.length > 0
            ? subcollectionMembers
            : team?.members || []
        ).some((member) => member.userId === user.id)
          ? [
              {
                userId: user.id,
                role:
                  team?.owner === user.id
                    ? ("owner" as const)
                    : ("member" as const),
                joinedAt: team?.createdAt ?? user.createdAt,
                name: user.name,
                photoURL: user.photoURL,
              },
            ]
          : []),
      ].map((member) => [member.userId, member]),
    ).values(),
  );
  const activeMemberKey = activeMembers
    .map(
      (member) =>
        `${member.userId}:${member.role}:${member.name ?? ""}:${member.photoURL ?? ""}`,
    )
    .sort()
    .join("|");

  // Load member profiles (enriched from user docs + task stats)
  useEffect(() => {
    if (!team) return;
    setNewTeamName(team.name);
    setLoadingProfiles(true);
    Promise.all(
      activeMembers.map(async (member) => {
        // One unreadable profile must not block the whole member list.
        const profile = await getUser(member.userId).catch(() => null);
        const memberTasks = allTeamTasks.filter(
          (t) =>
            t.status !== "archived" &&
            (t.assignedTo === member.userId || t.completedBy === member.userId),
        );
        return {
          id: member.userId,
          name:
            (member as SubcollectionTeamMember).name ||
            profile?.name ||
            "Usuario",
          email:
            (member as SubcollectionTeamMember).email || profile?.email || "",
          photoURL:
            (member as SubcollectionTeamMember).photoURL ||
            profile?.photoURL ||
            "",
          plan: profile?.plan || "free",
          createdAt: profile?.createdAt || "",
          role: member.role,
          joinedAt: member.joinedAt,
          completedTasks: memberTasks.filter(
            (t) => t.status === "completed" && t.completedBy === member.userId,
          ).length,
          totalTasks: memberTasks.length,
        } as MemberProfile;
      }),
    )
      .then((profiles) => setMemberProfiles(profiles))
      .finally(() => setLoadingProfiles(false));
  }, [team?.id, team?.name, activeMemberKey, allTeamTasks, teamId]);

  // Latest team movements for the panel preview (full log: Historial).
  useEffect(() => {
    if (!teamId) return;
    const unsub = subscribeToTeamActivity(teamId, setActivityLog, 5);
    return () => unsub();
  }, [teamId]);

  // Panel highlights use the same calculation as the Ranking tab.
  const highlights = useMemo(
    () =>
      computeRanking(
        allTeamTasks,
        memberProfiles.map((m) => ({
          userId: m.id,
          name: m.name,
          photoURL: m.photoURL,
          role: m.role,
        })),
        "month",
      ).rows.filter((r) => r.completed > 0),
    [allTeamTasks, memberProfiles],
  );

  if (!user || !team) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-[var(--bg-secondary)] flex items-center justify-center mx-auto mb-4">
            <Users size={24} className="text-[var(--text-tertiary)]" />
          </div>
          <p className="text-[var(--text-secondary)] mb-4">
            Equipo no encontrado
          </p>
          <Button variant="ghost" onClick={() => router.push("/teams")}>
            <ArrowLeft size={16} className="mr-2" /> Volver
          </Button>
        </div>
      </div>
    );
  }

  const userRole = (activeMembers.find((m) => m.userId === user.id)?.role ||
    (team.owner === user.id ? "owner" : "member")) as
    | "owner"
    | "admin"
    | "member"
    | "viewer";
  const isOwnerOrAdmin = userRole === "owner" || userRole === "admin";
  const teamLists = [...lists.filter((l) => l.teamId === teamId)].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  );
  const teamTasks = allTeamTasks.filter((t) => t.status !== "archived");
  const todayISO = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
  const completedCount = teamTasks.filter(
    (t) => t.status === "completed",
  ).length;
  const pendingCount = teamTasks.filter((t) => t.status === "pending").length;
  const overdueCount = teamTasks.filter(
    (t) =>
      !!t.dueDate && t.dueDate.slice(0, 10) < todayISO && t.status !== "completed",
  ).length;
  const completionRate =
    teamTasks.length > 0
      ? Math.round((completedCount / teamTasks.length) * 100)
      : 0;

  const showActionError = (message: string) => {
    setActionError(message);
    window.setTimeout(() => setActionError(null), 4000);
  };

  const describeError = (e: unknown, fallback: string) => {
    const err = e as { code?: string; message?: string };
    if (err?.code === "permission-denied")
      return "No tienes permisos para realizar esta acción.";
    return fallback;
  };

  // Admins can only manage plain members; only the owner manages admins.
  // The owner can never be removed from their own team.
  const canManageMember = (memberId: string, memberRole: string) => {
    if (memberId === user.id || memberId === team.owner) return false;
    if (userRole === "owner") return true;
    return (
      userRole === "admin" && (memberRole === "member" || memberRole === "viewer")
    );
  };

  const handleRemoveMember = async (memberId: string) => {
    const target = activeMembers.find((m) => m.userId === memberId);
    if (!target || !canManageMember(memberId, target.role)) {
      showActionError("No puedes eliminar a este miembro.");
      return;
    }
    setActionLoading(memberId);
    try {
      await removeTeamMember(teamId, memberId);
    } catch (e) {
      showActionError(describeError(e, "No se pudo eliminar al miembro."));
    } finally {
      setActionLoading(null);
    }
  };

  const handleRoleChange = async (
    memberId: string,
    role: "owner" | "admin" | "member" | "viewer",
  ) => {
    if (userRole !== "owner" || memberId === team.owner || role === "owner") {
      showActionError("Solo el propietario puede cambiar roles.");
      return;
    }
    setActionLoading(memberId);
    try {
      await updateTeamMemberRole(teamId, memberId, role);
    } catch (e) {
      showActionError(describeError(e, "No se pudo cambiar el rol."));
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveTeamName = async () => {
    const name = newTeamName.trim();
    if (!name || name === team.name) {
      setEditingName(false);
      return;
    }
    if (name.length < 2) {
      showActionError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    try {
      await updateTeam(teamId, { name });
      setEditingName(false);
    } catch (e) {
      showActionError(describeError(e, "No se pudo guardar el nombre."));
    }
  };

  const handleDeleteTeam = async () => {
    if (!team || userRole !== "owner") return;
    setDeleteLoading(true);
    try {
      await useTeamStore.getState().deleteTeam(teamId);
      router.push("/teams");
    } catch (error) {
      console.error("Failed to delete team:", error);
      const message =
        "No se pudo eliminar el equipo. Verifica tus permisos e inténtalo nuevamente.";
      setDeleteLoading(false);
      throw new Error(message);
    }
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
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="truncate" title={team.name}>
                  {team.name}
                </span>
                {userRole === "owner" && (
                  <button
                    onClick={() => setShowEditModal(true)}
                    className="p-1 rounded-md transition-colors flex-shrink-0"
                    style={{ color: "var(--text-tertiary)" }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor =
                        "var(--bg-secondary)";
                      e.currentTarget.style.color = "var(--text-primary)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent";
                      e.currentTarget.style.color = "var(--text-tertiary)";
                    }}
                    title="Editar equipo"
                    aria-label="Editar equipo"
                  >
                    <Edit3 size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        }
        description={`${activeMembers.length} miembro${activeMembers.length !== 1 ? "s" : ""} · ${completionRate}% completado`}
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
              <ArrowLeft size={14} className="sm:mr-1.5" />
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
        <div className="flex items-center gap-0.5 p-1 bg-[var(--bg-secondary)]/80 rounded-xl w-full overflow-x-auto mb-8 scrollbar-none">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-200 flex-shrink-0"
              style={{
                backgroundColor:
                  activeTab === tab.id ? "var(--bg-card)" : "transparent",
                color:
                  activeTab === tab.id
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                boxShadow:
                  activeTab === tab.id ? "0 1px 3px 0 rgba(0,0,0,0.1)" : "none",
              }}
            >
              <tab.icon size={14} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* ══ TAB: PANEL ══════════════════════════════════════════════════════ */}
        {activeTab === "panel" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            {/* Stats grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                {
                  label: "Total tareas",
                  value: teamTasks.length,
                  Icon: BarChart3,
                  color: "text-blue-600",
                  bg: "bg-blue-50",
                },
                {
                  label: "Completadas",
                  value: completedCount,
                  Icon: CheckCircle2,
                  color: "text-emerald-600",
                  bg: "bg-emerald-50",
                },
                {
                  label: "Pendientes",
                  value: pendingCount,
                  Icon: Clock,
                  color: "text-amber-600",
                  bg: "bg-amber-50",
                },
                {
                  label: "Vencidas",
                  value: overdueCount,
                  Icon: AlertTriangle,
                  color: "text-red-600",
                  bg: "bg-red-50",
                },
              ].map((s, i) => (
                <motion.div
                  key={s.label}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="p-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]"
                >
                  <div
                    className={cn(
                      "w-9 h-9 rounded-xl flex items-center justify-center mb-3",
                      s.bg,
                    )}
                  >
                    <s.Icon size={17} className={s.color} />
                  </div>
                  <p className="text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                    {s.value}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {s.label}
                  </p>
                </motion.div>
              ))}
            </div>

            {/* Progress bar */}
            <div className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp size={16} className="text-blue-600" />
                  <span className="font-semibold text-[var(--text-primary)]">
                    Productividad del equipo
                  </span>
                </div>
                <span className="text-2xl font-bold text-blue-600 tabular-nums">
                  {completionRate}%
                </span>
              </div>
              <div className="h-2.5 w-full bg-[var(--bg-secondary)] rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${completionRate}%` }}
                  transition={{ duration: 1, ease: "easeOut", delay: 0.2 }}
                  className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full"
                />
              </div>
              <div className="flex items-center gap-5 mt-3 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {completedCount} completadas
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  {pendingCount} pendientes
                </span>
                {overdueCount > 0 && (
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500" />
                    {overdueCount} vencidas
                  </span>
                )}
              </div>
            </div>

            {/* Top 3 + recent activity side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top performers preview */}
              <div className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Star size={16} className="text-yellow-500" />
                    <h3 className="font-semibold text-[var(--text-primary)]">
                      Destacados
                    </h3>
                  </div>
                  <button
                    onClick={() => setActiveTab("ranking")}
                    className="text-xs hover:underline"
                    style={{ color: "var(--text-link)" }}
                  >
                    Ver ranking →
                  </button>
                </div>
                {loadingProfiles || teamTasksLoading ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-10 bg-[var(--bg-secondary)] rounded-lg animate-pulse"
                      />
                    ))}
                  </div>
                ) : (
                  highlights.slice(0, 3).map((m, idx) => (
                    <div key={m.userId} className="flex items-center gap-3 py-2">
                      <span className="text-base w-6 text-center">
                        {["🥇", "🥈", "🥉"][idx]}
                      </span>
                      <Avatar name={m.name} photoURL={m.photoURL} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {m.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-tertiary)]">
                          {m.completed} {m.completed === 1 ? "tarea completada" : "tareas completadas"}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                        {m.completionRate}%
                      </span>
                    </div>
                  ))
                )}
                {!loadingProfiles && !teamTasksLoading && highlights.length === 0 && (
                  <p className="text-sm text-[var(--text-tertiary)] text-center py-4">
                    Sin tareas completadas en los últimos 30 días
                  </p>
                )}
              </div>

              {/* Recent activity preview */}
              <div className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <History size={16} className="text-indigo-500" />
                    <h3 className="font-semibold text-[var(--text-primary)]">
                      Historial reciente
                    </h3>
                  </div>
                  <Link
                    href={`/history?team=${teamId}`}
                    className="text-xs hover:underline"
                    style={{ color: "var(--text-link)" }}
                  >
                    Ver historial empresarial →
                  </Link>
                </div>
                {activityLog.length === 0 ? (
                  <p className="text-sm text-[var(--text-tertiary)] text-center py-4">
                    Sin movimientos registrados
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activityLog.slice(0, 5).map((entry) => (
                      <div key={entry.id} className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center flex-shrink-0 mt-0.5">
                          {entry.userPhotoURL ? (
                            <img
                              src={entry.userPhotoURL}
                              alt={entry.userName}
                              className="w-7 h-7 rounded-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-bold text-[var(--text-secondary)]">
                              {entry.userName.charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-[var(--text-secondary)]">
                            <span className="font-medium text-[var(--text-primary)]">
                              {entry.userName}
                            </span>{" "}
                            {entry.detail}
                          </p>
                          <p className="text-[11px] text-[var(--text-tertiary)] mt-0.5">
                            {new Date(entry.timestamp).toLocaleString("es-ES", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* ══ TAB: LISTAS ═════════════════════════════════════════════════════ */}
        {activeTab === "lists" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            {/* Lists header */}
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[var(--text-secondary)]">
                {teamLists.length} lista{teamLists.length !== 1 ? "s" : ""}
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
              <div
                className="text-center py-16 border-2 border-dashed rounded-2xl"
                style={{ borderColor: "var(--border-color)" }}
              >
                <FolderOpen
                  size={32}
                  className="text-[var(--text-tertiary)] mx-auto mb-3"
                />
                <p className="font-medium text-[var(--text-secondary)]">
                  Sin listas en este equipo
                </p>
                <p className="text-sm text-[var(--text-tertiary)] mt-1 mb-4">
                  Crea una lista y asígnala a este equipo.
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
            ) : (
              <SortableListContainer
                lists={teamLists}
                onReorder={(newOrder) =>
                  reorderLists(newOrder.map((l) => l.id))
                }
              >
                {(list, index, total, moveUp, moveDown) => {
                  const listTasks = tasks.filter((t) => t.listId === list.id);
                  const done = listTasks.filter(
                    (t) => t.status === "completed",
                  ).length;
                  const progress =
                    listTasks.length > 0
                      ? Math.round((done / listTasks.length) * 100)
                      : 0;
                  return (
                    <SortableListItem
                      key={list.id}
                      list={list}
                      index={index}
                      total={total}
                      onMoveUp={moveUp}
                      onMoveDown={moveDown}
                      showMoveButtons
                    >
                      <motion.div
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.04 }}
                        role="link"
                        tabIndex={0}
                        onClick={() => router.push(`/lists/${list.id}`)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            router.push(`/lists/${list.id}`);
                          }
                        }}
                        className="group flex items-center gap-4 p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:border-blue-500/40 cursor-pointer transition-all"
                      >
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 text-lg"
                          style={{
                            backgroundColor: (list.color || "#6366f1") + "20",
                          }}
                        >
                          {list.icon || "📋"}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-[var(--text-primary)] truncate">
                            {list.name}
                          </p>
                          <div className="flex items-center gap-3 mt-1">
                            <span className="text-xs text-[var(--text-tertiary)]">
                              {listTasks.length} tareas · {done} completadas
                            </span>
                            <div className="flex-1 h-1 bg-[var(--bg-secondary)] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-500 rounded-full"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <span
                              className="text-xs font-medium"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {progress}%
                            </span>
                          </div>
                        </div>
                        <div
                          className="p-2 rounded-lg flex-shrink-0"
                          style={{ color: "var(--text-tertiary)" }}
                          aria-hidden="true"
                        >
                          <ChevronRight size={18} />
                        </div>
                      </motion.div>
                    </SortableListItem>
                  );
                }}
              </SortableListContainer>
            )}
          </motion.div>
        )}

        {/* ══ TAB: MIEMBROS ════════════════════════════════════════════════════ */}
        {activeTab === "members" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3"
          >
            {actionError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl px-4 py-3 text-sm"
                style={{
                  backgroundColor: "var(--bg-error)",
                  color: "var(--text-error)",
                }}
              >
                <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
                <span className="min-w-0 break-words">{actionError}</span>
              </div>
            )}
            {loadingProfiles ? (
              <div className="space-y-3">
                {activeMembers.map((_, i) => (
                  <div
                    key={i}
                    className="h-20 bg-[var(--bg-secondary)] rounded-xl animate-pulse"
                  />
                ))}
              </div>
            ) : (
              memberProfiles.map((member) => (
                <motion.div
                  key={member.id}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-center gap-4 p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] transition-all"
                >
                  <Avatar
                    name={member.name}
                    photoURL={member.photoURL}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] truncate">
                      {member.name}
                    </p>
                    <p className="text-sm text-[var(--text-secondary)] truncate">
                      {member.email}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-xs text-[var(--text-tertiary)]">
                      <span className="flex items-center gap-1">
                        <CheckCircle2 size={11} />
                        {member.completedTasks} completadas
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Calendar size={11} />
                        Unido{" "}
                        {new Date(member.joinedAt).toLocaleDateString("es-ES", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full border",
                        getRoleBadge(member.role),
                      )}
                    >
                      {getRoleIcon(member.role)} {getRoleLabel(member.role)}
                    </span>
                    {canManageMember(member.id, member.role) && (
                      <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                        {userRole === "owner" && member.id !== team.owner && (
                          <Dropdown
                            size="sm"
                            ariaLabel={`Rol de ${member.name}`}
                            value={member.role as "admin" | "member" | "viewer"}
                            onChange={(role) => handleRoleChange(member.id, role)}
                            disabled={actionLoading === member.id}
                            menuMinWidth={240}
                            options={[
                              {
                                value: "admin",
                                label: "Administrador",
                                description: "Gestiona listas, miembros e invitaciones",
                              },
                              {
                                value: "member",
                                label: "Técnico",
                                description: "Crea, edita y completa tareas",
                              },
                              {
                                value: "viewer",
                                label: "Solo lectura",
                                description: "Solo consulta el equipo",
                              },
                            ]}
                          />
                        )}
                        <button
                          onClick={() =>
                            setPendingRemoval({ id: member.id, name: member.name })
                          }
                          disabled={actionLoading === member.id}
                          title="Quitar del equipo"
                          aria-label="Quitar del equipo"
                          className="min-w-9 min-h-9 p-1.5 rounded-lg transition-colors flex items-center justify-center"
                          style={{ color: "var(--text-tertiary)" }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.color = "#ef4444";
                            e.currentTarget.style.backgroundColor =
                              "rgba(239,68,68,0.08)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.color =
                              "var(--text-tertiary)";
                            e.currentTarget.style.backgroundColor =
                              "transparent";
                          }}
                        >
                          {actionLoading === member.id ? (
                            <span className="w-4 h-4 border border-gray-300 border-t-transparent rounded-full animate-spin block" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))
            )}

            {isOwnerOrAdmin && (
              <button
                onClick={() => setShowInviteModal(true)}
                className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed transition-all"
                style={{
                  borderColor: "var(--border-color)",
                  color: "var(--text-secondary)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "#3b82f6";
                  e.currentTarget.style.color = "#3b82f6";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--border-color)";
                  e.currentTarget.style.color = "var(--text-secondary)";
                }}
              >
                <Plus size={16} />
                <span className="text-sm font-medium">
                  Invitar miembro al equipo
                </span>
              </button>
            )}
          </motion.div>
        )}

        {/* ══ TAB: RANKING ═════════════════════════════════════════════════════ */}
        {activeTab === "ranking" && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <TeamRanking
              teams={[team]}
              fixedTeamId={teamId}
              currentUserId={user.id}
            />
          </motion.div>
        )}

        {/* ══ TAB: REPORTES TÉCNICOS ══════════════════════════════════════════ */}
        {activeTab === "reports" && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            {reportDetailId ? (
              <ReportDetail
                reportId={reportDetailId}
                onBack={() => setReportDetailId(null)}
                onNavigateToTask={(report) =>
                  void openLinkedReportTask(report, router)
                }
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
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-xl space-y-5"
          >
            {/* Name */}
            <div className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)]">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3 flex items-center gap-2">
                <Edit3 size={15} style={{ color: "var(--text-tertiary)" }} />{" "}
                Nombre del equipo
              </h3>
              {isOwnerOrAdmin ? (
                <div className="flex items-center gap-2">
                  {editingName ? (
                    <>
                      <input
                        type="text"
                        value={newTeamName}
                        onChange={(e) => setNewTeamName(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                        style={{
                          border: "1px solid var(--border-input)",
                          backgroundColor: "var(--bg-input)",
                          color: "var(--text-primary)",
                        }}
                        autoFocus
                      />
                      <button
                        onClick={handleSaveTeamName}
                        className="p-2 rounded-lg transition-colors"
                        style={{ color: "#059669" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor =
                            "rgba(16,185,129,0.08)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <Check size={15} />
                      </button>
                      <button
                        onClick={() => {
                          setEditingName(false);
                          setNewTeamName(team.name);
                        }}
                        className="p-2 rounded-lg transition-colors"
                        style={{ color: "var(--text-tertiary)" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor =
                            "var(--bg-secondary)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <X size={15} />
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="flex-1 text-sm font-medium text-[var(--text-primary)]">
                        {team.name}
                      </p>
                      <button
                        onClick={() => setEditingName(true)}
                        className="p-2 rounded-lg transition-colors"
                        style={{ color: "var(--text-tertiary)" }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = "var(--text-link)";
                          e.currentTarget.style.backgroundColor =
                            "rgba(37,99,235,0.08)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = "var(--text-tertiary)";
                          e.currentTarget.style.backgroundColor = "transparent";
                        }}
                      >
                        <Edit3 size={15} />
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-secondary)]">
                  {team.name}
                </p>
              )}
            </div>

            {/* Invite links */}
            {isOwnerOrAdmin && (
              <div
                className="p-5 rounded-2xl border"
                style={{
                  backgroundColor: "var(--bg-card)",
                  borderColor: "var(--border-color)",
                }}
              >
                <h3
                  className="text-sm font-semibold mb-1.5 flex items-center gap-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  <Link2 size={15} style={{ color: "var(--text-secondary)" }} />{" "}
                  Invitaciones por enlace
                </h3>
                <p
                  className="text-xs mb-3"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Genera enlaces de un solo uso, compártelos y revoca los que ya
                  no necesites.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Link2 size={14} />}
                  onClick={() => setShowInviteModal(true)}
                >
                  Gestionar enlaces
                </Button>
              </div>
            )}

            {/* Settings */}
            <div
              className="p-5 rounded-2xl border"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-color)",
              }}
            >
              <h3
                className="text-sm font-semibold mb-3 flex items-center gap-2"
                style={{ color: "var(--text-primary)" }}
              >
                <Settings
                  size={15}
                  style={{ color: "var(--text-secondary)" }}
                />{" "}
                Configuración
              </h3>
              <div
                className="space-y-3 text-sm"
                style={{ color: "var(--text-secondary)" }}
              >
                <div
                  className="flex items-center justify-between py-2"
                  style={{ borderBottom: "1px solid var(--border-divider)" }}
                >
                  <span>Invitaciones</span>
                  <span
                    style={{
                      color: team.settings.allowInvites
                        ? "#10b981"
                        : "var(--text-tertiary)",
                    }}
                  >
                    {team.settings.allowInvites ? "Activas" : "Desactivadas"}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span>Members pueden crear listas</span>
                  <span
                    style={{
                      color: team.settings.allowMemberCreateLists
                        ? "#10b981"
                        : "var(--text-tertiary)",
                    }}
                  >
                    {team.settings.allowMemberCreateLists ? "Sí" : "No"}
                  </span>
                </div>
              </div>
            </div>

            {/* Danger zone */}
            {userRole === "owner" && (
              <div
                className="p-5 rounded-2xl border"
                style={{
                  backgroundColor: "var(--bg-error)",
                  borderColor: "var(--text-error)",
                  borderWidth: "1px",
                }}
              >
                <h3
                  className="text-sm font-semibold mb-3 flex items-center gap-2"
                  style={{ color: "var(--text-error)" }}
                >
                  <AlertTriangle size={15} /> Zona peligrosa
                </h3>
                <p
                  className="text-xs mb-3"
                  style={{ color: "var(--text-error)" }}
                >
                  Eliminar el equipo borrará todos sus datos permanentemente.
                  Esta acción no se puede deshacer.
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="border"
                  style={{
                    color: "#dc2626",
                    borderColor: "var(--text-error)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--bg-error)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "transparent";
                  }}
                  onClick={() => setShowDeleteModal(true)}
                >
                  <Trash2 size={14} className="mr-1.5" /> Eliminar equipo
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* ── Invite links modal ─────────────────────────────────────────────── */}
      <TeamInviteModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        team={team}
        currentUser={{ id: user.id, name: user.name, plan: user.plan }}
        userRole={userRole}
        memberCount={activeMembers.length}
      />

      {/* Create List Modal — pre-selects this team */}
      <CreateListModal
        isOpen={showCreateListModal}
        onClose={() => setShowCreateListModal(false)}
        defaultTeamId={teamId}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteDialog
        isOpen={!!pendingRemoval}
        onClose={() => setPendingRemoval(null)}
        onConfirm={async () => {
          if (!pendingRemoval) return;
          await handleRemoveMember(pendingRemoval.id);
          setPendingRemoval(null);
        }}
        loading={!!pendingRemoval && actionLoading === pendingRemoval.id}
        title="Quitar del equipo"
        confirmLabel="Quitar"
        message={
          <>
            ¿Quitar a <strong>{pendingRemoval?.name}</strong> del equipo? Perderá el
            acceso a las listas del equipo.
          </>
        }
      />
      <DeleteTeamModal
        isOpen={showDeleteModal}
        onClose={() => {
          if (!deleteLoading) {
            setShowDeleteModal(false);
          }
        }}
        onConfirm={handleDeleteTeam}
        team={team}
        listCount={teamLists.length}
        memberCount={activeMembers.length}
      />

      {/* Edit Team Modal */}
      <EditTeamModal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        team={team}
        onSave={async (updates) => {
          await updateTeam(teamId, updates);
        }}
      />
    </>
  );
}
