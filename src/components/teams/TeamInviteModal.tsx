"use client";

// ============================================
// TASKLYN — Team invitation links
// Owners/admins generate single-use links, copy or share them, and manage
// (revoke) every link of the team. Acceptance happens on /invite/team/[token].
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Copy,
  Link2,
  Share2,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Ban,
  AlertCircle,
} from "lucide-react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import Dropdown, { type DropdownOption } from "@/components/ui/Dropdown";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import {
  createTeamInvitation,
  revokeTeamInvitation,
  subscribeToTeamInvitations,
  type TeamInviteRole,
} from "@/lib/firestore";
import { canAddMoreTeamMembers } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { Invitation, Plan, Team } from "@/types";

interface TeamInviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  team: Team;
  currentUser: { id: string; name: string; plan?: Plan | string };
  userRole: "owner" | "admin" | "member" | "viewer";
  memberCount: number;
}

const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador",
  member: "Técnico",
  viewer: "Solo lectura",
};

type ExpiryDays = "1" | "7" | "30";
const EXPIRY_OPTIONS: DropdownOption<ExpiryDays>[] = [
  { value: "1", label: "24 horas" },
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
];

type LinkState = "active" | "accepted" | "declined" | "revoked" | "expired";

function linkState(inv: Invitation): LinkState {
  if (inv.status === "accepted") return "accepted";
  if (inv.status === "declined") return "declined";
  if (inv.status === "revoked") return "revoked";
  const expires = inv.expiresAtMs ?? new Date(inv.expiresAt).getTime();
  if (inv.status === "expired" || expires <= Date.now()) return "expired";
  return "active";
}

const STATE_META: Record<
  LinkState,
  { label: string; className: string; Icon: React.ElementType }
> = {
  active: {
    label: "Activo",
    className: "bg-emerald-500/10 text-emerald-600",
    Icon: Link2,
  },
  accepted: {
    label: "Aceptado",
    className: "bg-blue-500/10 text-blue-600",
    Icon: UserCheck,
  },
  declined: {
    label: "Rechazado",
    className: "bg-orange-500/10 text-orange-600",
    Icon: UserX,
  },
  revoked: {
    label: "Revocado",
    className: "bg-slate-500/10 text-[var(--text-secondary)]",
    Icon: Ban,
  },
  expired: {
    label: "Expirado",
    className: "bg-slate-500/10 text-[var(--text-secondary)]",
    Icon: Clock,
  },
};

const linkFor = (token: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/invite/team/${token}`;

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // fall through to the legacy path (e.g. iframe without permission)
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

const fmtLongDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
};

/** Message body (without the link) used when copying or sharing an invite. */
function inviteIntro(inv: Invitation, teamName: string) {
  const role = (ROLE_LABEL[inv.defaultRole] ?? "Técnico").toLowerCase();
  return `¡Hola! 👋 Te invito a ser parte de mi equipo «${teamName}» en Tasklyn como ${role}.\n\nHaz clic en el enlace para unirte:`;
}

/** Full invitation text: greeting, link and expiry. */
function inviteMessage(inv: Invitation, teamName: string) {
  const expires = fmtLongDate(inv.expiresAt);
  return `${inviteIntro(inv, teamName)}\n${linkFor(inv.token)}${
    expires ? `\n\nEl enlace es personal y vence el ${expires}.` : ""
  }`;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function TeamInviteModal({
  isOpen,
  onClose,
  team,
  currentUser,
  userRole,
  memberCount,
}: TeamInviteModalProps) {
  const isOwner = userRole === "owner";
  const canInvite =
    isOwner ||
    (userRole === "admin" && team.settings?.allowInvites !== false);
  const withinPlan = canAddMoreTeamMembers(memberCount, currentUser.plan);

  const [role, setRole] = useState<TeamInviteRole>("member");
  const [expiry, setExpiry] = useState<ExpiryDays>("7");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latest, setLatest] = useState<Invitation | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [listError, setListError] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!isOpen || !canInvite) return;
    setListError(false);
    return subscribeToTeamInvitations(team.id, setInvitations, () =>
      setListError(true),
    );
  }, [isOpen, canInvite, team.id]);

  // Reset the transient UI each time the modal opens.
  useEffect(() => {
    if (isOpen) {
      setLatest(null);
      setError(null);
      setConfirmRevoke(null);
    }
  }, [isOpen]);

  const { profiles } = useUserProfiles(
    invitations
      .map((i) => i.acceptedBy || i.declinedBy || "")
      .filter(Boolean),
  );

  const roleOptions: DropdownOption<TeamInviteRole>[] = [
    {
      value: "member",
      label: "Técnico",
      description: "Crea, edita y completa tareas y reportes.",
    },
    ...(isOwner
      ? [
          {
            value: "admin" as const,
            label: "Administrador",
            description: "Gestiona listas, miembros e invitaciones.",
          },
        ]
      : []),
    {
      value: "viewer",
      label: "Solo lectura",
      description: "Consulta el equipo sin poder modificar nada.",
    },
  ];

  const { active, past } = useMemo(() => {
    const a: Invitation[] = [];
    const p: Invitation[] = [];
    invitations.forEach((inv) =>
      (linkState(inv) === "active" ? a : p).push(inv),
    );
    return { active: a, past: p };
  }, [invitations]);

  const handleGenerate = async () => {
    if (!canInvite || !withinPlan) return;
    setGenerating(true);
    setError(null);
    try {
      const inv = await createTeamInvitation({
        teamId: team.id,
        teamName: team.name,
        teamPhotoURL: team.photoURL,
        teamColor: team.color,
        invitedBy: currentUser.id,
        inviterName: currentUser.name,
        defaultRole: role,
        expiresInDays: Number(expiry),
      });
      setLatest(inv);
      try {
        await copyText(inviteMessage(inv, team.name));
        setCopiedId(inv.id);
        window.setTimeout(() => setCopiedId(null), 2200);
      } catch {
        // Copy is a convenience; the link stays visible to copy by hand.
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === "permission-denied"
          ? "No tienes permiso para invitar a este equipo."
          : "No se pudo generar el enlace. Inténtalo de nuevo.",
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (inv: Invitation) => {
    try {
      await copyText(inviteMessage(inv, team.name));
      setCopiedId(inv.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError("No se pudo copiar el enlace.");
    }
  };

  const handleShare = async (inv: Invitation) => {
    const url = linkFor(inv.token);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Invitación al equipo ${team.name}`,
          text: inviteIntro(inv, team.name),
          url,
        });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    await handleCopy(inv);
  };

  const handleRevoke = async (inv: Invitation) => {
    setRevoking(inv.id);
    setError(null);
    try {
      await revokeTeamInvitation(inv.id, currentUser.id);
      if (latest?.id === inv.id) setLatest(null);
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === "permission-denied"
          ? "No tienes permiso para revocar este enlace."
          : "No se pudo revocar el enlace.",
      );
    } finally {
      setRevoking(null);
      setConfirmRevoke(null);
    }
  };

  const canRevoke = (inv: Invitation) =>
    isOwner || userRole === "admin" || inv.invitedBy === currentUser.id;

  const personName = (uid?: string) =>
    uid ? (profiles.get(uid)?.name ?? "un usuario") : "";

  const renderRow = (inv: Invitation) => {
    const state = linkState(inv);
    const meta = STATE_META[state];
    const isActive = state === "active";
    return (
      <li
        key={inv.id}
        className="flex items-center gap-3 px-3 py-2.5 rounded-xl border"
        style={{
          borderColor: "var(--border-color)",
          backgroundColor: isActive ? "var(--bg-card)" : "transparent",
        }}
      >
        <span
          className={cn(
            "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
            meta.className,
          )}
        >
          <meta.Icon size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="text-sm font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              {ROLE_LABEL[inv.defaultRole] ?? "Técnico"}
            </span>
            <span
              className={cn(
                "text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md",
                meta.className,
              )}
            >
              {meta.label}
            </span>
          </div>
          <p
            className="text-[11.5px] truncate"
            style={{ color: "var(--text-tertiary)" }}
          >
            {state === "accepted"
              ? `Lo usó ${personName(inv.acceptedBy)}`
              : state === "declined"
                ? `Rechazado por ${personName(inv.declinedBy)}`
                : state === "active"
                  ? `Vence ${fmtDate(inv.expiresAt)}`
                  : state === "revoked"
                    ? `Revocado${inv.revokedAt ? ` ${fmtDate(inv.revokedAt)}` : ""}`
                    : `Venció ${fmtDate(inv.expiresAt)}`}
            {inv.inviterName && ` · creado por ${inv.inviterName}`}
          </p>
        </div>
        {isActive && (
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              type="button"
              onClick={() => handleCopy(inv)}
              className="tl-icon-btn tl-icon-btn-sm"
              title="Copiar invitación"
              aria-label="Copiar invitación"
            >
              {copiedId === inv.id ? (
                <Check size={15} className="text-emerald-500" />
              ) : (
                <Copy size={15} />
              )}
            </button>
            {canRevoke(inv) &&
              (confirmRevoke === inv.id ? (
                <button
                  type="button"
                  onClick={() => handleRevoke(inv)}
                  disabled={revoking === inv.id}
                  className="h-[30px] px-2.5 rounded-lg text-xs font-semibold text-white bg-red-500 hover:bg-red-600 disabled:opacity-60"
                >
                  {revoking === inv.id ? "Revocando…" : "Revocar"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(inv.id)}
                  className="tl-icon-btn tl-icon-btn-sm tl-icon-btn-danger"
                  title="Revocar enlace"
                  aria-label="Revocar enlace"
                >
                  <Trash2 size={15} />
                </button>
              ))}
          </div>
        )}
      </li>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Invitar al equipo"
      description={`Genera un enlace para unirse a ${team.name}`}
      icon={<Link2 size={18} />}
      size="md"
    >
      <div className="p-5 sm:p-6 space-y-6">
        {!canInvite ? (
          <div
            className="flex items-start gap-2.5 p-3 rounded-xl text-sm"
            style={{
              backgroundColor: "var(--bg-secondary)",
              color: "var(--text-secondary)",
            }}
          >
            <ShieldCheck size={16} className="mt-0.5 flex-shrink-0" />
            Solo el propietario puede invitar mientras las invitaciones estén
            desactivadas para administradores.
          </div>
        ) : (
          <>
            {/* New link */}
            <section className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_9.5rem] gap-3">
                <Dropdown
                  label="Rol al unirse"
                  value={role}
                  options={roleOptions}
                  onChange={setRole}
                  fullWidth
                  menuMinWidth={260}
                />
                <Dropdown
                  label="Vence en"
                  value={expiry}
                  options={EXPIRY_OPTIONS}
                  onChange={setExpiry}
                  fullWidth
                />
              </div>

              {!withinPlan && (
                <p className="text-xs" style={{ color: "var(--text-error)" }}>
                  Tu plan alcanzó el límite de miembros del equipo.
                </p>
              )}

              <Button
                onClick={handleGenerate}
                isLoading={generating}
                disabled={generating || !withinPlan}
                icon={<Link2 size={15} />}
                className="w-full"
              >
                Generar enlace de invitación
              </Button>

              {latest && (
                <div
                  className="rounded-xl border p-3 space-y-2.5"
                  style={{
                    borderColor: "rgba(16,185,129,0.35)",
                    backgroundColor: "rgba(16,185,129,0.06)",
                  }}
                >
                  <p className="text-xs font-medium text-emerald-600 flex items-center gap-1.5">
                    <Check size={13} />
                    {copiedId === latest.id
                      ? "Invitación generada y copiada"
                      : "Invitación generada"}
                  </p>
                  <textarea
                    readOnly
                    rows={8}
                    value={inviteMessage(latest, team.name)}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Mensaje de invitación"
                    className="w-full px-3 py-2.5 rounded-lg text-xs leading-relaxed outline-none resize-none"
                    style={{
                      backgroundColor: "var(--bg-input)",
                      border: "1px solid var(--border-input)",
                      color: "var(--text-primary)",
                    }}
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      icon={
                        copiedId === latest.id ? (
                          <Check size={14} />
                        ) : (
                          <Copy size={14} />
                        )
                      }
                      onClick={() => handleCopy(latest)}
                    >
                      {copiedId === latest.id ? "Copiado" : "Copiar invitación"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      icon={<Share2 size={14} />}
                      onClick={() => handleShare(latest)}
                    >
                      Compartir
                    </Button>
                  </div>
                </div>
              )}

              <p
                className="text-[11.5px] leading-relaxed"
                style={{ color: "var(--text-tertiary)" }}
              >
                Al copiar se incluye un mensaje de bienvenida con el enlace,
                listo para pegar en WhatsApp, correo o SMS. Cada enlace sirve
                para una sola persona: al aceptar se une con el rol elegido.
              </p>
            </section>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-xl text-sm"
                style={{
                  backgroundColor: "var(--bg-error)",
                  color: "var(--text-error)",
                }}
              >
                <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                {error}
              </div>
            )}

            {/* Manage links */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3
                  className="text-sm font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  Enlaces activos
                  <span
                    className="ml-1.5 text-xs font-medium"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {active.length}
                  </span>
                </h3>
                {past.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    className="text-xs font-medium hover:underline"
                    style={{ color: "var(--text-link)" }}
                  >
                    {showHistory
                      ? "Ocultar anteriores"
                      : `Ver anteriores (${past.length})`}
                  </button>
                )}
              </div>
              {listError ? (
                <p className="text-xs" style={{ color: "var(--text-error)" }}>
                  No se pudieron cargar los enlaces del equipo.
                </p>
              ) : active.length === 0 ? (
                <p
                  className="text-xs py-3 text-center rounded-xl border border-dashed"
                  style={{
                    color: "var(--text-tertiary)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  No hay enlaces activos.
                </p>
              ) : (
                <ul className="space-y-2">{active.map(renderRow)}</ul>
              )}
              {showHistory && past.length > 0 && (
                <ul className="space-y-2 pt-1">{past.map(renderRow)}</ul>
              )}
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}
