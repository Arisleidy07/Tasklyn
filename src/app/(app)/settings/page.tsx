"use client";

import { useShallow } from "zustand/react/shallow";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import { useListStore } from "@/stores/listStore";
import { useTaskStore } from "@/stores/taskStore";
import { useUIStore } from "@/stores/uiStore";
import Header from "@/components/layout/Header";
import Avatar from "@/components/ui/Avatar";
import { PLAN_FEATURES } from "@/types";
import {
  Bell,
  BellOff,
  ChevronRight,
  ClipboardList,
  Crown,
  FolderOpen,
  LogOut,
  Moon,
  Palette,
  PanelLeftClose,
  Sun,
  UserRound,
  Users,
  CheckCircle2,
} from "lucide-react";

type SectionId = "cuenta" | "apariencia" | "notificaciones" | "plan";

const SECTIONS: { id: SectionId; label: string; icon: React.ElementType }[] = [
  { id: "cuenta", label: "Cuenta", icon: UserRound },
  { id: "apariencia", label: "Apariencia", icon: Palette },
  { id: "notificaciones", label: "Notificaciones", icon: Bell },
  { id: "plan", label: "Plan y uso", icon: Crown },
];

type PermissionState = NotificationPermission | "unsupported";

function readPermission(): PermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: SectionId;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="tl-card scroll-mt-24 overflow-hidden" aria-labelledby={`${id}-title`}>
      <header className="px-5 sm:px-6 pt-5 pb-4 border-b" style={{ borderColor: "var(--border-color)" }}>
        <h2 id={`${id}-title`} className="text-[16px] font-semibold" style={{ color: "var(--text-primary)" }}>
          {title}
        </h2>
        <p className="text-[13px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
          {description}
        </p>
      </header>
      <div className="divide-y divide-[var(--border-color)]">
        {children}
      </div>
    </section>
  );
}

/** One setting: label + description on the left, control on the right. */
function Row({
  icon,
  title,
  description,
  control,
}: {
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  control?: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6 px-5 sm:px-6 py-4"
      style={{ borderColor: "var(--border-color)" }}
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span
          className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: "var(--bg-secondary)", color: "var(--text-secondary)" }}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-medium" style={{ color: "var(--text-primary)" }}>
            {title}
          </p>
          {description && (
            <div className="text-[13px] mt-0.5 break-words" style={{ color: "var(--text-secondary)" }}>
              {description}
            </div>
          )}
        </div>
      </div>
      {control && <div className="flex-shrink-0 sm:ml-auto pl-12 sm:pl-0">{control}</div>}
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative w-11 h-6 rounded-full transition-colors"
      style={{ backgroundColor: checked ? "var(--accent)" : "var(--bg-tertiary)" }}
    >
      <span
        className="absolute w-5 h-5 rounded-full bg-white shadow-sm transition-transform"
        style={{ top: 2, left: 2, transform: checked ? "translateX(20px)" : "translateX(0)" }}
      />
    </button>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, logout } = useAuthStore(
    useShallow((s) => ({ user: s.user, logout: s.logout })),
  );
  const { lists } = useListStore(
    useShallow((s) => ({ lists: s.lists })),
  );
  const tasks = useTaskStore((s) => s.tasks);
  const { theme, setTheme, sidebarCollapsed, setSidebarCollapsed } = useUIStore(
    useShallow((s) => ({ theme: s.theme, setTheme: s.setTheme, sidebarCollapsed: s.sidebarCollapsed, setSidebarCollapsed: s.setSidebarCollapsed })),
  );
  const [active, setActive] = useState<SectionId>("cuenta");
  const [permission, setPermission] = useState<PermissionState>(() => readPermission());
  const [savedFlash, setSavedFlash] = useState<string | null>(null);

  // Highlight the section in view.
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id as SectionId);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  if (!user) return null;

  const flash = (msg: string) => {
    setSavedFlash(msg);
    window.setTimeout(() => setSavedFlash(null), 1800);
  };

  const planFeatures = PLAN_FEATURES[user.plan] || PLAN_FEATURES.free;
  const planName = user.plan === "business" ? "Business" : user.plan === "pro" ? "Pro" : "Gratis";
  const ownLists = lists.filter((l) => l.owner === user.id).length;
  const sharedLists = lists.filter((l) => l.owner !== user.id).length;
  const listIds = new Set(lists.map((l) => l.id));
  const activeTasks = tasks.filter((t) => listIds.has(t.listId) && t.status !== "archived").length;
  const fmtLimit = (n: number) => (Number.isFinite(n) ? String(n) : "Ilimitado");

  const requestNotifications = async () => {
    if (!("Notification" in window)) return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") flash("Notificaciones activadas");
  };

  const scrollTo = (id: SectionId) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <Header title="Configuración" description="Personaliza tu experiencia en Tasklyn" showMenuButton />

      <div className="p-4 md:p-8 max-w-5xl mx-auto pb-28 md:pb-12">
        {/* Mobile category chips */}
        <nav
          className="md:hidden -mx-4 px-4 mb-4 flex gap-2 overflow-x-auto sticky top-0 z-10 py-2"
          style={{ backgroundColor: "var(--bg-primary)" }}
          aria-label="Categorías de configuración"
        >
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollTo(s.id)}
              className="tl-chip flex-shrink-0"
              data-active={active === s.id}
            >
              <s.icon size={14} /> {s.label}
            </button>
          ))}
        </nav>

        <div className="md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-8">
          {/* Desktop category nav */}
          <nav className="hidden md:block self-start sticky top-24" aria-label="Categorías de configuración">
            <ul className="space-y-0.5">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => scrollTo(s.id)}
                    aria-current={active === s.id ? "true" : undefined}
                    className="w-full flex items-center gap-2.5 h-9 px-3 rounded-lg text-[13px] font-medium transition-colors"
                    style={{
                      backgroundColor: active === s.id ? "var(--accent-soft)" : "transparent",
                      color: active === s.id ? "var(--accent)" : "var(--text-secondary)",
                    }}
                  >
                    <s.icon size={15} /> {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="space-y-6 min-w-0">
            <Section id="cuenta" title="Cuenta" description="Tu información de acceso a Tasklyn.">
              <div className="flex items-center gap-4 px-5 sm:px-6 py-5">
                <Avatar name={user.name} photoURL={user.photoURL} size="lg" className="!w-12 !h-12 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                    {user.name}
                  </p>
                  <p className="text-[13px] truncate" style={{ color: "var(--text-secondary)" }}>
                    {user.email}
                  </p>
                </div>
                <Link href="/profile" className="tl-btn tl-btn-secondary flex-shrink-0">
                  Editar perfil
                </Link>
              </div>
              <Row
                icon={<LogOut size={16} />}
                title="Cerrar sesión"
                description="Salir de Tasklyn en este dispositivo."
                control={
                  <button
                    type="button"
                    className="tl-btn tl-btn-secondary !text-[var(--text-error)]"
                    onClick={async () => {
                      await logout();
                      router.push("/");
                    }}
                  >
                    Cerrar sesión
                  </button>
                }
              />
            </Section>

            <Section id="apariencia" title="Apariencia" description="Cómo se ve Tasklyn en este dispositivo.">
              <Row
                icon={theme === "dark" ? <Moon size={16} /> : <Sun size={16} />}
                title="Tema"
                description="Claro u oscuro. Se guarda en este navegador."
                control={
                  <div className="tl-tabs" role="radiogroup" aria-label="Tema">
                    {(
                      [
                        { v: "light", label: "Claro", icon: Sun },
                        { v: "dark", label: "Oscuro", icon: Moon },
                      ] as const
                    ).map(({ v, label, icon: Icon }) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={theme === v}
                        onClick={() => {
                          setTheme(v);
                          flash(`Tema ${label.toLowerCase()} aplicado`);
                        }}
                        className="tl-tab"
                      >
                        <Icon size={14} /> {label}
                      </button>
                    ))}
                  </div>
                }
              />
              <Row
                icon={<PanelLeftClose size={16} />}
                title="Barra lateral compacta"
                description="Muestra solo los íconos del menú en computadoras."
                control={
                  <Switch
                    checked={sidebarCollapsed}
                    label="Barra lateral compacta"
                    onChange={(v) => {
                      setSidebarCollapsed(v);
                      flash(v ? "Barra lateral compacta" : "Barra lateral completa");
                    }}
                  />
                }
              />
            </Section>

            <Section
              id="notificaciones"
              title="Notificaciones"
              description="Avisos del navegador para recordatorios, asignaciones y comentarios."
            >
              <Row
                icon={permission === "granted" ? <Bell size={16} /> : <BellOff size={16} />}
                title="Notificaciones del navegador"
                description={
                  permission === "granted"
                    ? "Activadas en este navegador."
                    : permission === "denied"
                      ? "Bloqueadas. Actívalas desde la configuración del sitio en tu navegador (ícono del candado junto a la dirección)."
                      : permission === "unsupported"
                        ? "Este navegador no admite notificaciones."
                        : "Aún no has dado permiso en este navegador."
                }
                control={
                  permission === "granted" ? (
                    <span className="tl-badge" style={{ backgroundColor: "var(--bg-success)", color: "var(--text-success)" }}>
                      <CheckCircle2 size={13} /> Activadas
                    </span>
                  ) : permission === "default" ? (
                    <button type="button" className="tl-btn tl-btn-primary" onClick={requestNotifications}>
                      Activar
                    </button>
                  ) : null
                }
              />
              <Row
                icon={<Bell size={16} />}
                title="Centro de actividad"
                description="Revisa invitaciones, asignaciones y recordatorios en un solo lugar."
                control={
                  <Link href="/notifications" className="tl-btn tl-btn-ghost">
                    Abrir <ChevronRight size={14} />
                  </Link>
                }
              />
            </Section>

            <Section id="plan" title="Plan y uso" description="Tu suscripción actual y lo que estás usando.">
              <Row
                icon={<Crown size={16} />}
                title={`Plan ${planName}`}
                description={
                  Number.isFinite(planFeatures.maxLists)
                    ? `Hasta ${planFeatures.maxLists} listas y ${fmtLimit(planFeatures.maxTasksPerList)} tareas por lista.`
                    : "Listas y tareas ilimitadas."
                }
                control={
                  <Link href="/settings/subscription" className="tl-btn tl-btn-secondary">
                    Gestionar suscripción
                  </Link>
                }
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-5 sm:px-6 py-5">
                {[
                  { label: "Listas propias", value: ownLists, limit: planFeatures.maxLists, icon: FolderOpen },
                  { label: "Compartidas contigo", value: sharedLists, icon: Users },
                  { label: "Tareas activas", value: activeTasks, icon: ClipboardList },
                ].map((u) => (
                  <div
                    key={u.label}
                    className="rounded-xl border p-4"
                    style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-primary)" }}
                  >
                    <div className="flex items-center gap-2 text-[12px]" style={{ color: "var(--text-secondary)" }}>
                      <u.icon size={14} /> {u.label}
                    </div>
                    <p className="mt-2 text-[22px] font-semibold tabular-nums leading-none" style={{ color: "var(--text-primary)" }}>
                      {u.value}
                      {"limit" in u && u.limit !== undefined && Number.isFinite(u.limit) && (
                        <span className="text-[13px] font-normal" style={{ color: "var(--text-tertiary)" }}>
                          {" "}/ {u.limit}
                        </span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            </Section>
          </div>
        </div>
      </div>

      {savedFlash && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg text-[13px] font-medium shadow-[var(--shadow-toast)] flex items-center gap-2"
          style={{
            bottom: "calc(env(safe-area-inset-bottom, 0px) + 88px)",
            backgroundColor: "var(--bg-tooltip)",
            color: "var(--text-inverse)",
          }}
        >
          <CheckCircle2 size={14} style={{ color: "var(--text-success)" }} /> {savedFlash}
        </div>
      )}
    </>
  );
}
