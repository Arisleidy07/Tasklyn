// ============================================
// TASKLYN — Subscription catalog and capacity rules (single source)
//
// Prices, included capacity, add-ons and benefits live ONLY here. UI,
// server routes and tests read this module; nothing else hard-codes them.
//
// This file has no imports on purpose: it is shared by client components,
// server routes and plain `node --test` unit tests.
//
// No payment is processed anywhere in this module. Charging is a later
// phase (see docs/subscriptions.md).
// ============================================

export type BillingPlanId = "free" | "pro" | "business";

export type BillingCurrency = "DOP";

export interface PlanCatalogEntry {
  id: BillingPlanId;
  name: string;
  /** Monthly price of the base plan, in whole pesos (RD$). */
  monthlyPrice: number;
  /** People (besides the owner) included across all the owner's teams. */
  includedMembers: number;
  /** Teams included; null = unlimited. */
  includedTeams: number | null;
  /** Monthly price per extra member; null = extra members not sold. */
  extraMemberPrice: number | null;
  /** Monthly price per extra team; null = not sold (or teams unlimited). */
  extraTeamPrice: number | null;
  /** Storage included for the owner's teams, in GB; null = unlimited. */
  storageGb: number | null;
  /** Free trial length offered when starting this plan (days). */
  trialDays: number;
  benefits: string[];
  highlighted?: boolean;
}

export const BILLING_CURRENCY: BillingCurrency = "DOP";

/** Days a lapsed subscription keeps working before restrictions apply. */
export const GRACE_PERIOD_DAYS = 7;

export const PLAN_CATALOG: Record<BillingPlanId, PlanCatalogEntry> = {
  free: {
    id: "free",
    name: "Free",
    monthlyPrice: 0,
    includedMembers: 3,
    includedTeams: 1,
    extraMemberPrice: null,
    extraTeamPrice: null,
    storageGb: 5,
    trialDays: 0,
    benefits: [
      "1 equipo",
      "Hasta 3 miembros",
      "Listas, tareas y reportes técnicos",
      "Archivos e imágenes sin límite por archivo",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyPrice: 299,
    includedMembers: 10,
    includedTeams: 3,
    extraMemberPrice: 50,
    extraTeamPrice: 100,
    storageGb: 100,
    trialDays: 14,
    highlighted: true,
    benefits: [
      "3 equipos incluidos",
      "10 miembros incluidos",
      "Miembro adicional: RD$50/mes",
      "Equipo adicional: RD$100/mes",
      "Ranking, historial y panel de equipo",
    ],
  },
  business: {
    id: "business",
    name: "Business",
    monthlyPrice: 999,
    includedMembers: 25,
    includedTeams: null,
    extraMemberPrice: 50,
    extraTeamPrice: null,
    storageGb: 500,
    trialDays: 14,
    benefits: [
      "Equipos ilimitados",
      "25 miembros incluidos",
      "Miembro adicional: RD$50/mes",
      "Funciones empresariales avanzadas",
      "Soporte prioritario",
    ],
  },
};

export const PLAN_ORDER: BillingPlanId[] = ["free", "pro", "business"];

// ---- Subscription state ---------------------------------------------------

export type SubscriptionState =
  | "trialing" // free trial running
  | "active" // paid and current
  | "past_due" // renewal failed / overdue, inside grace period
  | "suspended" // grace period over: restricted, nothing deleted
  | "canceled" // ends at period end, then becomes free
  | "expired" // ended: behaves as free
  | "pilot"; // business pilot account granted manually

export interface SubscriptionSnapshot {
  plan: BillingPlanId;
  state: SubscriptionState;
  extraMembers: number;
  extraTeams: number;
  /** ISO dates. */
  currentPeriodEnd?: string;
  trialEnd?: string;
  graceEnd?: string;
  pilotEnd?: string;
}

export const FREE_SUBSCRIPTION: SubscriptionSnapshot = {
  plan: "free",
  state: "active",
  extraMembers: 0,
  extraTeams: 0,
};

/**
 * Plan whose capacity applies right now. Lapsed subscriptions fall back to
 * Free capacity, but nothing is ever deleted: see evaluateCapacity().
 */
export function effectivePlan(sub: SubscriptionSnapshot, now: Date = new Date()): BillingPlanId {
  const t = now.getTime();
  const before = (iso?: string) => !!iso && t <= new Date(iso).getTime();
  switch (sub.state) {
    case "active":
      return sub.plan;
    case "trialing":
      return before(sub.trialEnd) ? sub.plan : "free";
    case "pilot":
      return !sub.pilotEnd || before(sub.pilotEnd) ? sub.plan : "free";
    case "past_due":
      return before(sub.graceEnd) ? sub.plan : "free";
    case "canceled":
      return before(sub.currentPeriodEnd) ? sub.plan : "free";
    case "suspended":
    case "expired":
    default:
      return "free";
  }
}

// ---- Pricing --------------------------------------------------------------

export interface PriceBreakdown {
  plan: BillingPlanId;
  base: number;
  extraMembers: number;
  extraMembersCost: number;
  extraTeams: number;
  extraTeamsCost: number;
  total: number;
  currency: BillingCurrency;
}

const nonNegInt = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** Monthly price for a plan plus add-ons. Add-ons a plan does not sell are ignored. */
export function computeMonthlyPrice(
  plan: BillingPlanId,
  extraMembers = 0,
  extraTeams = 0,
): PriceBreakdown {
  const p = PLAN_CATALOG[plan];
  const members = p.extraMemberPrice === null ? 0 : nonNegInt(extraMembers);
  const teams =
    p.extraTeamPrice === null || p.includedTeams === null ? 0 : nonNegInt(extraTeams);
  const extraMembersCost = members * (p.extraMemberPrice ?? 0);
  const extraTeamsCost = teams * (p.extraTeamPrice ?? 0);
  return {
    plan,
    base: p.monthlyPrice,
    extraMembers: members,
    extraMembersCost,
    extraTeams: teams,
    extraTeamsCost,
    total: p.monthlyPrice + extraMembersCost + extraTeamsCost,
    currency: BILLING_CURRENCY,
  };
}

export function formatRD(amount: number): string {
  return `RD$${amount.toLocaleString("es-DO", { maximumFractionDigits: 0 })}`;
}

// ---- Usage and capacity ----------------------------------------------------

export interface TeamForUsage {
  owner: string;
  memberIds?: string[];
  members?: Array<{ userId?: string }>;
}

/**
 * How members are counted (billing rule):
 * - Only teams the account OWNS count; the owner is never billed as a member.
 * - A person is counted ONCE even if they belong to several of those teams.
 * - Pending invitations do not count until accepted.
 */
export function countBillableMembers(ownerId: string, teams: TeamForUsage[]): number {
  const people = new Set<string>();
  for (const team of teams) {
    if (team.owner !== ownerId) continue;
    team.memberIds?.forEach((id) => id && id !== ownerId && people.add(id));
    team.members?.forEach((m) => m?.userId && m.userId !== ownerId && people.add(m.userId));
  }
  return people.size;
}

export function countOwnedTeams(ownerId: string, teams: TeamForUsage[]): number {
  return teams.filter((t) => t.owner === ownerId).length;
}

export interface CapacityReport {
  plan: BillingPlanId;
  membersUsed: number;
  /** null = unlimited */
  membersAllowed: number | null;
  teamsUsed: number;
  teamsAllowed: number | null;
  canAddMember: boolean;
  canCreateTeam: boolean;
  /** Over capacity (e.g. after a downgrade): data is kept, growth is paused. */
  overMembers: number;
  overTeams: number;
  /** True when limits are actually being applied (see LIMITS_ENFORCED). */
  enforced: boolean;
}

/**
 * Limits are prepared but switched OFF until subscriptions launch: every
 * account keeps unlimited capacity. Flip NEXT_PUBLIC_TASKLYN_ENFORCE_LIMITS
 * to "true" (and deploy the matching server/rules config) to apply them.
 */
export const LIMITS_ENFORCED =
  typeof process !== "undefined" &&
  process.env?.NEXT_PUBLIC_TASKLYN_ENFORCE_LIMITS === "true";

export function evaluateCapacity(
  sub: SubscriptionSnapshot,
  usage: { members: number; teams: number },
  options: { now?: Date; enforced?: boolean } = {},
): CapacityReport {
  const enforced = options.enforced ?? LIMITS_ENFORCED;
  const plan = effectivePlan(sub, options.now);
  const p = PLAN_CATALOG[plan];
  const addMembers = plan === sub.plan && p.extraMemberPrice !== null ? nonNegInt(sub.extraMembers) : 0;
  const addTeams =
    plan === sub.plan && p.extraTeamPrice !== null && p.includedTeams !== null
      ? nonNegInt(sub.extraTeams)
      : 0;
  const membersAllowed = p.includedMembers + addMembers;
  const teamsAllowed = p.includedTeams === null ? null : p.includedTeams + addTeams;
  const overMembers = Math.max(0, usage.members - membersAllowed);
  const overTeams = teamsAllowed === null ? 0 : Math.max(0, usage.teams - teamsAllowed);
  return {
    plan,
    membersUsed: usage.members,
    membersAllowed: enforced ? membersAllowed : null,
    teamsUsed: usage.teams,
    teamsAllowed: enforced ? teamsAllowed : null,
    canAddMember: !enforced || usage.members < membersAllowed,
    canCreateTeam: !enforced || teamsAllowed === null || usage.teams < teamsAllowed,
    overMembers: enforced ? overMembers : 0,
    overTeams: enforced ? overTeams : 0,
    enforced,
  };
}

/**
 * Validates a capacity change request (upgrade, downgrade, add-ons). A
 * reduction below current usage is allowed but flagged: existing data is
 * never deleted; new members/teams are blocked until usage fits.
 */
export function validateCapacityChange(
  next: { plan: BillingPlanId; extraMembers: number; extraTeams: number },
  usage: { members: number; teams: number },
): { ok: boolean; warnings: string[]; price: PriceBreakdown } {
  const price = computeMonthlyPrice(next.plan, next.extraMembers, next.extraTeams);
  const p = PLAN_CATALOG[next.plan];
  const warnings: string[] = [];
  const members = p.includedMembers + price.extraMembers;
  if (usage.members > members) {
    warnings.push(
      `Tienes ${usage.members} miembros y este cambio permite ${members}. No se eliminará a nadie, pero no podrás añadir miembros hasta ajustar la capacidad.`,
    );
  }
  if (p.includedTeams !== null) {
    const teams = p.includedTeams + price.extraTeams;
    if (usage.teams > teams) {
      warnings.push(
        `Tienes ${usage.teams} equipos y este cambio permite ${teams}. Ningún equipo se eliminará, pero no podrás crear nuevos hasta ajustar la capacidad.`,
      );
    }
  }
  return { ok: true, warnings, price };
}
