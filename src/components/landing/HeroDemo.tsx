"use client";

/**
 * Landing-page product preview. It renders the REAL dashboard
 * (DashboardOverview) inside a static copy of the app shell, fed with
 * clearly-labelled demo data — so what visitors see is what they get after
 * signing in. No real user data is read here.
 */

import { useMemo } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  Calendar,
  History,
  Home,
  LayoutDashboard,
  Trophy,
  Users,
  Wrench,
} from "lucide-react";
import DashboardOverview from "@/components/dashboard/DashboardOverview";
import { useUIStore } from "@/stores/uiStore";
import type { Task, TaskList } from "@/types";
import type { ActivityItem } from "@/stores/activityStore";

export const DEMO_APP_WIDTH = 1280;
export const DEMO_APP_HEIGHT = 820;

const NAV = [
  { name: "Inicio", icon: Home },
  { name: "Panel de control", icon: LayoutDashboard, active: true },
  { name: "Actividad", icon: Activity },
  { name: "Equipos", icon: Users },
  { name: "Panel de Equipo", icon: BarChart3 },
  { name: "Ranking", icon: Trophy },
  { name: "Calendario", icon: Calendar },
  { name: "Historial", icon: History },
  { name: "Técnicos", icon: Wrench },
  { name: "Notificaciones", icon: Bell },
];

function buildDemoData(now: Date) {
  const day = 86400000;
  const iso = (offsetDays: number, hour = 10) => {
    const d = new Date(now.getTime() + offsetDays * day);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const date = (offsetDays: number) => iso(offsetDays).slice(0, 10);

  const lists: TaskList[] = [
    { id: "d1", name: "Operaciones", owner: "demo", type: "shared", members: [], customNames: {}, createdAt: iso(-60), color: "#2563eb", icon: "💼", order: 1 },
    { id: "d2", name: "Mantenimiento técnico", owner: "demo", type: "shared", members: [], customNames: {}, createdAt: iso(-45), color: "#0891b2", icon: "🛠️", order: 2 },
    { id: "d3", name: "Ventas", owner: "demo", type: "shared", members: [], customNames: {}, createdAt: iso(-30), color: "#16a34a", icon: "📈", order: 3 },
    { id: "d4", name: "Compras", owner: "demo", type: "shared", members: [], customNames: {}, createdAt: iso(-20), color: "#d97706", icon: "🛒", order: 4 },
  ];

  const base = { description: "", assignedTo: null, createdBy: "demo", completedBy: null, completedAt: null, history: [] };
  const t = (p: Partial<Task> & { id: string; title: string; listId: string }): Task =>
    ({ status: "pending", createdAt: iso(-3), ...base, ...p }) as Task;
  const done = (id: string, title: string, listId: string, daysAgo: number): Task =>
    t({ id, title, listId, status: "completed", completedAt: iso(-daysAgo, 15), createdAt: iso(-daysAgo - 2) });

  const tasks: Task[] = [
    t({ id: "a1", title: "Revisar contrato con proveedor de transporte", listId: "d1", priority: "urgent", dueDate: date(-1) }),
    t({ id: "a2", title: "Instalar router en sucursal norte", listId: "d2", priority: "high", dueDate: date(0), dueTime: "10:30" }),
    t({ id: "a3", title: "Enviar cotización a cliente corporativo", listId: "d3", priority: "high", dueDate: date(0), dueTime: "15:00" }),
    t({ id: "a4", title: "Preparar reporte semanal de operaciones", listId: "d1", priority: "medium", dueDate: date(1) }),
    t({ id: "a5", title: "Mantenimiento preventivo de aires", listId: "d2", priority: "medium", dueDate: date(3) }),
    t({ id: "a6", title: "Pedido de material de oficina", listId: "d4", priority: "low", dueDate: date(5) }),
    t({ id: "a7", title: "Actualizar inventario de equipos", listId: "d2", priority: "low" }),
    t({ id: "a8", title: "Llamar a clientes potenciales", listId: "d3", createdAt: iso(0) }),
    done("c1", "Configurar acceso VPN", "d2", 0),
    done("c2", "Cerrar venta con Distribuidora Caribe", "d3", 1),
    done("c3", "Aprobar presupuesto Q3", "d1", 1),
    done("c4", "Revisión de cámaras", "d2", 2),
    done("c5", "Capacitación del equipo", "d1", 3),
    done("c6", "Inventario de almacén", "d4", 3),
    done("c7", "Visita técnica a cliente", "d2", 4),
    done("c8", "Reunión de planificación", "d1", 5),
    done("c9", "Cotizar licencias", "d4", 9),
    done("c10", "Seguimiento a cobros", "d3", 10),
  ];

  const activities: ActivityItem[] = [
    { id: "e1", userId: "m1", userName: "Laura Méndez", action: "completed", targetType: "task", targetId: "c1", targetName: "Configurar acceso VPN", listId: "d2", listName: "Mantenimiento técnico", timestamp: new Date(now.getTime() - 25 * 60000).toISOString() },
    { id: "e2", userId: "m2", userName: "Carlos Rosario", action: "commented", targetType: "task", targetId: "a2", targetName: "Instalar router en sucursal norte", listId: "d2", listName: "Mantenimiento técnico", timestamp: new Date(now.getTime() - 2 * 3600000).toISOString() },
    { id: "e3", userId: "m3", userName: "Ana Pérez", action: "created", targetType: "task", targetId: "a8", targetName: "Llamar a clientes potenciales", listId: "d3", listName: "Ventas", timestamp: new Date(now.getTime() - 5 * 3600000).toISOString() },
    { id: "e4", userId: "m1", userName: "Laura Méndez", action: "assigned", targetType: "task", targetId: "a4", targetName: "Preparar reporte semanal de operaciones", listId: "d1", listName: "Operaciones", timestamp: new Date(now.getTime() - 26 * 3600000).toISOString() },
  ];

  return { lists, tasks, activities };
}

export default function HeroDemo({ now }: { now: Date }) {
  const demo = useMemo(() => buildDemoData(now), [now]);
  const isDark = useUIStore((s) => s.theme) === "dark";

  return (
    <div
      className="flex overflow-hidden rounded-xl text-left select-none"
      style={{
        width: DEMO_APP_WIDTH,
        height: DEMO_APP_HEIGHT,
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
    >
      {/* App sidebar (static copy of the real one) */}
      <aside
        className="w-[248px] flex-shrink-0 flex flex-col border-r"
        style={{ backgroundColor: "var(--bg-sidebar)", borderColor: "var(--border-sidebar)" }}
      >
        <div className="h-16 flex items-center gap-2.5 px-5 border-b" style={{ borderColor: "var(--border-sidebar)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/T.PNG" alt="" className="w-8 h-8 rounded-lg object-contain" />
          <span className="text-[17px] font-bold tracking-tight">TASKLYN</span>
        </div>
        <p className="px-6 mt-5 mb-2 text-[10px] font-semibold uppercase tracking-widest" style={{ color: "var(--text-secondary)" }}>
          General
        </p>
        <nav className="px-3 space-y-0.5">
          {NAV.map(({ name, icon: Icon, active }) => (
            <div
              key={name}
              className={
                active
                  ? "flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                  : "flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium"
              }
              style={active ? undefined : { color: "var(--text-sidebar)" }}
            >
              <Icon size={17} />
              {name}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className="h-16 flex items-center justify-between px-8 border-b flex-shrink-0"
          style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-color)" }}
        >
          <div>
            <p className="text-[17px] font-semibold leading-tight">Panel de control</p>
            <p className="text-[12px]" style={{ color: "var(--text-tertiary)" }}>
              Resumen de tu trabajo
            </p>
          </div>
          <span
            className="tl-badge !text-[11px]"
            style={{ backgroundColor: "var(--bg-warning)", color: "var(--text-warning)" }}
          >
            Datos de demostración
          </span>
        </header>
        <div className="flex-1 overflow-hidden px-8 py-6">
          <DashboardOverview
            userName="Equipo Demo"
            lists={demo.lists}
            tasks={demo.tasks}
            activities={demo.activities}
            now={now}
            isDark={isDark}
            demo
          />
        </div>
      </div>
    </div>
  );
}
