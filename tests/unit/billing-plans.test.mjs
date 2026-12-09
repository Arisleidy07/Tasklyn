// Unit tests for the subscription catalog (src/lib/billing/plans.ts).
// Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PLAN_CATALOG,
  computeMonthlyPrice,
  countBillableMembers,
  countOwnedTeams,
  evaluateCapacity,
  effectivePlan,
  validateCapacityChange,
} from "../../src/lib/billing/plans.ts";

test("catálogo con los valores propuestos", () => {
  assert.equal(PLAN_CATALOG.free.monthlyPrice, 0);
  assert.equal(PLAN_CATALOG.free.includedMembers, 3);
  assert.equal(PLAN_CATALOG.free.includedTeams, 1);
  assert.equal(PLAN_CATALOG.pro.monthlyPrice, 299);
  assert.equal(PLAN_CATALOG.pro.includedMembers, 10);
  assert.equal(PLAN_CATALOG.pro.includedTeams, 3);
  assert.equal(PLAN_CATALOG.pro.extraMemberPrice, 50);
  assert.equal(PLAN_CATALOG.pro.extraTeamPrice, 100);
  assert.equal(PLAN_CATALOG.business.monthlyPrice, 999);
  assert.equal(PLAN_CATALOG.business.includedMembers, 25);
  assert.equal(PLAN_CATALOG.business.includedTeams, null);
  assert.equal(PLAN_CATALOG.business.extraMemberPrice, 50);
});

test("precio mensual con ampliaciones", () => {
  assert.equal(computeMonthlyPrice("pro").total, 299);
  assert.equal(computeMonthlyPrice("pro", 4, 2).total, 299 + 4 * 50 + 2 * 100);
  assert.equal(computeMonthlyPrice("business", 5, 3).total, 999 + 5 * 50); // teams unlimited → no team add-on
  assert.equal(computeMonthlyPrice("free", 10, 10).total, 0); // Free sells no add-ons
  assert.equal(computeMonthlyPrice("pro", -3, 1.7).total, 299 + 100); // sanitised input
});

test("una persona en varios equipos se cuenta una sola vez; el propietario no cuenta", () => {
  const teams = [
    { owner: "o", memberIds: ["o", "a", "b"] },
    { owner: "o", memberIds: ["o", "b", "c"], members: [{ userId: "d" }] },
    { owner: "otro", memberIds: ["otro", "z"] }, // not owned → ignored
  ];
  assert.equal(countBillableMembers("o", teams), 4); // a, b, c, d
  assert.equal(countOwnedTeams("o", teams), 2);
});

test("capacidad: límite de miembros y equipos cuando se aplica", () => {
  const sub = { plan: "pro", state: "active", extraMembers: 2, extraTeams: 1 };
  const atLimit = evaluateCapacity(sub, { members: 12, teams: 4 }, { enforced: true });
  assert.equal(atLimit.membersAllowed, 12);
  assert.equal(atLimit.teamsAllowed, 4);
  assert.equal(atLimit.canAddMember, false);
  assert.equal(atLimit.canCreateTeam, false);
  const below = evaluateCapacity(sub, { members: 11, teams: 3 }, { enforced: true });
  assert.equal(below.canAddMember, true);
  assert.equal(below.canCreateTeam, true);
});

test("sin aplicar límites (estado actual) todo sigue permitido", () => {
  const r = evaluateCapacity({ plan: "free", state: "active", extraMembers: 0, extraTeams: 0 }, { members: 50, teams: 9 }, { enforced: false });
  assert.equal(r.canAddMember, true);
  assert.equal(r.canCreateTeam, true);
  assert.equal(r.membersAllowed, null);
  assert.equal(r.overMembers, 0);
});

test("vencimiento y período de gracia: nunca borra, solo restringe", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  const base = { plan: "pro", extraMembers: 5, extraTeams: 0 };
  assert.equal(effectivePlan({ ...base, state: "past_due", graceEnd: "2027-01-15T00:00:00Z" }, now), "pro");
  assert.equal(effectivePlan({ ...base, state: "past_due", graceEnd: "2027-01-05T00:00:00Z" }, now), "free");
  assert.equal(effectivePlan({ ...base, state: "trialing", trialEnd: "2027-01-20T00:00:00Z" }, now), "pro");
  assert.equal(effectivePlan({ ...base, state: "canceled", currentPeriodEnd: "2027-01-01T00:00:00Z" }, now), "free");
  assert.equal(effectivePlan({ ...base, state: "pilot" }, now), "pro");
  // Expired Pro account with 14 members → over capacity, nothing removed
  const r = evaluateCapacity({ ...base, state: "expired" }, { members: 14, teams: 2 }, { now, enforced: true });
  assert.equal(r.plan, "free");
  assert.equal(r.overMembers, 11);
  assert.equal(r.overTeams, 1);
  assert.equal(r.canAddMember, false);
});

test("reducir capacidad por debajo del uso avisa pero no elimina", () => {
  const v = validateCapacityChange({ plan: "pro", extraMembers: 0, extraTeams: 0 }, { members: 14, teams: 5 });
  assert.equal(v.ok, true);
  assert.equal(v.warnings.length, 2);
  assert.equal(v.price.total, 299);
});
