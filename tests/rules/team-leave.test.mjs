// ============================================================
// TASKLYN — "Salir del equipo": Firestore rules test
//
// Runs against the LOCAL emulators (demo project, never production).
// Mirrors leaveTeam() + removeUserFromTeamLists() in src/lib/firestore.ts.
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
  updateDoc,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";

const PROJECT = process.env.GCLOUD_PROJECT || "demo-tasklyn";
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8280";
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9299";
const hostPort = (h) => { const i = h.lastIndexOf(":"); return [h.slice(0, i), Number(h.slice(i + 1))]; };
const PASSWORD = "test-password-123";
const RUN = Date.now().toString(36);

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
  const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT }, `leave-${name}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, ...hostPort(FS_HOST));
  const email = `leave-${name}-${RUN}@test.local`;
  const cred = await createUserWithEmailAndPassword(auth, email, PASSWORD).catch(() =>
    signInWithEmailAndPassword(auth, email, PASSWORD),
  );
  uids[name] = cred.user.uid;
  sessions[name] = { app, db };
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

const NAMES = ["owner", "admin", "tech", "viewer", "tech2", "outsider"];
const ROLES = { owner: "owner", admin: "admin", tech: "member", viewer: "viewer", tech2: "member" };

async function seedTeam(teamId) {
  const ids = Object.keys(ROLES).map((n) => uids[n]);
  await seed(`teams/${teamId}`, {
    name: "Equipo",
    owner: uids.owner,
    memberIds: ids,
    members: Object.entries(ROLES).map(([n, role]) => ({ userId: uids[n], role })),
    settings: { allowInvites: true, allowMemberCreateLists: true },
    stats: { totalMembers: ids.length },
  });
  for (const [n, role] of Object.entries(ROLES))
    await seed(`teams/${teamId}/members/${uids[n]}`, { userId: uids[n], role });
}

/** Same writes as leaveTeam(); `tweak` lets a test tamper with the update. */
function leave(name, teamId, tweak = (u) => u) {
  const { db } = sessions[name];
  const uid = uids[name];
  const remaining = Object.keys(ROLES).filter((n) => n !== name);
  const batch = writeBatch(db);
  batch.update(
    doc(db, "teams", teamId),
    tweak({
      members: remaining.map((n) => ({ userId: uids[n], role: ROLES[n] })),
      memberIds: remaining.map((n) => uids[n]),
      "stats.totalMembers": remaining.length,
      updatedAt: serverTimestamp(),
    }),
  );
  batch.delete(doc(db, "teams", teamId, "members", uid));
  return outcome(() => batch.commit());
}

before(async () => {
  for (const n of NAMES) await session(n);
});

after(async () => {
  for (const s of Object.values(sessions)) await deleteApp(s.app);
});

test("a technician can leave the team", async () => {
  const team = `leave-a-${RUN}`;
  await seedTeam(team);
  assert.equal(await leave("tech", team), "allow");
});

test("a read-only member can leave and then drop themself from team lists", async () => {
  const team = `leave-b-${RUN}`;
  const list = `leave-list-${RUN}`;
  await seedTeam(team);
  await seed(`lists/${list}`, {
    name: "Lista", owner: uids.owner, teamId: team, type: "team",
    memberIds: [uids.owner, uids.viewer],
    members: [{ userId: uids.owner, role: "owner" }, { userId: uids.viewer, role: "viewer" }],
  });
  assert.equal(await leave("viewer", team), "allow");
  const { db } = sessions.viewer;
  assert.equal(
    await outcome(() =>
      updateDoc(doc(db, "lists", list), {
        members: [{ userId: uids.owner, role: "owner" }],
        memberIds: [uids.owner],
        updatedAt: serverTimestamp(),
      }),
    ),
    "allow",
  );
});

test("leaving cannot remove anyone else or change the team", async () => {
  const team = `leave-c-${RUN}`;
  await seedTeam(team);
  // Also tries to kick tech2 out.
  assert.equal(
    await leave("tech", team, (u) => ({
      ...u,
      memberIds: u.memberIds.filter((id) => id !== uids.tech2),
    })),
    "deny",
  );
  // Also tries to rename the team.
  assert.equal(await leave("tech", team, (u) => ({ ...u, name: "Hackeado" })), "deny");
  // Also tries to take ownership.
  assert.equal(await leave("tech", team, (u) => ({ ...u, owner: uids.tech })), "deny");
});

test("outsiders cannot use the leave path", async () => {
  const team = `leave-d-${RUN}`;
  await seedTeam(team);
  const { db } = sessions.outsider;
  assert.equal(
    await outcome(() =>
      updateDoc(doc(db, "teams", team), {
        memberIds: [uids.owner],
        updatedAt: serverTimestamp(),
      }),
    ),
    "deny",
  );
});
