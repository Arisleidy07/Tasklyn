// ============================================================
// TASKLYN — Data isolation between teams/lists (Firestore rules)
// Reads of tasks and lists are limited to the people they belong to, and
// the queries the app runs still work. Also covers list-invitation
// acceptance (only append yourself with the invited role).
// Runs against the LOCAL emulators (demo project).
// ============================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, collection, query, where,
  writeBatch, updateDoc, arrayUnion, serverTimestamp,
} from "firebase/firestore";

const PROJECT = process.env.GCLOUD_PROJECT || "demo-tasklyn";
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8280";
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9299";
const hostPort = (h) => { const i = h.lastIndexOf(":"); return [h.slice(0, i), Number(h.slice(i + 1))]; };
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
  const res = await fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify({ fields: toValue(data).mapValue.fields }),
  });
  if (!res.ok) throw new Error(`seed ${path}: ${res.status} ${await res.text()}`);
}

const uids = {};
const sessions = {};
async function session(name) {
  if (sessions[name]) return sessions[name];
  const app = initializeApp({ apiKey: "demo-key", projectId: PROJECT }, `iso-${name}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, ...hostPort(FS_HOST));
  const email = `iso-${name}-${RUN}@test.local`;
  const cred = await createUserWithEmailAndPassword(auth, email, "test-password-123").catch(() =>
    signInWithEmailAndPassword(auth, email, "test-password-123"));
  uids[name] = cred.user.uid;
  sessions[name] = { app, db };
  return sessions[name];
}
const outcome = async (fn) => {
  try { await fn(); return "allow"; } catch (e) { if (e.code === "permission-denied") return "deny"; throw e; }
};

const TEAM = `iso-team-${RUN}`;
const TEAM_LIST = `iso-tlist-${RUN}`;
const PRIVATE_LIST = `iso-plist-${RUN}`;
const SHARED_LIST = `iso-slist-${RUN}`;

before(async () => {
  for (const n of ["owner", "tech", "outsider", "guest", "assignee"]) await session(n);
  const { owner, tech, outsider } = uids;
  await seed(`teams/${TEAM}`, {
    name: "Equipo", owner, memberIds: [owner, tech],
    members: [{ userId: owner, role: "owner" }, { userId: tech, role: "member" }],
  });
  await seed(`teams/${TEAM}/members/${owner}`, { userId: owner, role: "owner" });
  await seed(`teams/${TEAM}/members/${tech}`, { userId: tech, role: "member" });
  // Team list: like the app, memberIds only holds the owner
  await seed(`lists/${TEAM_LIST}`, { name: "Equipo", owner, teamId: TEAM, type: "team", memberIds: [owner], members: [{ userId: owner, role: "owner", joinedAt: "x" }] });
  await seed(`tasks/t1-${RUN}`, { title: "Equipo", listId: TEAM_LIST, teamId: TEAM, createdBy: owner, assignedTo: uids.assignee });
  // Private list of another account
  await seed(`lists/${PRIVATE_LIST}`, { name: "Privada", owner: outsider, type: "personal", memberIds: [outsider], members: [{ userId: outsider, role: "owner", joinedAt: "x" }] });
  await seed(`tasks/t2-${RUN}`, { title: "Privada", listId: PRIVATE_LIST, createdBy: outsider });
  // Shared list for the invitation tests
  await seed(`lists/${SHARED_LIST}`, { name: "Compartida", owner, type: "personal", memberIds: [owner], members: [{ userId: owner, role: "owner", joinedAt: "x" }] });
});
after(async () => { for (const s of Object.values(sessions)) await deleteApp(s.app); });

test("tareas: miembros del equipo leen; ajenos no (documento y consulta)", async () => {
  const q = (db) => query(collection(db, "tasks"), where("listId", "==", TEAM_LIST));
  assert.equal(await outcome(() => getDocs(q(sessions.tech.db))), "allow");
  assert.equal(await outcome(() => getDocs(q(sessions.owner.db))), "allow");
  assert.equal(await outcome(() => getDocs(q(sessions.outsider.db))), "deny");
  assert.equal(await outcome(() => getDoc(doc(sessions.outsider.db, "tasks", `t1-${RUN}`))), "deny");
  assert.equal(await outcome(() => getDoc(doc(sessions.tech.db, "tasks", `t2-${RUN}`))), "deny");
  // "in" query used by the team dashboard
  const inQ = query(collection(sessions.tech.db, "tasks"), where("listId", "in", [TEAM_LIST]));
  assert.equal(await outcome(() => getDocs(inQ)), "allow");
  // The assignee can open the task assigned to them
  assert.equal(await outcome(() => getDoc(doc(sessions.assignee.db, "tasks", `t1-${RUN}`))), "allow");
});

test("listas: propias, compartidas o del equipo; ajenas no", async () => {
  const byTeam = (db) => query(collection(db, "lists"), where("teamId", "==", TEAM));
  assert.equal(await outcome(() => getDocs(byTeam(sessions.tech.db))), "allow");
  assert.equal(await outcome(() => getDocs(byTeam(sessions.outsider.db))), "deny");
  const mine = query(collection(sessions.outsider.db, "lists"), where("memberIds", "array-contains", uids.outsider));
  assert.equal(await outcome(() => getDocs(mine)), "allow");
  assert.equal(await outcome(() => getDoc(doc(sessions.tech.db, "lists", PRIVATE_LIST))), "deny");
  assert.equal(await outcome(() => getDoc(doc(sessions.tech.db, "lists", TEAM_LIST))), "allow");
});

async function invite(id, role) {
  await seed(`invitations/${id}`, {
    token: id, type: "list", targetId: SHARED_LIST, listId: SHARED_LIST, invitedBy: uids.owner,
    defaultRole: role, status: "pending", expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });
}
function acceptList(db, id, member, extra = {}) {
  const batch = writeBatch(db);
  batch.update(doc(db, "lists", SHARED_LIST), {
    members: arrayUnion(member), memberIds: arrayUnion(member.userId), type: "shared",
    lastProcessedInvitationId: id, updatedAt: serverTimestamp(), ...extra,
  });
  batch.update(doc(db, "invitations", id), { status: "accepted", acceptedAt: serverTimestamp(), acceptedBy: member.userId });
  return outcome(() => batch.commit());
}

test("invitación de lista: solo puede añadirse a sí mismo con el rol invitado", async () => {
  const { db } = sessions.guest;
  const g = uids.guest;
  await invite(`il1-${RUN}`, "editor");
  // Forged role
  assert.equal(await acceptList(db, `il1-${RUN}`, { userId: g, role: "owner", joinedAt: "now" }), "deny");
  // Taking ownership of the list
  assert.equal(await acceptList(db, `il1-${RUN}`, { userId: g, role: "editor", joinedAt: "now" }, { owner: g }), "deny");
  // Renaming the list
  assert.equal(await acceptList(db, `il1-${RUN}`, { userId: g, role: "editor", joinedAt: "now" }, { name: "Mía" }), "deny");
  // Legit acceptance
  assert.equal(await acceptList(db, `il1-${RUN}`, { userId: g, role: "editor", joinedAt: "now" }), "allow");
  // Now a member: can read the list and its tasks
  assert.equal(await outcome(() => getDoc(doc(db, "lists", SHARED_LIST))), "allow");
});

test("un ajeno no puede añadirse a una lista sin invitación", async () => {
  const { db } = sessions.outsider;
  assert.equal(
    await outcome(() => updateDoc(doc(db, "lists", SHARED_LIST), {
      members: arrayUnion({ userId: uids.outsider, role: "editor", joinedAt: "now" }),
      memberIds: arrayUnion(uids.outsider),
    })),
    "deny",
  );
});

test("comentarios e historial: solo quien tiene acceso a la tarea", async () => {
  const T = `t1-${RUN}`;
  await seed(`tasks/${T}/comments/c1`, { userId: uids.owner, text: "hola" });
  const comments = (db) => getDocs(collection(db, "tasks", T, "comments"));
  assert.equal(await outcome(() => comments(sessions.tech.db)), "allow");
  assert.equal(await outcome(() => comments(sessions.assignee.db)), "allow");
  assert.equal(await outcome(() => comments(sessions.outsider.db)), "deny");
  assert.equal(await outcome(() => getDocs(collection(sessions.outsider.db, "tasks", T, "history"))), "deny");
  // An outsider cannot write a comment/history entry into someone else's task
  const { db: odb } = sessions.outsider;
  const b = writeBatch(odb);
  b.set(doc(odb, "tasks", T, "history", `h-${RUN}`), { action: "x", userId: uids.outsider });
  assert.equal(await outcome(() => b.commit()), "deny");
  // Creating a task together with its first history entry (app flow) works
  const { db: tdb } = sessions.tech;
  const nb = writeBatch(tdb);
  const NT = `new-${RUN}`;
  nb.set(doc(tdb, "tasks", NT), { title: "Nueva", listId: TEAM_LIST, teamId: TEAM, createdBy: uids.tech, assignedTo: null });
  nb.set(doc(tdb, "tasks", NT, "history", `${NT}_created`), { action: "created", userId: uids.tech });
  assert.equal(await outcome(() => nb.commit()), "allow");
});

test("metas: solo el creador o el equipo", async () => {
  await seed(`goals/g-${RUN}`, { title: "Meta", teamId: TEAM, createdBy: uids.owner });
  const q = (db) => getDocs(query(collection(db, "goals"), where("teamId", "==", TEAM)));
  assert.equal(await outcome(() => q(sessions.tech.db)), "allow");
  assert.equal(await outcome(() => q(sessions.outsider.db)), "deny");
});

test("transferencia de propiedad: solo el dueño y solo a un miembro", async () => {
  const T2 = `iso-transfer-${RUN}`;
  const { owner, tech, outsider } = uids;
  await seed(`teams/${T2}`, {
    name: "Transfer", owner, memberIds: [owner, tech],
    members: [{ userId: owner, role: "owner" }, { userId: tech, role: "admin" }],
  });
  await seed(`teams/${T2}/members/${owner}`, { userId: owner, role: "owner" });
  await seed(`teams/${T2}/members/${tech}`, { userId: tech, role: "admin" });
  const transfer = (db, from, to) => {
    const b = writeBatch(db);
    b.update(doc(db, "teams", T2), {
      owner: to,
      members: [{ userId: from, role: "admin" }, { userId: to, role: "owner" }],
      updatedAt: serverTimestamp(),
    });
    b.set(doc(db, "teams", T2, "members", to), { role: "owner" }, { merge: true });
    b.set(doc(db, "teams", T2, "members", from), { role: "admin" }, { merge: true });
    return outcome(() => b.commit());
  };
  // An admin cannot take the team
  assert.equal(await transfer(sessions.tech.db, owner, tech), "deny");
  // Not to someone outside the team
  assert.equal(await transfer(sessions.owner.db, owner, outsider), "deny");
  // Owner → member works
  assert.equal(await transfer(sessions.owner.db, owner, tech), "allow");
  const t = await getDoc(doc(sessions.tech.db, "teams", T2));
  assert.equal(t.data().owner, tech);
});

test("reportes vinculados a una tarea: consulta del panel funciona; ajeno no", async () => {
  const { orderBy, limit } = await import("firebase/firestore");
  await seed(`reports/rep-${RUN}`, {
    createdBy: uids.tech, createdByName: "T", teamId: TEAM, linkedTaskId: `t1-${RUN}`,
    declarationConfirmed: true, createdAt: new Date().toISOString(),
  });
  const q = (db) => getDocs(query(collection(db, "reports"), where("linkedTaskId", "==", `t1-${RUN}`), orderBy("createdAt", "desc"), limit(50)));
  assert.equal(await outcome(() => q(sessions.owner.db)), "allow");
  assert.equal(await outcome(() => q(sessions.assignee.db)), "allow");
  assert.equal(await outcome(() => q(sessions.outsider.db)), "deny");
});
