// ============================================================
// TASKLYN — Team invitation links: Firestore rules test
//
// Runs against the LOCAL emulators (demo project, never production):
//
//   npm run test:rules
//
// Mirrors the writes the app performs (src/lib/firestore.ts):
// createTeamInvitation, acceptTeamInvitation (one batch),
// declineInvitation, revokeTeamInvitation.
// ============================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  writeBatch,
  arrayUnion,
  increment,
  serverTimestamp,
} from "firebase/firestore";

const PROJECT = process.env.GCLOUD_PROJECT || "demo-tasklyn";
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8280";
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9299";
const hostPort = (h) => { const i = h.lastIndexOf(":"); return [h.slice(0, i), Number(h.slice(i + 1))]; };
const PASSWORD = "test-password-123";
const RUN = Date.now().toString(36);
const TEAM = `inv-team-${RUN}`;
const LIST = `inv-list-${RUN}`;

function toValue(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return { integerValue: String(v) };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
}
async function seed(path, data) {
  const res = await fetch(
    `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
      body: JSON.stringify({ fields: toValue(data).mapValue.fields }),
    },
  );
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}

const uids = {};
const sessions = {};
async function session(name) {
  if (sessions[name]) return sessions[name];
  const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT }, `inv-${name}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, ...hostPort(FS_HOST));
  const email = `inv-${name.toLowerCase()}-${RUN}@test.local`;
  const cred = await createUserWithEmailAndPassword(auth, email, PASSWORD).catch(() =>
    signInWithEmailAndPassword(auth, email, PASSWORD),
  );
  uids[name] = cred.user.uid;
  sessions[name] = { app, db, email };
  return sessions[name];
}

const outcome = async (fn) => {
  try {
    await fn();
    return "allow";
  } catch (e) {
    if (e.code === "permission-denied") return "deny";
    throw e;
  }
};

// ---- App operations (same shapes as src/lib/firestore.ts) ----
let tokenSeq = 0;
async function createInvite(name, role, { expiresAtMs, teamId = TEAM } = {}) {
  const { db } = await session(name);
  const token = `tok-${RUN}-${++tokenSeq}`;
  const exp = expiresAtMs ?? Date.now() + 7 * 86400000;
  const result = await outcome(() =>
    setDoc(doc(db, "invitations", token), {
      token, type: "team", mode: "link", targetId: teamId, teamId,
      targetName: "Equipo", invitedBy: uids[name], inviterName: name,
      defaultRole: role, status: "pending",
      expiresAt: new Date(exp).toISOString(), expiresAtMs: exp,
      createdAt: serverTimestamp(),
    }),
  );
  return { result, token };
}

async function accept(name, token, { role } = {}) {
  const { db } = await session(name);
  const inv = (await getDoc(doc(db, "invitations", token))).data();
  const uid = uids[name];
  const joinedAt = new Date().toISOString();
  return outcome(async () => {
    const batch = writeBatch(db);
    batch.update(doc(db, "teams", inv.teamId), {
      members: arrayUnion({ userId: uid, role: role ?? inv.defaultRole, joinedAt, invitedBy: inv.invitedBy }),
      memberIds: arrayUnion(uid),
      "stats.totalMembers": increment(1),
      lastProcessedInvitationId: token,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, "teams", inv.teamId, "members", uid), {
      userId: uid, name, email: "", photoURL: "", role: role ?? inv.defaultRole,
      joinedAt, invitedBy: inv.invitedBy, invitationId: token, xp: 0, streak: 0,
    });
    batch.update(doc(db, "invitations", token), {
      status: "accepted", acceptedAt: serverTimestamp(), acceptedBy: uid,
    });
    await batch.commit();
  });
}

const NAMES = ["owner", "admin", "tech", "outsider", "joiner", "joiner2", "escalator", "late", "decliner", "listGuest", "capOwner", "capA", "capB", "capC"];

before(async () => {
  for (const n of NAMES) await session(n);
  const { owner, admin, tech } = uids;
  await seed(`teams/${TEAM}`, {
    name: "Equipo", owner,
    memberIds: [owner, admin, tech],
    members: [
      { userId: owner, role: "owner" },
      { userId: admin, role: "admin" },
      { userId: tech, role: "member" },
    ],
    settings: { allowInvites: true, allowMemberCreateLists: true },
    stats: { totalMembers: 3 },
  });
  await seed(`teams/${TEAM}/members/${owner}`, { userId: owner, role: "owner" });
  await seed(`teams/${TEAM}/members/${admin}`, { userId: admin, role: "admin" });
  await seed(`teams/${TEAM}/members/${tech}`, { userId: tech, role: "member" });
  await seed(`lists/${LIST}`, { name: "Lista", owner, memberIds: [owner], teamId: TEAM, type: "team" });
});

after(async () => {
  for (const s of Object.values(sessions)) await deleteApp(s.app);
});

test("only owners/admins create team links; only the owner grants admin", async () => {
  assert.equal((await createInvite("owner", "admin")).result, "allow");
  assert.equal((await createInvite("admin", "member")).result, "allow");
  assert.equal((await createInvite("admin", "viewer")).result, "allow");
  assert.equal((await createInvite("admin", "admin")).result, "deny");
  assert.equal((await createInvite("owner", "owner")).result, "deny");
  assert.equal((await createInvite("tech", "member")).result, "deny");
  assert.equal((await createInvite("outsider", "member")).result, "deny");
});

test("list invitations: only list members, teamId must match the list", async () => {
  const { db } = await session("outsider");
  const base = (teamId) => ({
    token: `l-${Math.random()}`, type: "list", targetId: LIST, listId: LIST,
    invitedBy: uids.outsider, defaultRole: "editor", status: "pending",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    ...(teamId ? { teamId } : {}),
  });
  assert.equal(await outcome(() => setDoc(doc(db, "invitations", `l1-${RUN}`), base(TEAM))), "deny");
  const ownerDb = (await session("owner")).db;
  assert.equal(
    await outcome(() => setDoc(doc(ownerDb, "invitations", `l2-${RUN}`), { ...base(TEAM), invitedBy: uids.owner })),
    "allow",
  );
  assert.equal(
    await outcome(() => setDoc(doc(ownerDb, "invitations", `l3-${RUN}`), { ...base("other-team"), invitedBy: uids.owner })),
    "deny",
  );
});

test("links are readable by id but not listable by strangers", async () => {
  const { token } = await createInvite("admin", "member");
  const { db } = await session("outsider");
  assert.equal(await outcome(() => getDoc(doc(db, "invitations", token))), "allow");
  assert.equal(
    await outcome(() => getDocs(query(collection(db, "invitations"), where("token", "==", token)))),
    "deny",
  );
  assert.equal(
    await outcome(() => getDocs(query(collection(db, "invitations"), where("teamId", "==", TEAM)))),
    "deny",
  );
  const adminDb = (await session("admin")).db;
  assert.equal(
    await outcome(() =>
      getDocs(query(collection(adminDb, "invitations"), where("teamId", "==", TEAM), where("type", "==", "team"))),
    ),
    "allow",
  );
});

test("accepting joins the team once with the invited role", async () => {
  const { token } = await createInvite("admin", "viewer");
  assert.equal(await accept("joiner", token), "allow");
  const { db } = await session("joiner");
  const member = await getDoc(doc(db, "teams", TEAM, "members", uids.joiner));
  assert.equal(member.data().role, "viewer");
  const team = await getDoc(doc(db, "teams", TEAM));
  assert.ok(team.data().memberIds.includes(uids.joiner));
  // A used link cannot admit a second person
  assert.equal(await accept("joiner2", token), "deny");
});

test("a link cannot be used to escalate the role", async () => {
  const { token } = await createInvite("admin", "member");
  assert.equal(await accept("escalator", token, { role: "admin" }), "deny");
  assert.equal(await accept("escalator", token, { role: "owner" }), "deny");
});

test("existing members cannot re-join (no duplicates)", async () => {
  const { token } = await createInvite("admin", "member");
  assert.equal(await accept("tech", token), "deny");
});

test("expired links are rejected", async () => {
  const { token } = await createInvite("admin", "member", { expiresAtMs: Date.now() - 1000 });
  assert.equal(await accept("late", token), "deny");
});

test("revoke: admins and creator only; revoked links cannot be used", async () => {
  const { token } = await createInvite("owner", "member");
  const revoke = async (name) => {
    const { db } = await session(name);
    return outcome(() =>
      updateDoc(doc(db, "invitations", token), {
        status: "revoked", revokedAt: serverTimestamp(), revokedBy: uids[name],
      }),
    );
  };
  assert.equal(await revoke("outsider"), "deny");
  assert.equal(await revoke("tech"), "deny");
  assert.equal(await revoke("admin"), "allow");
  assert.equal(await accept("joiner2", token), "deny");
});

test("the invited person can decline", async () => {
  const { token } = await createInvite("admin", "member");
  const { db } = await session("decliner");
  assert.equal(
    await outcome(() =>
      updateDoc(doc(db, "invitations", token), {
        status: "declined", declinedAt: serverTimestamp(), declinedBy: uids.decliner,
      }),
    ),
    "allow",
  );
  assert.equal(await accept("decliner", token), "deny");
});

test("an outsider cannot add themselves to a team without a link", async () => {
  const { db } = await session("outsider");
  const uid = uids.outsider;
  assert.equal(
    await outcome(() =>
      updateDoc(doc(db, "teams", TEAM), { memberIds: arrayUnion(uid) }),
    ),
    "deny",
  );
});

test("an admin cannot take ownership of the team", async () => {
  const { db } = await session("admin");
  assert.equal(
    await outcome(() => updateDoc(doc(db, "teams", TEAM), { owner: uids.admin })),
    "deny",
  );
});

// Subscription capacity (server-granted entitlements). Without an
// entitlement teams are unlimited (current behaviour).
test("member capacity: the limit holds, even with simultaneous acceptances", async () => {
  const CAP = `cap-team-${RUN}`;
  await seed(`teams/${CAP}`, {
    name: "Cupo", owner: uids.capOwner,
    memberIds: [uids.capOwner],
    members: [{ userId: uids.capOwner, role: "owner" }],
    settings: { allowInvites: true },
    stats: { totalMembers: 1 },
  });
  await seed(`teams/${CAP}/members/${uids.capOwner}`, { userId: uids.capOwner, role: "owner" });
  // No entitlement yet → unlimited: A joins
  const { token: tA } = await createInvite("capOwner", "member", { teamId: CAP });
  assert.equal(await accept("capA", tA), "allow");
  // Server grants capacity for 2 members (besides the owner)
  await seed(`entitlements/${uids.capOwner}`, { plan: "free", maxTeamMembers: 2 });
  // B and C accept at the same moment: only one fits
  const { token: tB } = await createInvite("capOwner", "member", { teamId: CAP });
  const { token: tC } = await createInvite("capOwner", "member", { teamId: CAP });
  const results = await Promise.all([accept("capB", tB), accept("capC", tC)]);
  assert.deepEqual([...results].sort(), ["allow", "deny"]);
  // Owners cannot raise their own capacity
  const { db } = await session("capOwner");
  assert.equal(
    await outcome(() => setDoc(doc(db, "entitlements", uids.capOwner), { maxTeamMembers: 99 })),
    "deny",
  );
});
