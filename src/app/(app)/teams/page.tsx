"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Users,
  Plus,
  Search,
  Crown,
  Shield,
  User,
  Eye,
  ChevronRight,
  FolderOpen,
  ClipboardList,
  Trash2,
  X,
} from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import { showToast } from "@/stores/toastStore";
import Header from "@/components/layout/Header";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import TeamImage from "@/components/ui/TeamImage";
import Avatar from "@/components/ui/Avatar";
import DeleteTeamModal from "@/components/teams/DeleteTeamModal";
import { UpgradeModal } from "@/components/shared/UpgradeModal";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import { useTeamTasks } from "@/hooks/useTeamTasks";
import { canCreateMoreTeams } from "@/lib/permissions";
import { getTeamMemberIds, getTeamRole, TEAM_ROLE_LABEL } from "@/lib/teamUtils";
import type { Team, TeamRole } from "@/types";

interface TeamStats {
  listCount: number;
  taskCount: number;
  completedCount: number;
}

const ROLE_ICON: Record<TeamRole, React.ElementType> = {
  owner: Crown,
  admin: Shield,
  member: User,
  viewer: Eye,
};

// ── Team Card ────────────────────────────────────────────────────────────────
function TeamCard({
  team,
  userRole,
  stats,
  statsLoading,
  index,
  onDelete,
}: {
  team: Team;
  userRole: TeamRole;
  stats: TeamStats;
  statsLoading: boolean;
  index: number;
  onDelete: (team: Team) => void;
}) {
  const memberIds = useMemo(() => getTeamMemberIds(team), [team]);
  const { getProfile } = useUserProfiles(memberIds.slice(0, 4));
  const progress =
    stats.taskCount > 0
      ? Math.round((stats.completedCount / stats.taskCount) * 100)
      : 0;
  const RoleIcon = ROLE_ICON[userRole];
  const accent = team.color || "#3b82f6";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: Math.min(index, 8) * 0.04,
        duration: 0.3,
        ease: [0.16, 1, 0.3, 1],
      }}
      className="group relative flex flex-col rounded-2xl p-5 border transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-within:ring-2 focus-within:ring-blue-500/40"
      style={{
        backgroundColor: "var(--bg-card)",
        borderColor: "var(--border-color)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      {/* Accent line */}
      <span
        aria-hidden
        className="absolute inset-x-5 top-0 h-0.5 rounded-full opacity-70"
        style={{ backgroundColor: accent }}
      />

      {/* Stretched link: the whole card opens the team */}
      <Link
        href={`/teams/${team.id}`}
        className="absolute inset-0 z-0 rounded-2xl focus:outline-none"
        aria-label={`Abrir equipo ${team.name}`}
      />

      {/* Header */}
      <div className="relative flex items-start gap-3 mb-4 pointer-events-none">
        <TeamImage
          teamId={team.id}
          name={team.name}
          photoURL={team.photoURL}
          size="lg"
          color={team.color}
        />
        <div className="min-w-0 flex-1">
          <h3
            className="text-[15px] font-semibold leading-snug line-clamp-2 break-words"
            style={{ color: "var(--text-primary)" }}
            title={team.name}
          >
            {team.name}
          </h3>
          <p
            className="text-xs mt-1 line-clamp-2"
            style={{ color: "var(--text-secondary)" }}
          >
            {team.description || "Sin descripción"}
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium flex-shrink-0"
          style={{
            backgroundColor: "var(--bg-secondary)",
            color: "var(--text-secondary)",
          }}
        >
          <RoleIcon size={10} />
          {TEAM_ROLE_LABEL[userRole]}
        </span>
      </div>

      {/* Stats */}
      <div className="relative grid grid-cols-3 gap-2 mb-4 pointer-events-none">
        {[
          { icon: Users, label: "Miembros", value: memberIds.length },
          { icon: FolderOpen, label: "Listas", value: stats.listCount },
          { icon: ClipboardList, label: "Tareas", value: stats.taskCount },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-xl px-2.5 py-2"
            style={{ backgroundColor: "var(--bg-secondary)" }}
          >
            <div
              className="flex items-center gap-1 text-[10.5px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              <s.icon size={11} />
              {s.label}
            </div>
            {statsLoading && s.label !== "Miembros" ? (
              <div
                className="h-5 w-8 mt-1 rounded animate-pulse"
                style={{ backgroundColor: "var(--bg-tertiary)" }}
              />
            ) : (
              <p
                className="text-base font-semibold tabular-nums leading-tight mt-0.5"
                style={{ color: "var(--text-primary)" }}
              >
                {s.value}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Progress */}
      <div className="relative mb-4 pointer-events-none">
        <div className="flex items-center justify-between text-[11px] mb-1.5">
          <span style={{ color: "var(--text-secondary)" }}>Progreso</span>
          <span
            className="font-semibold tabular-nums"
            style={{ color: "var(--text-primary)" }}
          >
            {statsLoading ? "—" : `${progress}%`}
          </span>
        </div>
        <div
          className="h-1.5 w-full rounded-full overflow-hidden"
          style={{ backgroundColor: "var(--bg-tertiary)" }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-700"
            style={{
              width: statsLoading ? "0%" : `${progress}%`,
              backgroundColor: accent,
            }}
          />
        </div>
      </div>

      {/* Footer */}
      <div
        className="relative mt-auto flex items-center justify-between pt-3 border-t"
        style={{ borderColor: "var(--border-color)" }}
      >
        <div className="flex -space-x-1.5 pointer-events-none">
          {memberIds.slice(0, 4).map((uid, i) => {
            const profile = getProfile(uid);
            return (
              <div key={uid} style={{ zIndex: 10 - i }}>
                <Avatar
                  name={profile.name}
                  photoURL={profile.photoURL}
                  size="sm"
                  className="border-2 border-[var(--bg-card)] flex-shrink-0"
                />
              </div>
            );
          })}
          {memberIds.length > 4 && (
            <div
              className="w-6 h-6 rounded-full border-2 flex items-center justify-center text-[9px] font-medium flex-shrink-0"
              style={{
                borderColor: "var(--bg-card)",
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-secondary)",
              }}
            >
              +{memberIds.length - 4}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {userRole === "owner" && (
            <button
              type="button"
              onClick={() => onDelete(team)}
              className="relative z-10 tl-icon-btn tl-icon-btn-sm tl-icon-btn-danger"
              title="Eliminar equipo"
              aria-label={`Eliminar equipo ${team.name}`}
            >
              <Trash2 size={14} />
            </button>
          )}
          <span
            className="inline-flex items-center gap-0.5 pl-2 text-xs font-medium transition-transform group-hover:translate-x-0.5 pointer-events-none"
            style={{ color: "var(--text-secondary)" }}
          >
            Abrir
            <ChevronRight size={14} />
          </span>
        </div>
      </div>
    </motion.div>
  );
}

function TeamCardSkeleton() {
  return (
    <div
      className="rounded-2xl p-5 border space-y-4"
      style={{
        backgroundColor: "var(--bg-card)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-12 h-12 rounded-xl animate-pulse"
          style={{ backgroundColor: "var(--bg-secondary)" }}
        />
        <div className="flex-1 space-y-2">
          <div
            className="h-3.5 w-2/3 rounded animate-pulse"
            style={{ backgroundColor: "var(--bg-secondary)" }}
          />
          <div
            className="h-3 w-1/2 rounded animate-pulse"
            style={{ backgroundColor: "var(--bg-secondary)" }}
          />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-14 rounded-xl animate-pulse"
            style={{ backgroundColor: "var(--bg-secondary)" }}
          />
        ))}
      </div>
      <div
        className="h-1.5 rounded-full animate-pulse"
        style={{ backgroundColor: "var(--bg-secondary)" }}
      />
    </div>
  );
}

// ── Create Team Modal ────────────────────────────────────────────────────────
function CreateTeamModal({
  isOpen,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: { name: string; description: string }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => {
    setName("");
    setDescription("");
    setError("");
  };

  const handleClose = () => {
    if (loading) return;
    reset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await onSubmit({ name: trimmed, description: description.trim() });
      reset();
    } catch (err) {
      const code = (err as { code?: string }).code;
      setError(
        code === "permission-denied"
          ? "No tienes permisos para crear equipos."
          : "No se pudo crear el equipo. Inténtalo de nuevo.",
      );
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    border: "1px solid var(--border-input)",
    backgroundColor: "var(--bg-input)",
    color: "var(--text-primary)",
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Nuevo equipo"
      description="Crea un espacio para colaborar con tu equipo"
      icon={<Users size={18} />}
      size="sm"
      disableClose={loading}
    >
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="team-name"
            className="text-sm font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            Nombre <span className="text-red-500">*</span>
          </label>
          <input
            id="team-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError("");
            }}
            placeholder="Ej: Soporte técnico, Ventas, Instalaciones…"
            className="w-full px-4 py-2.5 rounded-xl text-sm transition-shadow outline-none focus:ring-2 focus:ring-blue-500/40"
            style={inputStyle}
            autoFocus
            maxLength={60}
            disabled={loading}
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="team-description"
            className="text-sm font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            Descripción{" "}
            <span className="font-normal" style={{ color: "var(--text-tertiary)" }}>
              (opcional)
            </span>
          </label>
          <textarea
            id="team-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="¿Para qué es este equipo?"
            rows={3}
            className="w-full px-4 py-2.5 rounded-xl text-sm resize-none transition-shadow outline-none focus:ring-2 focus:ring-blue-500/40"
            style={inputStyle}
            maxLength={200}
            disabled={loading}
          />
        </div>

        {error && (
          <p role="alert" className="text-sm" style={{ color: "var(--text-error)" }}>
            {error}
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <Button
            variant="outline"
            onClick={handleClose}
            type="button"
            className="flex-1 h-10"
            disabled={loading}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            className="flex-1 h-10"
            isLoading={loading}
            disabled={loading || name.trim().length < 2}
          >
            {loading ? "Creando…" : "Crear equipo"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function TeamsPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const teams = useTeamStore((s) => s.teams);
  const teamsReady = useTeamStore((s) => s.teamsReady);
  const createTeam = useTeamStore((s) => s.createTeam);
  const deleteTeam = useTeamStore((s) => s.deleteTeam);

  const [searchQuery, setSearchQuery] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [teams],
  );
  const teamIds = useMemo(() => sortedTeams.map((t) => t.id), [sortedTeams]);
  const { tasks, listTeam, loading: statsLoading } = useTeamTasks(teamIds);

  // One pass over lists and tasks for every team.
  const statsByTeam = useMemo(() => {
    const map = new Map<string, TeamStats>();
    const get = (id: string) => {
      let s = map.get(id);
      if (!s) {
        s = { listCount: 0, taskCount: 0, completedCount: 0 };
        map.set(id, s);
      }
      return s;
    };
    listTeam.forEach((teamId) => get(teamId).listCount++);
    tasks.forEach((task) => {
      if (!task.teamId || task.status === "archived") return;
      const s = get(task.teamId);
      s.taskCount++;
      if (task.status === "completed") s.completedCount++;
    });
    return map;
  }, [tasks, listTeam]);

  const query = searchQuery.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      query
        ? sortedTeams.filter(
            (t) =>
              t.name.toLowerCase().includes(query) ||
              t.description?.toLowerCase().includes(query),
          )
        : sortedTeams,
    [sortedTeams, query],
  );

  if (!user) return null;

  const handleCreateTeam = async (data: { name: string; description: string }) => {
    const teamId = await createTeam({ ...data, owner: user.id }, user.id);
    setShowCreateModal(false);
    showToast({ variant: "success", message: `Equipo “${data.name}” creado` });
    router.push(`/teams/${teamId}`);
  };

  const handleDeleteTeam = async () => {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    try {
      await deleteTeam(deleteTarget.id);
    } catch {
      throw new Error(
        "No se pudo eliminar el equipo. Verifica tus permisos e inténtalo de nuevo.",
      );
    }
    showToast({ variant: "success", message: `Equipo “${name}” eliminado` });
  };

  const handleNewTeamClick = () => {
    const ownedTeams = teams.filter((t) => t.owner === user.id).length;
    if (!canCreateMoreTeams(ownedTeams, user.plan)) setShowUpgradeModal(true);
    else setShowCreateModal(true);
  };

  return (
    <>
      <Header
        title="Equipos"
        description={
          teamsReady
            ? `${teams.length} equipo${teams.length !== 1 ? "s" : ""}`
            : "Cargando…"
        }
        showMenuButton={true}
        actions={
          <Button onClick={handleNewTeamClick} icon={<Plus size={16} />}>
            <span className="hidden sm:inline">Nuevo equipo</span>
            <span className="sm:hidden">Nuevo</span>
          </Button>
        }
      />

      <div className="p-3 sm:p-4 md:p-8 max-w-[1400px] mx-auto pb-24 md:pb-8">
        {!teamsReady ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {[0, 1, 2].map((i) => (
              <TeamCardSkeleton key={i} />
            ))}
          </div>
        ) : teams.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-16 sm:py-24 px-4"
          >
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4"
              style={{ backgroundColor: "var(--bg-secondary)" }}
            >
              <Users size={28} style={{ color: "var(--text-tertiary)" }} />
            </div>
            <h3
              className="text-lg font-semibold mb-2"
              style={{ color: "var(--text-primary)" }}
            >
              Aún no perteneces a ningún equipo
            </h3>
            <p
              className="text-sm mb-6 max-w-sm mx-auto"
              style={{ color: "var(--text-secondary)" }}
            >
              Crea un equipo para organizar listas, asignar tareas y seguir el
              rendimiento de tu gente. Si te invitaron, abre el enlace que te
              compartieron.
            </p>
            <Button onClick={handleNewTeamClick} icon={<Plus size={16} />}>
              Crear equipo
            </Button>
          </motion.div>
        ) : (
          <div className="space-y-5">
            {teams.length > 1 && (
              <div className="relative max-w-sm">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: "var(--text-tertiary)" }}
                />
                <input
                  type="search"
                  placeholder="Buscar equipos…"
                  aria-label="Buscar equipos"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-10 pl-9 pr-9 text-sm rounded-xl outline-none focus:ring-2 focus:ring-blue-500/40"
                  style={{
                    border: "1px solid var(--border-input)",
                    backgroundColor: "var(--bg-input)",
                    color: "var(--text-primary)",
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md"
                    style={{ color: "var(--text-tertiary)" }}
                    aria-label="Limpiar búsqueda"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}

            {filtered.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                  No se encontraron equipos para “{searchQuery.trim()}”.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
                {filtered.map((team, index) => (
                  <TeamCard
                    key={team.id}
                    team={team}
                    userRole={getTeamRole(team, user.id) ?? "member"}
                    stats={
                      statsByTeam.get(team.id) ?? {
                        listCount: 0,
                        taskCount: 0,
                        completedCount: 0,
                      }
                    }
                    statsLoading={statsLoading}
                    index={index}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {deleteTarget && (
        <DeleteTeamModal
          isOpen
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteTeam}
          team={deleteTarget}
          listCount={statsByTeam.get(deleteTarget.id)?.listCount ?? 0}
          memberCount={getTeamMemberIds(deleteTarget).length}
        />
      )}

      <CreateTeamModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSubmit={handleCreateTeam}
      />

      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        feature="equipos de trabajo"
        description="Tu plan Free incluye 1 equipo de trabajo. Actualiza a Pro para crear equipos ilimitados."
      />
    </>
  );
}
