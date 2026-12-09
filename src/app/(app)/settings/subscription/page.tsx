"use client";

// ============================================
// TASKLYN — Suscripción y capacidad (owner)
// Choose a plan and extra members/teams and see the monthly price update
// live, next to the real usage of the teams you own. Charges are NOT
// active yet: nothing here asks for a card or simulates a payment.
// All prices and limits come from src/lib/billing/plans.ts.
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import Header from "@/components/layout/Header";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import {
  PLAN_CATALOG,
  PLAN_ORDER,
  FREE_SUBSCRIPTION,
  GRACE_PERIOD_DAYS,
  computeMonthlyPrice,
  countBillableMembers,
  countOwnedTeams,
  evaluateCapacity,
  formatRD,
  validateCapacityChange,
  type BillingPlanId,
  type SubscriptionSnapshot,
  type SubscriptionState,
} from "@/lib/billing/plans";
import { Check, Info, Minus, Plus, Users, UsersRound, HardDrive, AlertTriangle } from "lucide-react";

const STATE_LABEL: Record<SubscriptionState, string> = {
  trialing: "En período de prueba",
  active: "Activa",
  past_due: "Pago pendiente (en período de gracia)",
  suspended: "Suspendida",
  canceled: "Cancelada al final del período",
  expired: "Vencida",
  pilot: "Cuenta piloto",
};

function Stepper({
  label,
  value,
  onChange,
  unitPrice,
  disabled,
  icon,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  unitPrice: number | null;
  disabled?: boolean;
  icon: React.ReactNode;
}) {
  const off = disabled || unitPrice === null;
  return (
    <div
      className="flex items-center gap-3 rounded-xl border p-3.5"
      style={{ borderColor: "var(--border-color)", opacity: off ? 0.55 : 1 }}
    >
      <span
        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
      >
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          {label}
        </p>
        <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
          {unitPrice === null ? "No disponible en este plan" : `${formatRD(unitPrice)} c/u al mes`}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="tl-icon-btn"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={off || value === 0}
          aria-label={`Quitar ${label.toLowerCase()}`}
        >
          <Minus size={15} />
        </button>
        <span
          className="w-8 text-center text-sm font-semibold tabular-nums"
          style={{ color: "var(--text-primary)" }}
          aria-live="polite"
        >
          {off ? 0 : value}
        </span>
        <button
          type="button"
          className="tl-icon-btn"
          onClick={() => onChange(Math.min(500, value + 1))}
          disabled={off}
          aria-label={`Añadir ${label.toLowerCase()}`}
        >
          <Plus size={15} />
        </button>
      </div>
    </div>
  );
}

export default function SubscriptionPage() {
  const user = useAuthStore((s) => s.user);
  const teams = useTeamStore((s) => s.teams);
  const [subscription, setSubscription] = useState<SubscriptionSnapshot>(FREE_SUBSCRIPTION);
  const [plan, setPlan] = useState<BillingPlanId>("free");
  const [extraMembers, setExtraMembers] = useState(0);
  const [extraTeams, setExtraTeams] = useState(0);
  const [touched, setTouched] = useState(false);

  // Current subscription (server-managed entitlements doc; absent = Free)
  useEffect(() => {
    if (!user?.id) return;
    return onSnapshot(
      doc(db, "entitlements", user.id),
      (snap) => {
        const d = snap.data() as Partial<SubscriptionSnapshot> | undefined;
        const sub: SubscriptionSnapshot = d?.plan
          ? {
              plan: d.plan,
              state: d.state ?? "active",
              extraMembers: d.extraMembers ?? 0,
              extraTeams: d.extraTeams ?? 0,
              currentPeriodEnd: d.currentPeriodEnd,
              trialEnd: d.trialEnd,
              graceEnd: d.graceEnd,
              pilotEnd: d.pilotEnd,
            }
          : FREE_SUBSCRIPTION;
        setSubscription(sub);
      },
      () => setSubscription(FREE_SUBSCRIPTION),
    );
  }, [user?.id]);

  // Start the selector on the current subscription until the user edits it
  const [syncedFrom, setSyncedFrom] = useState<SubscriptionSnapshot | null>(null);
  if (!touched && syncedFrom !== subscription) {
    setSyncedFrom(subscription);
    setPlan(subscription.plan);
    setExtraMembers(subscription.extraMembers);
    setExtraTeams(subscription.extraTeams);
  }

  const userId = user?.id ?? "";
  const usage = useMemo(
    () => ({
      members: userId ? countBillableMembers(userId, teams) : 0,
      teams: userId ? countOwnedTeams(userId, teams) : 0,
    }),
    [teams, userId],
  );

  const capacity = evaluateCapacity(subscription, usage, { enforced: true });
  const change = validateCapacityChange({ plan, extraMembers, extraTeams }, usage);
  const current = computeMonthlyPrice(subscription.plan, subscription.extraMembers, subscription.extraTeams);
  const selected = PLAN_CATALOG[plan];
  const isChanged =
    plan !== subscription.plan ||
    change.price.extraMembers !== subscription.extraMembers ||
    change.price.extraTeams !== subscription.extraTeams;

  const choosePlan = (id: BillingPlanId) => {
    setTouched(true);
    setPlan(id);
  };

  const fmtDate = (iso?: string) =>
    iso ? new Date(iso).toLocaleDateString("es-DO", { day: "numeric", month: "long", year: "numeric" }) : "—";

  return (
    <>
      <Header
        title="Suscripción"
        description="Plan, capacidad contratada y precio mensual de tus equipos."
        showMenuButton={true}
      />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-info)", color: "var(--text-primary)" }}
        >
          <Info size={18} className="flex-shrink-0 mt-0.5" style={{ color: "var(--text-link)" }} />
          <p>
            Los pagos aún no están activos. Puedes preparar tu plan y ver el precio exacto; no se
            solicitará ninguna tarjeta ni se realizará ningún cobro. Tus empleados nunca pagan: la
            suscripción la administra el propietario del equipo.
          </p>
        </div>

        {/* Current status */}
        <section className="tl-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wide font-semibold" style={{ color: "var(--text-tertiary)" }}>
                Plan actual
              </p>
              <p className="text-xl font-semibold mt-1" style={{ color: "var(--text-primary)" }}>
                {PLAN_CATALOG[subscription.plan].name} · {formatRD(current.total)}/mes
              </p>
              <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
                Estado: {STATE_LABEL[subscription.state]}
                {subscription.currentPeriodEnd && ` · Renueva el ${fmtDate(subscription.currentPeriodEnd)}`}
                {subscription.trialEnd && subscription.state === "trialing" && ` · Prueba hasta el ${fmtDate(subscription.trialEnd)}`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
            {[
              {
                label: "Miembros",
                icon: Users,
                used: usage.members,
                allowed: capacity.membersAllowed,
              },
              {
                label: "Equipos propios",
                icon: UsersRound,
                used: usage.teams,
                allowed: capacity.teamsAllowed,
              },
              {
                label: "Almacenamiento",
                icon: HardDrive,
                used: null,
                allowed: PLAN_CATALOG[capacity.plan].storageGb,
              },
            ].map((u) => {
              const over = u.used !== null && u.allowed !== null && u.used > u.allowed;
              const pct = u.used !== null && u.allowed ? Math.min(100, (u.used / u.allowed) * 100) : 0;
              return (
                <div key={u.label} className="rounded-xl border p-4" style={{ borderColor: "var(--border-color)" }}>
                  <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                    <u.icon size={14} /> {u.label}
                  </div>
                  <p className="mt-2 text-[22px] font-semibold tabular-nums leading-none" style={{ color: over ? "var(--text-error)" : "var(--text-primary)" }}>
                    {u.used === null ? (u.allowed === null ? "Ilimitado" : `${u.allowed} GB`) : u.used}
                    {u.used !== null && (
                      <span className="text-sm font-normal" style={{ color: "var(--text-tertiary)" }}>
                        {" "}
                        / {u.allowed === null ? "ilimitados" : u.allowed}
                      </span>
                    )}
                  </p>
                  {u.used !== null && u.allowed !== null && (
                    <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-secondary)" }}>
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: over ? "var(--text-error)" : "var(--accent)" }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs mt-3" style={{ color: "var(--text-tertiary)" }}>
            Cada persona cuenta una sola vez aunque esté en varios de tus equipos. Tú, como propietario,
            no cuentas como miembro. Las invitaciones pendientes no cuentan hasta que se aceptan.
          </p>
        </section>

        {/* Plan selector */}
        <section aria-labelledby="plans-title">
          <h2 id="plans-title" className="text-base font-semibold mb-3" style={{ color: "var(--text-primary)" }}>
            Elige tu plan
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup" aria-label="Planes">
            {PLAN_ORDER.map((id) => {
              const p = PLAN_CATALOG[id];
              const active = plan === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => choosePlan(id)}
                  className="tl-card text-left p-5 transition-shadow relative"
                  style={{
                    outline: active ? "2px solid var(--accent)" : "none",
                    outlineOffset: -1,
                  }}
                >
                  {p.highlighted && (
                    <span
                      className="absolute top-3 right-3 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      Recomendado
                    </span>
                  )}
                  <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
                    {p.name}
                  </p>
                  <p className="mt-1">
                    <span className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
                      {formatRD(p.monthlyPrice)}
                    </span>
                    <span className="text-sm" style={{ color: "var(--text-tertiary)" }}>
                      {" "}
                      /mes
                    </span>
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {p.benefits.map((b) => (
                      <li key={b} className="flex items-start gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                        <Check size={15} className="flex-shrink-0 mt-0.5" style={{ color: "var(--accent)" }} />
                        {b}
                      </li>
                    ))}
                  </ul>
                  {p.trialDays > 0 && (
                    <p className="text-xs mt-3" style={{ color: "var(--text-tertiary)" }}>
                      {p.trialDays} días de prueba
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Add-ons + live price */}
        <section className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
          <div className="tl-card p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Capacidad adicional
            </h2>
            <Stepper
              label="Miembros adicionales"
              value={extraMembers}
              onChange={(n) => {
                setTouched(true);
                setExtraMembers(n);
              }}
              unitPrice={selected.extraMemberPrice}
              icon={<Users size={16} />}
            />
            <Stepper
              label="Equipos adicionales"
              value={extraTeams}
              onChange={(n) => {
                setTouched(true);
                setExtraTeams(n);
              }}
              unitPrice={selected.includedTeams === null ? null : selected.extraTeamPrice}
              icon={<UsersRound size={16} />}
            />
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Capacidad resultante: {selected.includedMembers + change.price.extraMembers} miembros ·{" "}
              {selected.includedTeams === null
                ? "equipos ilimitados"
                : `${selected.includedTeams + change.price.extraTeams} equipos`}
              {selected.storageGb !== null && ` · ${selected.storageGb} GB de almacenamiento`}
            </p>
            {change.warnings.map((w) => (
              <div
                key={w}
                className="flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm"
                style={{ backgroundColor: "var(--bg-warning, rgba(245,158,11,0.12))", color: "var(--text-primary)" }}
              >
                <AlertTriangle size={16} className="flex-shrink-0 mt-0.5 text-amber-500" />
                {w}
              </div>
            ))}
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              Si una suscripción vence o se reduce, nunca se eliminan tareas, archivos ni equipos: tendrás{" "}
              {GRACE_PERIOD_DAYS} días de gracia y después solo se pausará añadir miembros o equipos hasta
              regularizar la cuenta.
            </p>
          </div>

          <aside className="tl-card p-5 sm:p-6 h-fit lg:sticky lg:top-20" aria-label="Resumen del precio">
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Precio mensual
            </h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt style={{ color: "var(--text-secondary)" }}>Plan {selected.name}</dt>
                <dd className="tabular-nums" style={{ color: "var(--text-primary)" }}>{formatRD(change.price.base)}</dd>
              </div>
              {change.price.extraMembers > 0 && (
                <div className="flex justify-between gap-3">
                  <dt style={{ color: "var(--text-secondary)" }}>{change.price.extraMembers} miembros adicionales</dt>
                  <dd className="tabular-nums" style={{ color: "var(--text-primary)" }}>{formatRD(change.price.extraMembersCost)}</dd>
                </div>
              )}
              {change.price.extraTeams > 0 && (
                <div className="flex justify-between gap-3">
                  <dt style={{ color: "var(--text-secondary)" }}>{change.price.extraTeams} equipos adicionales</dt>
                  <dd className="tabular-nums" style={{ color: "var(--text-primary)" }}>{formatRD(change.price.extraTeamsCost)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 pt-2 border-t" style={{ borderColor: "var(--border-color)" }}>
                <dt className="font-semibold" style={{ color: "var(--text-primary)" }}>Total</dt>
                <dd className="font-bold text-lg tabular-nums" style={{ color: "var(--text-primary)" }} aria-live="polite">
                  {formatRD(change.price.total)}/mes
                </dd>
              </div>
            </dl>
            {isChanged && (
              <p className="text-xs mt-2" style={{ color: "var(--text-secondary)" }}>
                Diferencia con tu plan actual: {change.price.total - current.total >= 0 ? "+" : "−"}
                {formatRD(Math.abs(change.price.total - current.total))}/mes
              </p>
            )}
            <button type="button" className="tl-btn tl-btn-primary w-full mt-4" disabled aria-describedby="billing-off">
              Confirmar cambio
            </button>
            <p id="billing-off" className="text-xs mt-2 text-center" style={{ color: "var(--text-tertiary)" }}>
              Disponible cuando se activen los pagos.
            </p>
          </aside>
        </section>

        <section className="tl-card p-5 sm:p-6">
          <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            Historial de facturación
          </h2>
          <p className="text-sm mt-2" style={{ color: "var(--text-secondary)" }}>
            Aún no hay facturas. Aparecerán aquí cuando se activen los pagos.
          </p>
          <Link href="/settings" className="tl-btn tl-btn-ghost mt-3 inline-flex">
            Volver a configuración
          </Link>
        </section>
      </div>
    </>
  );
}
