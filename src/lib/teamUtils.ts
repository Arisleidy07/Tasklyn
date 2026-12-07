// ============================================
// TASKLYN — Team helpers shared by the teams pages
// ============================================

import type { Team, TeamRole } from "@/types";

export const TEAM_ROLE_LABEL: Record<TeamRole, string> = {
  owner: "Propietario",
  admin: "Administrador",
  member: "Técnico",
  viewer: "Solo lectura",
};

export const TEAM_ROLE_DESCRIPTION: Record<TeamRole, string> = {
  owner: "Control total del equipo",
  admin: "Gestiona listas, miembros e invitaciones",
  member: "Crea, edita y completa tareas y reportes",
  viewer: "Solo consulta el equipo",
};

/** Every member id of a team (legacy array + memberIds + owner), owner first. */
export function getTeamMemberIds(team: Team): string[] {
  const ids = new Set<string>();
  if (team.owner) ids.add(team.owner);
  team.members?.forEach((m) => m?.userId && ids.add(m.userId));
  team.memberIds?.forEach((id) => id && ids.add(id));
  return [...ids];
}

/** Role of a user from the team document (owner field wins). */
export function getTeamRole(team: Team, userId: string): TeamRole | null {
  if (team.owner === userId) return "owner";
  const member = team.members?.find((m) => m.userId === userId);
  if (member?.role) return member.role;
  return team.memberIds?.includes(userId) ? "member" : null;
}

/** Safe "6 dic 2026"-style date; empty string for missing/invalid input. */
export function formatShortDate(value: unknown): string {
  if (!value) return "";
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
