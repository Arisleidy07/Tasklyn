// ============================================
// TASKLYN — Firebase Firestore Service Layer
// All CRUD operations + real-time listeners
// ============================================

export interface BackgroundImage {
  id: string;
  url: string;
  storagePath?: string;
  category: string;
  uploadedBy: string;
  uploaderName?: string;
  displayName?: string;
  createdAt: string;
  order?: number;
}

import type { TechnicianReport } from "@/types";

import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit as firestoreLimit,
  serverTimestamp,
  Timestamp,
  writeBatch,
  runTransaction,
  Transaction,
  deleteField,
  DocumentReference,
  DocumentData,
  QueryDocumentSnapshot,
  Unsubscribe,
  arrayUnion,
  increment,
} from "firebase/firestore";
import { db } from "./firebase";
import type {
  User,
  TaskList,
  Task,
  Invitation,
  ListMember,
  MemberRole,
  Notification,
  Team,
  TeamMember,
  TeamRole,
  Goal,
  Achievement,
  TaskComment,
  TaskHistoryEntry,
  Client,
  TeamScore,
  Background,
  TaskAttachment,
  TaskAttachmentPreview,
} from "@/types";

// ---- SubcollectionTeamMember (stored at teams/{teamId}/members/{userId}) ----
export interface SubcollectionTeamMember {
  userId: string;
  name: string;
  email: string;
  photoURL?: string;
  role: TeamRole;
  joinedAt: string;
  invitedBy?: string;
  xp: number;
  streak: number;
}

// ============================================
// Helpers
// ============================================

const isDev = process.env.NODE_ENV !== "production";

/** Debug logging — compiled out of production bundles' hot paths. */
const debugLog = (...args: unknown[]): void => {
  if (isDev) console.log(...args);
};

const toDate = (timestamp: unknown): string => {
  if (!timestamp) return new Date().toISOString();
  if (typeof timestamp === "string") return timestamp;
  if (timestamp instanceof Date) return timestamp.toISOString();
  if (typeof (timestamp as Timestamp).toDate === "function")
    return (timestamp as Timestamp).toDate().toISOString();
  const raw = timestamp as { seconds?: number; nanoseconds?: number };
  if (typeof raw.seconds === "number")
    return new Date(raw.seconds * 1000).toISOString();
  return new Date().toISOString();
};

/**
 * Remove keys with `undefined` values from an object.
 * Firestore throws if `undefined` is passed to setDoc/updateDoc.
 */
const stripUndefined = <T extends Record<string, unknown>>(
  obj: T,
): Partial<T> => {
  const result: Partial<T> = {};
  for (const key in obj) {
    if (obj[key] !== undefined) {
      result[key] = obj[key] as T[Extract<keyof T, string>];
    }
  }
  return result;
};

const dedupeMembers = (members: ListMember[] = []): ListMember[] =>
  Array.from(
    new Map(
      members
        .filter((member) => Boolean(member?.userId))
        .map((member) => [member.userId, member]),
    ).values(),
  );

const withTimestamps = <T extends Record<string, unknown>>(
  data: T,
): T & { updatedAt: ReturnType<typeof serverTimestamp> } => ({
  ...data,
  updatedAt: serverTimestamp(),
});

// ============================================
// USERS
// ============================================

export const usersCollection = collection(db, "users");

export const createUser = async (user: User): Promise<void> => {
  const userRef = doc(db, "users", user.id);
  await setDoc(userRef, {
    ...user,
    createdAt: serverTimestamp(),
  });
};

export const getUser = async (userId: string): Promise<User | null> => {
  const userRef = doc(db, "users", userId);
  const snap = await getDoc(userRef);
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    ...data,
    id: snap.id,
    createdAt: toDate(data.createdAt),
  } as User;
};

export const getUserByEmail = async (email: string): Promise<User | null> => {
  const q = query(usersCollection, where("email", "==", email));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const docSnap = snap.docs[0];
  const data = docSnap.data();
  return {
    ...data,
    id: docSnap.id,
    createdAt: toDate(data.createdAt),
  } as User;
};

export const updateUser = async (
  userId: string,
  updates: Partial<User>,
): Promise<void> => {
  const userRef = doc(db, "users", userId);
  await updateDoc(userRef, withTimestamps(updates));
};

export const subscribeToUser = (
  userId: string,
  callback: (user: User | null) => void,
): Unsubscribe => {
  debugLog("👤 Setting up user subscription:", userId);
  const userRef = doc(db, "users", userId);
  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) {
        callback(null);
        return;
      }
      const data = snap.data();
      callback({
        ...data,
        id: snap.id,
        createdAt: toDate(data.createdAt),
      } as User);
    },
    (error) => {
      console.error("❌ Error in user subscription:", error);
      callback(null);
    },
  );
};

// ============================================
// LISTS
// ============================================

export const listsCollection = collection(db, "lists");

export const createList = async (
  list: Omit<TaskList, "id" | "createdAt">,
): Promise<string> => {
  const listRef = doc(listsCollection);
  const memberIds = list.members.map((m) => m.userId);
  // Assign order = current timestamp millis so new lists go at the end
  const order = list.order ?? Date.now();
  await setDoc(listRef, {
    ...stripUndefined(list as Record<string, unknown>),
    order,
    memberIds,
    createdAt: serverTimestamp(),
  });
  return listRef.id;
};

export const getList = async (listId: string): Promise<TaskList | null> => {
  const listRef = doc(db, "lists", listId);
  const snap = await getDoc(listRef);
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    ...data,
    id: snap.id,
    createdAt: toDate(data.createdAt),
    members: dedupeMembers(data.members),
    customNames: data.customNames || {},
  } as TaskList;
};

export const updateList = async (
  listId: string,
  updates: Partial<TaskList>,
): Promise<void> => {
  const listRef = doc(db, "lists", listId);
  const { id, createdAt, ...rest } = updates;
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    cleaned[k] = v === undefined || v === "" ? deleteField() : v;
  }
  await updateDoc(listRef, withTimestamps(cleaned));
};

export const deleteList = async (listId: string): Promise<void> => {
  // Delete all tasks in the list first
  const tasksQuery = query(
    collection(db, "tasks"),
    where("listId", "==", listId),
  );
  const tasksSnap = await getDocs(tasksQuery);
  const batch = writeBatch(db);
  tasksSnap.docs.forEach((doc) => batch.delete(doc.ref));

  // Delete all invitations for this list
  const invitesQuery = query(
    collection(db, "invitations"),
    where("listId", "==", listId),
  );
  // Not fatal: invitations are only listable by whoever manages them.
  const invitesSnap = await getDocs(invitesQuery).catch(() => null);
  invitesSnap?.docs.forEach((doc) => batch.delete(doc.ref));

  // Delete the list
  batch.delete(doc(db, "lists", listId));

  await batch.commit();
};

export const addListMember = async (
  listId: string,
  userId: string,
  role: MemberRole,
): Promise<void> => {
  const listRef = doc(db, "lists", listId);
  const listSnap = await getDoc(listRef);
  if (!listSnap.exists()) throw new Error("List not found");

  const data = listSnap.data();
  const originalMembers: ListMember[] = data.members || [];
  const members = dedupeMembers(originalMembers);

  if (members.some((m) => m.userId === userId)) {
    if (members.length !== originalMembers.length) {
      await updateDoc(
        listRef,
        withTimestamps({
          members,
          memberIds: members.map((member) => member.userId),
        }),
      );
    }
    return;
  }

  members.push({
    userId,
    role,
    joinedAt: new Date().toISOString(),
  });

  const memberIds = members.map((m) => m.userId);

  await updateDoc(
    listRef,
    withTimestamps({
      members,
      memberIds,
      type: "shared",
    }),
  );
};

export const removeListMember = async (
  listId: string,
  userId: string,
): Promise<void> => {
  const listRef = doc(db, "lists", listId);
  const listSnap = await getDoc(listRef);
  if (!listSnap.exists()) throw new Error("List not found");

  const data = listSnap.data();
  const members: ListMember[] = (data.members || []).filter(
    (m: ListMember) => m.userId !== userId,
  );

  const memberIds = members.map((m) => m.userId);

  await updateDoc(listRef, withTimestamps({ members, memberIds }));
};

export const updateMemberRole = async (
  listId: string,
  userId: string,
  role: MemberRole,
): Promise<void> => {
  const listRef = doc(db, "lists", listId);
  const listSnap = await getDoc(listRef);
  if (!listSnap.exists()) throw new Error("List not found");

  const data = listSnap.data();
  const members: ListMember[] = (data.members || []).map((m: ListMember) =>
    m.userId === userId ? { ...m, role } : m,
  );

  await updateDoc(listRef, withTimestamps({ members }));
};

export const setCustomName = async (
  listId: string,
  userId: string,
  customName: string,
): Promise<void> => {
  const listRef = doc(db, "lists", listId);
  const listSnap = await getDoc(listRef);
  if (!listSnap.exists()) throw new Error("List not found");

  const data = listSnap.data();
  const customNames = { ...(data.customNames || {}) };

  if (customName.trim()) {
    customNames[userId] = customName.trim();
  } else {
    delete customNames[userId];
  }

  await updateDoc(listRef, withTimestamps({ customNames }));
};

// Batch-update order for multiple lists (reordering)
export const reorderLists = async (
  orderedIds: { id: string; order: number }[],
): Promise<void> => {
  const batch = writeBatch(db);
  for (const { id, order } of orderedIds) {
    batch.update(doc(db, "lists", id), { order });
  }
  await batch.commit();
};

// Fetch all lists for a user (one-time fetch from server, for manual refresh)
export const getUserLists = async (userId: string): Promise<TaskList[]> => {
  debugLog(`[getUserLists] Fetching lists for user ${userId} from server`);
  const q = query(
    listsCollection,
    where("memberIds", "array-contains", userId),
  );

  const snap = await getDocsFromServer(q);
  debugLog(`[getUserLists] Found ${snap.docs.length} lists from server`);

  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      ...data,
      id: doc.id,
      createdAt: toDate(data.createdAt),
      members: dedupeMembers(data.members),
      customNames: data.customNames || {},
    } as TaskList;
  });
};

// Subscribe to all lists for a user (real-time)
export const subscribeToUserLists = (
  userId: string,
  callback: (lists: TaskList[]) => void,
): Unsubscribe => {
  debugLog("👂 Setting up subscription for user lists:", userId);
  const q = query(
    listsCollection,
    where("memberIds", "array-contains", userId),
  );

  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 User lists snapshot received:", {
        docCount: snap.docs.length,
        userId,
        metadata: snap.metadata,
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache,
      });

      const lists = snap.docs.map((doc) => {
        const data = doc.data();
        const rawMembers: ListMember[] = data.members || [];
        const members = dedupeMembers(rawMembers);
        if (data.owner === userId && members.length !== rawMembers.length) {
          void updateDoc(doc.ref, {
            members,
            memberIds: members.map((member) => member.userId),
            updatedAt: serverTimestamp(),
          }).catch((error) => {
            console.error("Failed to repair duplicate list members:", error);
          });
        }
        const list = {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
          members,
          customNames: data.customNames || {},
        } as TaskList;

        debugLog("📋 List in subscription:", {
          id: list.id,
          name: list.name,
          type: list.type,
          memberCount: list.members.length,
          memberIds: data.memberIds,
          isUserMember: data.memberIds?.includes(userId),
          userInMembers: list.members.some((m) => m.userId === userId),
        });

        return list;
      });

      const sharedLists = lists.filter(
        (l) =>
          l.type === "shared" && l.members.some((m) => m.userId === userId),
      );
      debugLog(
        "🤝 Shared lists for this user:",
        sharedLists.map((l) => ({ id: l.id, name: l.name })),
      );
      debugLog(
        "🚀 Calling callback with lists:",
        lists.map((l) => ({ id: l.id, name: l.name, type: l.type })),
      );
      callback(lists);
    },
    (error) => {
      console.error("❌ Error in lists subscription:", error);
      // Return empty lists on error to prevent app crash
      callback([]);
    },
  );
};

// ============================================
// TASKS
// ============================================

export const tasksCollection = collection(db, "tasks");

export const createTask = async (
  task: Omit<Task, "id" | "createdAt" | "history"> & {
    history?: TaskHistoryEntry[];
  },
): Promise<string> => {
  const taskRef = doc(tasksCollection);
  const cleanTask = stripUndefined(task);
  await setDoc(taskRef, {
    ...cleanTask,
    createdAt: serverTimestamp(),
  });
  return taskRef.id;
};

/** Reserve a task ID client-side (no network). Used to make writes idempotent. */
export const newTaskId = (): string => doc(tasksCollection).id;

export interface BatchTaskInput {
  id: string;
  data: Omit<Task, "id" | "createdAt" | "history">;
  history: Omit<TaskHistoryEntry, "id">;
  /** Client timestamp (ms) used for createdAt so pasted order is preserved. */
  createdAtMs: number;
}

// Firestore allows 500 writes per batch; each task = task doc + history doc.
const TASKS_PER_BATCH = 200;

/**
 * Create many tasks with the SAME document shape as createTask(), using
 * write batches (atomic per chunk). IDs are reserved by the caller so a retry
 * targets the same documents and never duplicates. Tasks that already exist
 * on the server (a previous attempt that committed but whose response was
 * lost) are skipped instead of rewritten.
 */
export const createTasksBatch = async (
  items: BatchTaskInput[],
): Promise<{ savedIds: string[]; failedIds: string[]; error?: unknown }> => {
  const savedIds: string[] = [];
  const failedIds: string[] = [];
  let lastError: unknown;

  for (let i = 0; i < items.length; i += TASKS_PER_BATCH) {
    const chunk = items.slice(i, i + TASKS_PER_BATCH);
    try {
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, "tasks", item.id), {
          ...stripUndefined(item.data as Record<string, unknown>),
          createdAt: Timestamp.fromMillis(item.createdAtMs),
        });
        batch.set(doc(db, "tasks", item.id, "history", `${item.id}_created`), {
          ...stripUndefined(item.history as Record<string, unknown>),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      savedIds.push(...chunk.map((c) => c.id));
    } catch (error) {
      lastError = error;
      failedIds.push(...chunk.map((c) => c.id));
    }
  }
  return { savedIds, failedIds, error: lastError };
};

/** Returns the subset of task IDs that exist on the server. */
export const getExistingTaskIds = async (ids: string[]): Promise<string[]> => {
  const results = await Promise.all(
    ids.map(async (id) => {
      try {
        const snap = await getDocFromServer(doc(db, "tasks", id));
        return snap.exists() ? id : null;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((id): id is string => !!id);
};

/** Delete several task documents atomically per chunk (used by "Deshacer"). */
export const deleteTasksBatch = async (ids: string[]): Promise<void> => {
  for (let i = 0; i < ids.length; i += 450) {
    const batch = writeBatch(db);
    ids.slice(i, i + 450).forEach((id) => batch.delete(doc(db, "tasks", id)));
    await batch.commit();
  }
};

export const updateTask = async (
  taskId: string,
  updates: Partial<Task>,
): Promise<void> => {
  const taskRef = doc(db, "tasks", taskId);
  const { id, createdAt, ...rest } = updates;
  // Keys explicitly present with `undefined` mean "remove this field"
  // (e.g. clearing location, phones, priority). Firestore rejects raw
  // `undefined`, so translate them into deleteField().
  const cleanUpdates: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    cleanUpdates[key] = value === undefined ? deleteField() : value;
  }
  await updateDoc(taskRef, withTimestamps(cleanUpdates));
};

export const deleteTask = async (taskId: string): Promise<void> => {
  await deleteDoc(doc(db, "tasks", taskId));
};

/**
 * Persist task ordering in write batches (max 450 ops per commit).
 * Replaces one updateDoc per task — a single commit produces a single
 * listener notification instead of N.
 */
export const updateTasksOrder = async (
  updates: { id: string; order: number }[],
): Promise<void> => {
  for (let i = 0; i < updates.length; i += 450) {
    const batch = writeBatch(db);
    updates.slice(i, i + 450).forEach(({ id, order }) => {
      batch.update(doc(db, "tasks", id), {
        order,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
};

export const deleteTasksByList = async (listId: string): Promise<void> => {
  const q = query(tasksCollection, where("listId", "==", listId));
  const snap = await getDocs(q);
  const batch = writeBatch(db);
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
};

export interface TaskSummary {
  id: string;
  title: string;
  listId?: string;
  status?: string;
}

/**
 * Fetch minimal task info. Used to deep-link a technician report to its
 * linked task (resolve the list and detect deleted/archived tasks).
 * Returns null when the task does not exist or cannot be read.
 */
export const getTaskSummary = async (
  taskId: string,
): Promise<TaskSummary | null> => {
  try {
    const snap = await getDoc(doc(db, "tasks", taskId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      title: typeof data.title === "string" ? data.title : "",
      listId: typeof data.listId === "string" ? data.listId : undefined,
      status: typeof data.status === "string" ? data.status : undefined,
    };
  } catch {
    return null;
  }
};

// Subscribe to tasks for a list (real-time)
// Uses docChanges() + a per-listener cache so unchanged documents keep their
// object identity across snapshots — this lets React.memo / useMemo downstream
// skip re-rendering tasks that did not actually change, and avoids re-mapping
// every document on every snapshot.
export const subscribeToListTasks = (
  listId: string,
  callback: (tasks: Task[]) => void,
): Unsubscribe => {
  debugLog("📋 Setting up tasks subscription for list:", listId);
  const q = query(tasksCollection, where("listId", "==", listId));
  const cache = new Map<string, Task>();

  const toTask = (d: QueryDocumentSnapshot): Task => {
    const data = d.data();
    return {
      ...data,
      id: d.id,
      createdAt: toDate(data.createdAt),
      completedAt: data.completedAt ? toDate(data.completedAt) : null,
      history: (data.history || []).map((h: DocumentData) => ({
        ...h,
        performedAt:
          typeof h.performedAt === "string"
            ? h.performedAt
            : toDate(h.performedAt),
      })),
    } as Task;
  };

  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Tasks snapshot received:", snap.docs.length);
      for (const change of snap.docChanges()) {
        if (change.type === "removed") {
          cache.delete(change.doc.id);
        } else {
          cache.set(change.doc.id, toTask(change.doc));
        }
      }
      const tasks = Array.from(cache.values());
      tasks.sort((a, b) => {
        const ao = a.order ?? Number.MAX_SAFE_INTEGER;
        const bo = b.order ?? Number.MAX_SAFE_INTEGER;
        if (ao !== bo) return ao - bo;
        return (
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      });
      callback(tasks);
    },
    (error) => {
      console.error("❌ Error in tasks subscription:", error);
      callback([]);
    },
  );
};


// ---- Team-wide task feeds (ranking / analytics) ----
// The user's own list subscription only covers lists they were added to;
// team rankings must count every list of the team, shared with the viewer
// or not. Both collections are readable by any signed-in user, so these
// listeners only need the team ids.

const chunkIds = (ids: string[], size = 30): string[][] => {
  const unique = [...new Set(ids.filter(Boolean))].sort();
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += size) {
    chunks.push(unique.slice(i, i + size));
  }
  return chunks;
};

/** Live map listId → teamId for every list belonging to the given teams. */
export const subscribeToTeamListIds = (
  teamIds: string[],
  callback: (listTeam: Map<string, string>) => void,
): Unsubscribe => {
  const chunks = chunkIds(teamIds);
  if (chunks.length === 0) {
    callback(new Map());
    return () => {};
  }
  const perChunk = new Map<number, Map<string, string>>();
  const emit = () => {
    const merged = new Map<string, string>();
    perChunk.forEach((m) => m.forEach((teamId, listId) => merged.set(listId, teamId)));
    callback(merged);
  };
  const unsubs = chunks.map((chunk, index) =>
    onSnapshot(
      query(listsCollection, where("teamId", "in", chunk)),
      (snap) => {
        const m = new Map<string, string>();
        snap.docs.forEach((d) => {
          const teamId = d.data().teamId;
          if (typeof teamId === "string") m.set(d.id, teamId);
        });
        perChunk.set(index, m);
        emit();
      },
      (error) => {
        console.error("[subscribeToTeamListIds] Error:", error);
        perChunk.set(index, new Map());
        emit();
      },
    ),
  );
  return () => unsubs.forEach((u) => u());
};

/**
 * Live lists of the given teams. Team lists only carry their creator in
 * memberIds, so the other team members need this query to see them.
 * Batched in groups of 30 (Firestore "in" limit).
 */
export const subscribeToListsOfTeams = (
  teamIds: string[],
  callback: (lists: TaskList[]) => void,
): Unsubscribe => {
  const chunks = chunkIds(teamIds);
  if (chunks.length === 0) {
    callback([]);
    return () => {};
  }
  const perChunk = new Map<number, TaskList[]>();
  const emit = () => callback([...perChunk.values()].flat());
  const unsubs = chunks.map((chunk, index) =>
    onSnapshot(
      query(listsCollection, where("teamId", "in", chunk)),
      (snap) => {
        perChunk.set(
          index,
          snap.docs.map((d) => {
            const data = d.data();
            return {
              ...data,
              id: d.id,
              createdAt: toDate(data.createdAt),
              members: dedupeMembers(data.members || []),
              customNames: data.customNames || {},
            } as TaskList;
          }),
        );
        emit();
      },
      (error) => {
        console.error("[subscribeToListsOfTeams] Error:", error);
        perChunk.set(index, []);
        emit();
      },
    ),
  );
  return () => unsubs.forEach((u) => u());
};

/** Live tasks of the given lists (any size; batched in groups of 30). */
export const subscribeToTasksForLists = (
  listIds: string[],
  callback: (tasks: Task[]) => void,
): Unsubscribe => {
  const chunks = chunkIds(listIds);
  if (chunks.length === 0) {
    callback([]);
    return () => {};
  }
  const perChunk = new Map<number, Task[]>();
  const emit = () => {
    if (perChunk.size < chunks.length) return; // wait for first snapshots
    callback([...perChunk.values()].flat());
  };
  const unsubs = chunks.map((chunk, index) =>
    onSnapshot(
      query(tasksCollection, where("listId", "in", chunk)),
      (snap) => {
        perChunk.set(
          index,
          snap.docs.map((d) => {
            const data = d.data();
            return {
              ...data,
              id: d.id,
              createdAt: toDate(data.createdAt),
              completedAt: data.completedAt ? toDate(data.completedAt) : null,
              history: [],
            } as unknown as Task;
          }),
        );
        emit();
      },
      (error) => {
        console.error("[subscribeToTasksForLists] Error:", error);
        perChunk.set(index, []);
        emit();
      },
    ),
  );
  return () => unsubs.forEach((u) => u());
};

// ============================================
// INVITATIONS
// ============================================

export const invitationsCollection = collection(db, "invitations");

export const createInvitation = async (
  invitation: Omit<Invitation, "id" | "createdAt">,
): Promise<string> => {
  // The token is the document id: invite pages read one doc by id, so the
  // collection never has to be listable by people outside the list/team.
  const inviteRef = invitation.token
    ? doc(invitationsCollection, invitation.token)
    : doc(invitationsCollection);
  const expiresAtMs = new Date(invitation.expiresAt).getTime();
  await setDoc(inviteRef, {
    ...invitation,
    ...(Number.isFinite(expiresAtMs) ? { expiresAtMs } : {}),
    createdAt: serverTimestamp(),
  });
  return inviteRef.id;
};

export const getInvitationByToken = async (
  token: string,
): Promise<Invitation | null> => {
  const toInvitation = (id: string, data: DocumentData) =>
    ({
      ...data,
      id,
      createdAt: toDate(data.createdAt),
      expiresAt: toDate(data.expiresAt),
    }) as Invitation;
  try {
    const direct = await getDoc(doc(db, "invitations", token));
    if (direct.exists()) return toInvitation(direct.id, direct.data());
  } catch (error) {
    console.warn("[getInvitationByToken] direct read failed:", error);
  }
  // Legacy invitations (random id + token field)
  try {
    const q = query(invitationsCollection, where("token", "==", token));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return toInvitation(snap.docs[0].id, snap.docs[0].data());
  } catch {
    return null;
  }
};

export const getInvitationsByList = async (
  listId: string,
): Promise<Invitation[]> => {
  const q = query(invitationsCollection, where("listId", "==", listId));
  const snap = await getDocs(q);
  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      ...data,
      id: doc.id,
      createdAt: toDate(data.createdAt),
      expiresAt: toDate(data.expiresAt),
    } as Invitation;
  });
};

export const deleteInvitation = async (invitationId: string): Promise<void> => {
  await deleteDoc(doc(db, "invitations", invitationId));
};

export const declineInvitation = async (
  invitation: Invitation,
  userId: string,
): Promise<void> => {
  await runTransaction(db, async (transaction) => {
    const invitationRef = doc(db, "invitations", invitation.id);
    const snapshot = await transaction.get(invitationRef);
    if (!snapshot.exists()) throw new Error("Invitation not found");
    if (snapshot.data().status !== "pending") {
      throw new Error("Invitation already processed");
    }
    transaction.update(invitationRef, {
      status: "declined",
      declinedAt: serverTimestamp(),
      declinedBy: userId,
    });
  });
};

/** Roles a team invitation may grant. Never "owner". */
export type TeamInviteRole = "admin" | "member" | "viewer";

const TEAM_INVITE_ROLES: TeamInviteRole[] = ["admin", "member", "viewer"];

const mapInvitationDoc = (id: string, data: DocumentData): Invitation =>
  ({
    ...data,
    id,
    createdAt: toDate(data.createdAt),
    expiresAt: toDate(data.expiresAt),
    acceptedAt: data.acceptedAt ? toDate(data.acceptedAt) : undefined,
    declinedAt: data.declinedAt ? toDate(data.declinedAt) : undefined,
    revokedAt: data.revokedAt ? toDate(data.revokedAt) : undefined,
  }) as Invitation;

/**
 * Create a shareable team invitation link.
 *
 * The token doubles as the document id: the public invite page reads the
 * single doc by id (`get`), so invitations never need to be listable by
 * strangers. Each link admits one person; owners/admins generate as many
 * as they need and can revoke any pending one.
 */
export const createTeamInvitation = async (params: {
  teamId: string;
  teamName: string;
  teamPhotoURL?: string;
  teamColor?: string;
  invitedBy: string;
  inviterName: string;
  defaultRole: TeamInviteRole;
  expiresInDays?: number;
}): Promise<Invitation> => {
  if (!TEAM_INVITE_ROLES.includes(params.defaultRole)) {
    throw new Error("invalid-role");
  }
  const token = crypto.randomUUID();
  const inviteRef = doc(invitationsCollection, token);
  const expiresAtMs =
    Date.now() + (params.expiresInDays ?? 7) * 24 * 60 * 60 * 1000;
  const data = stripUndefined({
    token,
    type: "team" as const,
    mode: "link" as const,
    targetId: params.teamId,
    teamId: params.teamId,
    targetName: params.teamName,
    targetPhotoURL: params.teamPhotoURL || undefined,
    targetColor: params.teamColor || undefined,
    invitedBy: params.invitedBy,
    inviterName: params.inviterName,
    defaultRole: params.defaultRole,
    status: "pending" as const,
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
  });
  await setDoc(inviteRef, { ...data, createdAt: serverTimestamp() });
  return {
    ...data,
    id: token,
    createdAt: new Date().toISOString(),
  } as Invitation;
};

/** Live list of a team's invitation links (owners/admins only by rules). */
export const subscribeToTeamInvitations = (
  teamId: string,
  callback: (invitations: Invitation[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe => {
  const q = query(
    invitationsCollection,
    where("teamId", "==", teamId),
    where("type", "==", "team"),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapInvitationDoc(d.id, d.data()))
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
      callback(items);
    },
    (error) => {
      console.error("[subscribeToTeamInvitations] Error:", error);
      onError?.(error);
      callback([]);
    },
  );
};

/** Revoke a pending team invitation link. The record is kept for audit. */
export const revokeTeamInvitation = async (
  invitationId: string,
  userId: string,
): Promise<void> => {
  await updateDoc(doc(db, "invitations", invitationId), {
    status: "revoked",
    revokedAt: serverTimestamp(),
    revokedBy: userId,
  });
};

/**
 * Look up a team invitation by token. New links use the token as doc id;
 * older links stored a random id with a `token` field, so fall back to a
 * query (only answered for people the rules allow to list it).
 */
export const getTeamInvitationByToken = async (
  token: string,
): Promise<Invitation | null> => {
  try {
    const direct = await getDoc(doc(db, "invitations", token));
    if (direct.exists() && direct.data().type === "team") {
      return mapInvitationDoc(direct.id, direct.data());
    }
  } catch (error) {
    console.warn("[getTeamInvitationByToken] direct read failed:", error);
  }
  try {
    const q = query(
      invitationsCollection,
      where("token", "==", token),
      where("type", "==", "team"),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return mapInvitationDoc(snap.docs[0].id, snap.docs[0].data());
  } catch {
    return null;
  }
};

/** True when the user already belongs to the team (doc readable + listed). */
const isAlreadyTeamMember = async (
  teamId: string,
  userId: string,
): Promise<boolean> => {
  try {
    const snap = await getDoc(doc(db, "teams", teamId));
    if (!snap.exists()) return false;
    const data = snap.data();
    return (
      data.owner === userId ||
      (data.memberIds ?? []).includes(userId) ||
      (data.members ?? []).some((m: TeamMember) => m.userId === userId)
    );
  } catch {
    // Non-members cannot read the team document at all.
    return false;
  }
};

/**
 * Accept a team invitation: marks it accepted and adds the user to the team
 * (legacy arrays + members/{uid}) in one atomic batch. The Firestore rules
 * re-check every condition (pending, not expired, role, not yet a member).
 */
export const acceptTeamInvitation = async (
  invitation: Invitation,
  userId: string,
): Promise<{ teamId: string; alreadyMember: boolean }> => {
  const teamId = invitation.teamId ?? invitation.targetId;
  if (!teamId) throw new Error("Invitation has no teamId");

  const invitationRef = doc(db, "invitations", invitation.id);
  const [invitationSnapshot, userSnapshot] = await Promise.all([
    getDoc(invitationRef),
    getDoc(doc(db, "users", userId)),
  ]);
  if (!invitationSnapshot.exists()) throw new Error("Invitation not found");

  const current = invitationSnapshot.data() as Invitation & {
    expiresAtMs?: number;
  };
  if (current.status !== "pending") {
    if (current.status === "accepted" && current.acceptedBy === userId) {
      return { teamId, alreadyMember: true };
    }
    if (current.status === "revoked") throw new Error("Invitation revoked");
    throw new Error("Invitation already processed");
  }
  const expiresMs =
    current.expiresAtMs ?? new Date(toDate(current.expiresAt)).getTime();
  if (expiresMs <= Date.now()) throw new Error("Invitation expired");

  const userData = userSnapshot.data() ?? {};
  if (
    current.invitedEmail &&
    String(userData.email || "").toLowerCase() !==
      current.invitedEmail.toLowerCase()
  ) {
    throw new Error("Invitation belongs to another account");
  }

  // Never consume a link for someone who is already inside the team.
  if (await isAlreadyTeamMember(teamId, userId)) {
    return { teamId, alreadyMember: true };
  }

  const role = TEAM_INVITE_ROLES.includes(current.defaultRole as TeamInviteRole)
    ? (current.defaultRole as TeamInviteRole)
    : "member";
  const joinedAt = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(doc(db, "teams", teamId), {
    members: arrayUnion({
      userId,
      role,
      joinedAt,
      invitedBy: current.invitedBy,
    }),
    memberIds: arrayUnion(userId),
    "stats.totalMembers": increment(1),
    lastProcessedInvitationId: invitation.id,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, "teams", teamId, "members", userId), {
    userId,
    name: userData.name || "",
    email: userData.email || "",
    photoURL: userData.photoURL || "",
    role,
    joinedAt,
    invitedBy: current.invitedBy,
    invitationId: invitation.id,
    xp: 0,
    streak: 0,
  });
  batch.update(invitationRef, {
    status: "accepted",
    acceptedAt: serverTimestamp(),
    acceptedBy: userId,
  });
  await batch.commit();

  const name = userData.name || "Un usuario";
  await logTeamActivity(teamId, {
    teamId,
    userId,
    userName: userData.name || "Usuario",
    userPhotoURL: userData.photoURL || "",
    action: "member_joined",
    entityType: "member",
    entityId: userId,
    entityName: userData.name || "Usuario",
    detail: `${name} se unió al equipo mediante un enlace de invitación`,
  });
  return { teamId, alreadyMember: false };
};

export const deleteInvitationsByList = async (
  listId: string,
): Promise<void> => {
  const q = query(invitationsCollection, where("listId", "==", listId));
  const snap = await getDocs(q);
  const batch = writeBatch(db);
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
};

// ============================================
// TEAMS
// ============================================

export const teamsCollection = collection(db, "teams");

export const createTeam = async (
  teamData: Omit<
    Team,
    "id" | "createdAt" | "updatedAt" | "members" | "stats" | "settings"
  > & { ownerId: string },
): Promise<string> => {
  const teamRef = doc(teamsCollection);
  const now = new Date().toISOString();

  // Ensure owner is in members list
  const ownerMember: TeamMember = {
    userId: teamData.ownerId,
    role: "owner",
    joinedAt: now,
  };

  const members = [ownerMember];
  const memberIds = [teamData.ownerId];

  // Initialize team with complete configuration
  const newTeam = {
    ...teamData,
    owner: teamData.ownerId,
    members,
    memberIds,
    settings: {
      allowInvites: true,
      allowMemberCreateLists: true,
    },
    stats: {
      totalTasks: 0,
      completedTasks: 0,
      totalMembers: 1,
      totalLists: 0,
    },
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(teamRef, {
    ...newTeam,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Also write owner to subcollection members/{userId}
  const ownerProfile = await getDoc(doc(db, "users", teamData.ownerId));
  const ownerData = ownerProfile.exists() ? ownerProfile.data() : {};
  const memberSubRef = doc(
    db,
    "teams",
    teamRef.id,
    "members",
    teamData.ownerId,
  );
  await setDoc(memberSubRef, {
    userId: teamData.ownerId,
    name: ownerData.name || "",
    email: ownerData.email || "",
    photoURL: ownerData.photoURL || "",
    role: "owner" as TeamRole,
    joinedAt: now,
    xp: 0,
    streak: 0,
  });

  debugLog("✅ Team created with full configuration:", teamRef.id);
  return teamRef.id;
};

// ============================================
// TEAM ACTIVITY
// ============================================

export type { TeamActivityEntry } from "@/types";
import type { TeamActivityEntry, TeamActivityAction } from "@/types";

/**
 * Log an entry to teams/{teamId}/activity.
 * Single entry point — replaces addTeamActivity.
 */
export const logTeamActivity = async (
  teamId: string,
  entry: Omit<TeamActivityEntry, "id" | "timestamp">,
): Promise<void> => {
  try {
    const ref = doc(collection(db, "teams", teamId, "activity"));
    await setDoc(ref, {
      ...stripUndefined(entry),
      teamId,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.error("[logTeamActivity] Failed:", err);
    // Non-fatal — never block the main operation
  }
};

/** @deprecated Use logTeamActivity instead */
export const addTeamActivity = logTeamActivity;

export const subscribeToTeamActivity = (
  teamId: string,
  callback: (entries: TeamActivityEntry[]) => void,
  limitCount = 40,
): Unsubscribe => {
  const q = query(
    collection(db, "teams", teamId, "activity"),
    orderBy("timestamp", "desc"),
    firestoreLimit(limitCount),
  );
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        timestamp: toDate(d.data().timestamp ?? d.data().createdAt),
      })) as TeamActivityEntry[];
      callback(entries);
    },
    (err) => {
      console.error("[subscribeToTeamActivity] Error:", err);
      callback([]);
    },
  );
};

export const getTeam = async (teamId: string): Promise<Team | null> => {
  const teamRef = doc(db, "teams", teamId);
  const snap = await getDoc(teamRef);
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    ...data,
    id: snap.id,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    members: data.members || [],
  } as Team;
};

export const updateTeam = async (
  teamId: string,
  updates: Partial<Team>,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const { id, createdAt, updatedAt, ...rest } = updates;
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest)) {
    cleaned[k] = v === undefined || v === "" ? deleteField() : v;
  }
  await updateDoc(teamRef, {
    ...cleaned,
    updatedAt: serverTimestamp(),
  });
};

export const deleteTeam = async (teamId: string): Promise<void> => {
  debugLog(`[deleteTeam] Starting deletion for team: ${teamId}`);

  const MAX_BATCH_SIZE = 450; // Stay under the 500 limit for safety

  // Helper to commit a batch and create a new one
  let currentBatch = writeBatch(db);
  let operationCount = 0;

  const commitIfNeeded = async () => {
    if (operationCount >= MAX_BATCH_SIZE) {
      debugLog(
        `[deleteTeam] Committing batch with ${operationCount} operations`,
      );
      await currentBatch.commit();
      currentBatch = writeBatch(db);
      operationCount = 0;
    }
  };

  try {
    // 1. Delete all lists for this team and their tasks
    const listsQuery = query(listsCollection, where("teamId", "==", teamId));
    const listsSnap = await getDocs(listsQuery);
    debugLog(`[deleteTeam] Found ${listsSnap.docs.length} lists to delete`);

    for (const listDoc of listsSnap.docs) {
      // Delete tasks for this list
      const tasksQuery = query(
        tasksCollection,
        where("listId", "==", listDoc.id),
      );
      const tasksSnap = await getDocs(tasksQuery);

      for (const taskDoc of tasksSnap.docs) {
        currentBatch.delete(taskDoc.ref);
        operationCount++;
        await commitIfNeeded();
      }

      // Delete comments for tasks in this list
      const commentsQuery = query(
        collection(db, "comments"),
        where("listId", "==", listDoc.id),
      );
      const commentsSnap = await getDocs(commentsQuery);
      for (const commentDoc of commentsSnap.docs) {
        currentBatch.delete(commentDoc.ref);
        operationCount++;
        await commitIfNeeded();
      }

      // Delete invitations for this list
      const invitesQuery = query(
        invitationsCollection,
        where("listId", "==", listDoc.id),
      );
      // Not fatal: invitations are only listable by whoever manages them.
      const invitesSnap = await getDocs(invitesQuery).catch(() => null);
      for (const inviteDoc of invitesSnap?.docs ?? []) {
        currentBatch.delete(inviteDoc.ref);
        operationCount++;
        await commitIfNeeded();
      }

      // Delete the list itself
      currentBatch.delete(listDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 2. Delete team invitations (by teamId)
    const teamInvitesQuery = query(
      invitationsCollection,
      where("teamId", "==", teamId),
    );
    const teamInvitesSnap = await getDocs(teamInvitesQuery).catch(() => null);
    for (const inviteDoc of teamInvitesSnap?.docs ?? []) {
      currentBatch.delete(inviteDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 3. Delete all activity entries for this team
    const activityQuery = query(collection(db, "teams", teamId, "activity"));
    const activitySnap = await getDocs(activityQuery);
    debugLog(
      `[deleteTeam] Found ${activitySnap.docs.length} activity entries to delete`,
    );
    for (const activityDoc of activitySnap.docs) {
      currentBatch.delete(activityDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 4. Delete all members subcollection docs
    const membersSubQuery = collection(db, "teams", teamId, "members");
    const membersSubSnap = await getDocs(membersSubQuery);
    debugLog(
      `[deleteTeam] Found ${membersSubSnap.docs.length} member docs to delete`,
    );
    for (const memberDoc of membersSubSnap.docs) {
      currentBatch.delete(memberDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 5. Delete all scores subcollection docs
    const scoresSubQuery = collection(db, "teams", teamId, "scores");
    const scoresSubSnap = await getDocs(scoresSubQuery);
    for (const scoreDoc of scoresSubSnap.docs) {
      currentBatch.delete(scoreDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 6. Delete all goals for this team
    const goalsQuery = query(goalsCollection, where("teamId", "==", teamId));
    const goalsSnap = await getDocs(goalsQuery);
    debugLog(`[deleteTeam] Found ${goalsSnap.docs.length} goals to delete`);
    for (const goalDoc of goalsSnap.docs) {
      currentBatch.delete(goalDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 7. Delete all achievements for this team
    const achievementsQuery = query(
      achievementsCollection,
      where("teamId", "==", teamId),
    );
    const achievementsSnap = await getDocs(achievementsQuery);
    debugLog(
      `[deleteTeam] Found ${achievementsSnap.docs.length} achievements to delete`,
    );
    for (const achievementDoc of achievementsSnap.docs) {
      currentBatch.delete(achievementDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 6. Delete notifications related to this team
    const notificationsQuery = query(
      notificationsCollection,
      where("teamId", "==", teamId),
    );
    const notificationsSnap = await getDocs(notificationsQuery);
    for (const notifDoc of notificationsSnap.docs) {
      currentBatch.delete(notifDoc.ref);
      operationCount++;
      await commitIfNeeded();
    }

    // 7. Finally, delete the team document itself
    const teamRef = doc(db, "teams", teamId);
    currentBatch.delete(teamRef);
    operationCount++;

    // Commit final batch
    if (operationCount > 0) {
      debugLog(
        `[deleteTeam] Committing final batch with ${operationCount} operations`,
      );
      await currentBatch.commit();
    }

    debugLog(`✅ Team deleted successfully: ${teamId}`);
  } catch (error) {
    console.error(`❌ [deleteTeam] Error deleting team ${teamId}:`, error);
    throw new Error(
      `Failed to delete team: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
};

export const addTeamMember = async (
  teamId: string,
  userId: string,
  role: TeamRole,
  invitedBy?: string,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const teamSnap = await getDoc(teamRef);
  if (!teamSnap.exists()) throw new Error("Team not found");

  const data = teamSnap.data();
  const members: TeamMember[] = data.members || [];
  const now = new Date().toISOString();

  if (members.some((m: TeamMember) => m.userId === userId)) return; // Already member

  const newMember: TeamMember = {
    userId,
    role,
    joinedAt: now,
    invitedBy,
  };

  members.push(newMember);
  const memberIds = members.map((m: TeamMember) => m.userId);

  // Fetch user profile to enrich subcollection doc
  const userProfile = await getDoc(doc(db, "users", userId));
  const userData = userProfile.exists() ? userProfile.data() : {};

  const batch = writeBatch(db);

  // 1. Update legacy arrays on team doc (keep for backward compat)
  batch.update(teamRef, {
    members,
    memberIds,
    "stats.totalMembers": members.length,
    updatedAt: serverTimestamp(),
  });

  // 2. Write to subcollection
  const memberSubRef = doc(db, "teams", teamId, "members", userId);
  batch.set(memberSubRef, {
    userId,
    name: userData.name || "",
    email: userData.email || "",
    photoURL: userData.photoURL || "",
    role,
    joinedAt: now,
    invitedBy: invitedBy || null,
    xp: 0,
    streak: 0,
  });

  await batch.commit();
};

export const removeTeamMember = async (
  teamId: string,
  userId: string,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const teamSnap = await getDoc(teamRef);
  if (!teamSnap.exists()) throw new Error("Team not found");

  const data = teamSnap.data();

  // Safety: never remove the owner
  if (data.owner === userId) throw new Error("Cannot remove the team owner");

  const members: TeamMember[] = (data.members || []).filter(
    (m: TeamMember) => m.userId !== userId,
  );
  const memberIds = members.map((m: TeamMember) => m.userId);

  const batch = writeBatch(db);

  // 1. Update legacy arrays
  batch.update(teamRef, {
    members,
    memberIds,
    "stats.totalMembers": members.length,
    updatedAt: serverTimestamp(),
  });

  // 2. Delete from subcollection
  const memberSubRef = doc(db, "teams", teamId, "members", userId);
  batch.delete(memberSubRef);

  await batch.commit();

  // 3. Drop the user from the team's lists so they stop seeing them.
  await removeUserFromTeamLists(teamId, userId);
};

/**
 * Removes a user from every list of a team they are a member of (lists they
 * own are kept). Best effort: a list that cannot be updated is skipped so the
 * team removal itself never fails because of it.
 */
const removeUserFromTeamLists = async (
  teamId: string,
  userId: string,
): Promise<void> => {
  // Single-field query (no composite index); team filtered client-side.
  const snap = await getDocs(
    query(listsCollection, where("memberIds", "array-contains", userId)),
  ).catch(() => null);
  if (!snap) return;
  await Promise.all(
    snap.docs
      .filter((d) => d.data().teamId === teamId && d.data().owner !== userId)
      .map((d) => {
        const members: ListMember[] = (d.data().members || []).filter(
          (m: ListMember) => m.userId !== userId,
        );
        return updateDoc(d.ref, {
          members,
          memberIds: members.map((m) => m.userId),
          updatedAt: serverTimestamp(),
        }).catch((error) =>
          console.error("[removeUserFromTeamLists] Skipped list", d.id, error),
        );
      }),
  );
};

/** The current user leaves a team they belong to (never its owner). */
export const leaveTeam = async (
  teamId: string,
  userId: string,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const teamSnap = await getDoc(teamRef);
  if (!teamSnap.exists()) throw new Error("Team not found");
  const data = teamSnap.data();
  if (data.owner === userId) throw new Error("The owner cannot leave the team");

  const members: TeamMember[] = (data.members || []).filter(
    (m: TeamMember) => m.userId !== userId,
  );
  const memberIds: string[] = (data.memberIds || []).filter(
    (id: string) => id !== userId,
  );

  const batch = writeBatch(db);
  batch.update(teamRef, {
    members,
    memberIds,
    "stats.totalMembers": memberIds.length,
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, "teams", teamId, "members", userId));
  await batch.commit();

  // After leaving the user is no longer a team viewer, so list rules let
  // them take themselves off the team's lists.
  await removeUserFromTeamLists(teamId, userId);
};

export const updateTeamMemberRole = async (
  teamId: string,
  userId: string,
  role: TeamRole,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const teamSnap = await getDoc(teamRef);
  if (!teamSnap.exists()) throw new Error("Team not found");

  const data = teamSnap.data();

  // Safety: owner role cannot be transferred via this function
  if (data.owner === userId && role !== "owner")
    throw new Error("Cannot change owner role");

  // Update legacy members array (backward compat)
  const members: TeamMember[] = (data.members || []).map((m: TeamMember) =>
    m.userId === userId ? { ...m, role } : m,
  );

  const batch = writeBatch(db);

  // 1. Update legacy array
  batch.update(teamRef, {
    members,
    updatedAt: serverTimestamp(),
  });

  // 2. Update ONLY subcollection — never iterates arrays
  const memberSubRef = doc(db, "teams", teamId, "members", userId);
  batch.update(memberSubRef, { role });

  await batch.commit();
};

/**
 * Transfers team ownership to an existing member. Only the current owner
 * can do it (enforced by the rules); the previous owner stays as admin.
 * Lists, tasks and reports keep their data and authors.
 */
export const transferTeamOwnership = async (
  teamId: string,
  currentOwnerId: string,
  newOwnerId: string,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const teamSnap = await getDoc(teamRef);
  if (!teamSnap.exists()) throw new Error("Team not found");
  const data = teamSnap.data();
  if (data.owner !== currentOwnerId) throw new Error("Solo el propietario puede transferir el equipo.");
  if (newOwnerId === currentOwnerId) return;
  if (!(data.memberIds ?? []).includes(newOwnerId)) {
    throw new Error("La persona debe ser miembro del equipo.");
  }
  const members: TeamMember[] = (data.members || []).map((m: TeamMember) =>
    m.userId === newOwnerId
      ? { ...m, role: "owner" }
      : m.userId === currentOwnerId
        ? { ...m, role: "admin" }
        : m,
  );
  const batch = writeBatch(db);
  batch.update(teamRef, { owner: newOwnerId, members, updatedAt: serverTimestamp() });
  batch.set(doc(db, "teams", teamId, "members", newOwnerId), { role: "owner" }, { merge: true });
  batch.set(doc(db, "teams", teamId, "members", currentOwnerId), { role: "admin" }, { merge: true });
  await batch.commit();
};

// ---- Subcollection helpers ----

export const subscribeToTeamMembers = (
  teamId: string,
  callback: (members: SubcollectionTeamMember[]) => void,
): Unsubscribe => {
  const q = collection(db, "teams", teamId, "members");
  return onSnapshot(
    q,
    (snap) => {
      const members = snap.docs.map((d) => ({
        ...d.data(),
        userId: d.id,
        joinedAt: toDate(d.data().joinedAt),
      })) as SubcollectionTeamMember[];
      callback(members);
    },
    (error) => {
      console.error("❌ Error in team members subscription:", error);
      callback([]);
    },
  );
};

export const getTeamMembersFromSubcollection = async (
  teamId: string,
): Promise<SubcollectionTeamMember[]> => {
  const snap = await getDocs(collection(db, "teams", teamId, "members"));
  return snap.docs.map((d) => ({
    ...d.data(),
    userId: d.id,
    joinedAt: toDate(d.data().joinedAt),
  })) as SubcollectionTeamMember[];
};

/**
 * One-time migration: copies legacy members[] entries that are still missing
 * from the subcollection teams/{teamId}/members/{userId}. Existing member docs
 * are never touched, so xp/streak/role stay intact. Only owners/admins can
 * write member docs, so callers should only run it for them.
 */
export const migrateTeamMembersToSubcollection = async (
  teamId: string,
): Promise<void> => {
  const teamRef = doc(db, "teams", teamId);
  const [teamSnap, subSnap] = await Promise.all([
    getDoc(teamRef),
    getDocs(collection(db, "teams", teamId, "members")),
  ]);
  if (!teamSnap.exists()) throw new Error("Team not found");

  const existing = new Set(subSnap.docs.map((d) => d.id));
  const members: TeamMember[] = (teamSnap.data().members || []).filter(
    (m: TeamMember) => m?.userId && !existing.has(m.userId),
  );
  if (members.length === 0) return;

  const profiles = await Promise.all(
    members.map((m) =>
      getDoc(doc(db, "users", m.userId)).catch(() => null),
    ),
  );

  const batch = writeBatch(db);
  members.forEach((m, i) => {
    const profile = profiles[i];
    const profileData = profile?.exists() ? profile.data() : {};
    batch.set(doc(db, "teams", teamId, "members", m.userId), {
      userId: m.userId,
      name: profileData?.name || "",
      email: profileData?.email || "",
      photoURL: profileData?.photoURL || "",
      role: m.role,
      joinedAt: m.joinedAt || new Date().toISOString(),
      invitedBy: m.invitedBy || null,
      xp: 0,
      streak: 0,
    });
  });

  await batch.commit();
  debugLog(`✅ Migrated ${members.length} members for team ${teamId}`);
};

export const subscribeToUserTeams = (
  userId: string,
  callback: (teams: Team[]) => void,
): Unsubscribe => {
  debugLog("👥 Setting up teams subscription for user:", userId);
  const q = query(
    teamsCollection,
    where("memberIds", "array-contains", userId),
  );

  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Teams snapshot received:", snap.docs.length);
      const seen = new Set<string>();
      const teams = snap.docs
        .map((teamDoc) => {
          const data = teamDoc.data();
          return {
            ...data,
            id: teamDoc.id,
            createdAt: toDate(data.createdAt),
            updatedAt: toDate(data.updatedAt),
            members: data.members || [],
          } as Team;
        })
        // Filter out legacy auto-created personal teams
        .filter((t) => !(t as Team & { isPersonal?: boolean }).isPersonal)
        .filter((t) => {
          if (seen.has(t.id)) return false;
          seen.add(t.id);
          return true;
        });
      debugLog("📦 Teams after filtering personal:", teams.length);
      callback(teams);
    },
    (error) => {
      console.error("❌ Error in teams subscription:", error);
      callback([]);
    },
  );
};

export const getUserTeams = async (userId: string): Promise<Team[]> => {
  const q = query(
    teamsCollection,
    where("memberIds", "array-contains", userId),
  );
  const snap = await getDocsFromServer(q);
  const seen = new Set<string>();
  return snap.docs
    .filter((teamDoc) => !teamDoc.data().isPersonal)
    .map((teamDoc) => {
      const data = teamDoc.data();
      return {
        ...data,
        id: teamDoc.id,
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
        members: data.members || [],
      } as Team;
    })
    .filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
};

// ============================================
// GOALS
// ============================================

export const goalsCollection = collection(db, "goals");

export const createGoal = async (
  goal: Omit<Goal, "id" | "createdAt">,
): Promise<string> => {
  const goalRef = doc(goalsCollection);
  await setDoc(goalRef, {
    ...goal,
    createdAt: serverTimestamp(),
  });
  return goalRef.id;
};

export const updateGoal = async (
  goalId: string,
  updates: Partial<Goal>,
): Promise<void> => {
  const goalRef = doc(db, "goals", goalId);
  const { id, createdAt, ...rest } = updates;
  await updateDoc(goalRef, rest);
};

export const subscribeToTeamGoals = (
  teamId: string,
  callback: (goals: Goal[]) => void,
): Unsubscribe => {
  debugLog("🎯 Setting up goals subscription for team:", teamId);
  const q = query(goalsCollection, where("teamId", "==", teamId));

  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Goals snapshot received:", snap.docs.length);
      const goals = snap.docs.map((doc) => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
        } as Goal;
      });
      callback(goals);
    },
    (error) => {
      console.error("❌ Error in goals subscription:", error);
      callback([]);
    },
  );
};

// ============================================
// ACHIEVEMENTS
// ============================================

export const achievementsCollection = collection(db, "achievements");

export const createAchievement = async (
  achievement: Omit<Achievement, "id" | "createdAt">,
): Promise<string> => {
  const achievementRef = doc(achievementsCollection);
  await setDoc(achievementRef, {
    ...achievement,
    createdAt: serverTimestamp(),
  });
  return achievementRef.id;
};

export const subscribeToUserAchievements = (
  userId: string,
  callback: (achievements: Achievement[]) => void,
): Unsubscribe => {
  debugLog("🏆 Setting up achievements subscription for user:", userId);
  const q = query(achievementsCollection, where("userId", "==", userId));

  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Achievements snapshot received:", snap.docs.length);
      const achievements = snap.docs.map((doc) => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
        } as Achievement;
      });
      achievements.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      callback(achievements);
    },
    (error) => {
      console.error("❌ Error in achievements subscription:", error);
      callback([]);
    },
  );
};

export const subscribeToTeamAchievements = (
  teamId: string,
  callback: (achievements: Achievement[]) => void,
): Unsubscribe => {
  debugLog("🏆 Setting up team achievements subscription:", teamId);
  const q = query(achievementsCollection, where("teamId", "==", teamId));

  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Team achievements snapshot received:", snap.docs.length);
      const achievements = snap.docs.map((doc) => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
        } as Achievement;
      });
      achievements.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      callback(achievements);
    },
    (error) => {
      console.error("❌ Error in team achievements subscription:", error);
      callback([]);
    },
  );
};

// ============================================
// BATCH OPERATIONS
// ============================================

/**
 * Accept an invitation using a Firestore transaction for atomicity.
 * This function:
 * 1. Verifies the list exists and user is not already a member
 * 2. Adds the user as a list member with the correct role
 * 3. If the list has a teamId, adds the user to the team
 * 4. Updates the list type to "shared"
 * 5. Deletes the invitation document
 * 6. All operations are atomic - either all succeed or all fail
 */
export const acceptInvitation = async (
  invitation: Invitation,
  userId: string,
): Promise<void> => {
  const listId = invitation.listId ?? invitation.targetId;
  if (!listId) throw new Error("Invitation has no listId");

  const invitationRef = doc(db, "invitations", invitation.id);
  const listRef = doc(db, "lists", listId);
  const snapshot = await getDoc(invitationRef);
  if (!snapshot.exists()) throw new Error("Invitation not found");
  // Lists are private: a non-member cannot read it yet (permission denied
  // = not a member). If it can be read, check for an existing membership.
  try {
    const listSnapshot = await getDoc(listRef);
    const listData = listSnapshot.data();
    if (
      listData?.memberIds?.includes(userId) ||
      listData?.members?.some((member: ListMember) => member.userId === userId)
    ) {
      throw new Error("already-member");
    }
  } catch (error) {
    if ((error as Error).message === "already-member") throw error;
    if ((error as { code?: string }).code !== "permission-denied") throw error;
  }

  const current = snapshot.data() as Invitation;
  if (current.status !== "pending") {
    if (current.status === "accepted" && current.acceptedBy === userId) return;
    throw new Error("Invitation already processed");
  }
  if (new Date(toDate(current.expiresAt)).getTime() <= Date.now()) {
    throw new Error("Invitation expired");
  }
  if (current.invitedEmail) {
    const userSnapshot = await getDoc(doc(db, "users", userId));
    const email = userSnapshot.data()?.email?.toLowerCase();
    if (!email || email !== current.invitedEmail.toLowerCase()) {
      throw new Error("Invitation belongs to another account");
    }
  }

  const joinedAt = new Date().toISOString();
  const batch = writeBatch(db);
  // Appends only this user (rules verify nothing else changes)
  batch.update(listRef, {
    members: arrayUnion({
      userId,
      role: (current.defaultRole as MemberRole) || "viewer",
      joinedAt,
    } satisfies ListMember),
    memberIds: arrayUnion(userId),
    type: "shared",
    lastProcessedInvitationId: invitation.id,
    updatedAt: serverTimestamp(),
  });

  // Joining a team list also joins its team — unless the user already
  // belongs to it (a duplicate entry would be rejected by the rules and
  // fail the whole acceptance).
  if (current.teamId && !(await isAlreadyTeamMember(current.teamId, userId))) {
    batch.update(doc(db, "teams", current.teamId), {
      members: arrayUnion({
        userId,
        role: "member",
        joinedAt,
        invitedBy: current.invitedBy,
      } satisfies TeamMember),
      memberIds: arrayUnion(userId),
      "stats.totalMembers": increment(1),
      lastProcessedInvitationId: invitation.id,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(invitationRef, {
    status: "accepted",
    acceptedAt: serverTimestamp(),
    acceptedBy: userId,
  });
  await batch.commit();
};

// ============================================
// NOTIFICATIONS
// ============================================

export const notificationsCollection = collection(db, "notifications");

export const createNotification = async (
  notification: Omit<Notification, "id" | "createdAt">,
): Promise<string> => {
  const ref = doc(notificationsCollection);
  await setDoc(ref, {
    ...notification,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const markNotificationRead = async (
  notificationId: string,
): Promise<void> => {
  await updateDoc(doc(db, "notifications", notificationId), { read: true });
};

export const markAllNotificationsRead = async (
  userId: string,
): Promise<void> => {
  const q = query(
    notificationsCollection,
    where("userId", "==", userId),
    where("read", "==", false),
  );
  const snap = await getDocs(q);
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
  await batch.commit();
};

export const deleteNotification = async (
  notificationId: string,
): Promise<void> => {
  await deleteDoc(doc(db, "notifications", notificationId));
};

// ============================================
// COMMENTS
// ============================================

export const addComment = async (
  comment: Omit<TaskComment, "id" | "createdAt">,
): Promise<string> => {
  const ref = doc(collection(db, "comments"));
  await setDoc(ref, {
    ...stripUndefined(comment),
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const updateComment = async (
  commentId: string,
  content: string,
  editedBy?: string,
): Promise<void> => {
  await updateDoc(doc(db, "comments", commentId), {
    content,
    editedAt: serverTimestamp(),
    ...(editedBy && { editedBy }),
  });
};

export const deleteComment = async (commentId: string): Promise<void> => {
  await deleteDoc(doc(db, "comments", commentId));
};

export const subscribeToTaskComments = (
  taskId: string,
  callback: (comments: TaskComment[]) => void,
): Unsubscribe => {
  debugLog("💬 Setting up comments subscription for task:", taskId);
  const q = query(collection(db, "comments"), where("taskId", "==", taskId));
  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Comments snapshot received:", snap.docs.length);
      const comments = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        createdAt: toDate(d.data().createdAt),
        editedAt: d.data().editedAt ? toDate(d.data().editedAt) : undefined,
      })) as TaskComment[];
      comments.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );
      callback(comments);
    },
    (error) => {
      console.error("❌ Error in comments subscription:", error);
      callback([]);
    },
  );
};

// ============================================
// CLIENTS
// ============================================

export const createClient = async (
  client: Omit<Client, "id" | "createdAt" | "updatedAt">,
): Promise<string> => {
  const ref = doc(collection(db, "clients"));
  await setDoc(ref, {
    ...stripUndefined(client),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
};

export const updateClient = async (
  clientId: string,
  updates: Partial<Omit<Client, "id" | "createdAt">>,
): Promise<void> => {
  await updateDoc(doc(db, "clients", clientId), {
    ...stripUndefined(updates),
    updatedAt: serverTimestamp(),
  });
};

export const deleteClient = async (clientId: string): Promise<void> => {
  await deleteDoc(doc(db, "clients", clientId));
};

export const subscribeToUserClients = (
  userId: string,
  callback: (clients: Client[]) => void,
): Unsubscribe => {
  debugLog("👤 Setting up clients subscription for user:", userId);
  const q = query(collection(db, "clients"), where("ownerId", "==", userId));
  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Clients snapshot received:", snap.docs.length);
      const clients = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        createdAt: toDate(d.data().createdAt),
        updatedAt: toDate(d.data().updatedAt),
      })) as Client[];
      clients.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      callback(clients);
    },
    (error) => {
      console.error("❌ Error in clients subscription:", error);
      callback([]);
    },
  );
};

export const subscribeToNotifications = (
  userId: string,
  callback: (notifications: Notification[]) => void,
): Unsubscribe => {
  debugLog("🔔 Setting up notifications subscription for user:", userId);
  // Cap the listener: users accumulate notifications forever otherwise.
  // The (userId, createdAt desc) composite index already exists.
  const q = query(
    notificationsCollection,
    where("userId", "==", userId),
    orderBy("createdAt", "desc"),
    firestoreLimit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      debugLog("📦 Notifications snapshot received:", snap.docs.length);
      const notifications = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          createdAt: toDate(data.createdAt),
        } as Notification;
      });
      notifications.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      callback(notifications);
    },
    (error) => {
      console.error("❌ Error in notifications subscription:", error);
      callback([]);
    },
  );
};

// ============================================
// BACKGROUND IMAGES LIBRARY
// ============================================

export const backgroundImagesCollection = collection(db, "backgroundImages");

/** Subscribe to all background images, sorted by category then date */
export const subscribeToBackgrounds = (
  callback: (images: BackgroundImage[]) => void,
): Unsubscribe => {
  return onSnapshot(
    query(backgroundImagesCollection, orderBy("createdAt", "desc")),
    (snap) => {
      const images = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          createdAt:
            typeof data.createdAt === "string"
              ? data.createdAt
              : toDate(data.createdAt),
        } as BackgroundImage;
      });
      callback(images);
    },
    (error) => {
      console.error("❌ Error loading background images:", error);
      callback([]);
    },
  );
};

/** Add a background image entry to Firestore */
export const addBackgroundImage = async (
  image: Omit<BackgroundImage, "id" | "createdAt">,
): Promise<BackgroundImage> => {
  const ref = doc(backgroundImagesCollection);
  const now = new Date().toISOString();
  const data: Omit<BackgroundImage, "id"> = {
    ...stripUndefined(image as Record<string, unknown>),
    createdAt: now,
  } as Omit<BackgroundImage, "id">;
  await setDoc(ref, data);
  return { ...data, id: ref.id };
};

/** Update a background image entry in Firestore */
export const updateBackgroundImage = async (
  id: string,
  updates: Partial<Omit<BackgroundImage, "id" | "createdAt">>,
): Promise<void> => {
  const ref = doc(backgroundImagesCollection, id);
  await updateDoc(ref, { ...updates, updatedAt: new Date().toISOString() });
};

/** Delete a background image entry from Firestore */
export const deleteBackgroundImageDoc = async (id: string): Promise<void> => {
  await deleteDoc(doc(backgroundImagesCollection, id));
};

// ============================================
// BACKGROUND IMAGE CATEGORIES
// ============================================

export const bgCategoriesCollection = collection(db, "bgCategories");

/** Subscribe to all background image categories, sorted by order */
export const subscribeToBgCategories = (
  callback: (categories: import("@/types").BgCategoryConfig[]) => void,
): Unsubscribe => {
  return onSnapshot(
    query(bgCategoriesCollection, orderBy("order", "asc")),
    (snap) => {
      const categories = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          createdAt:
            typeof data.createdAt === "string"
              ? data.createdAt
              : toDate(data.createdAt),
          updatedAt: data.updatedAt
            ? typeof data.updatedAt === "string"
              ? data.updatedAt
              : toDate(data.updatedAt)
            : undefined,
        } as import("@/types").BgCategoryConfig;
      });
      callback(categories);
    },
    (error) => {
      console.error("❌ Error loading background categories:", error);
      callback([]);
    },
  );
};

/** Add a new background image category */
export const addBgCategory = async (
  category: Omit<
    import("@/types").BgCategoryConfig,
    "id" | "createdAt" | "updatedAt"
  >,
): Promise<import("@/types").BgCategoryConfig> => {
  const ref = doc(bgCategoriesCollection);
  const now = new Date().toISOString();
  const data = { ...category, createdAt: now, updatedAt: now };
  await setDoc(ref, data);
  return { ...data, id: ref.id };
};

/** Update a background image category */
export const updateBgCategory = async (
  id: string,
  updates: Partial<
    Omit<import("@/types").BgCategoryConfig, "id" | "createdAt">
  >,
): Promise<void> => {
  const ref = doc(bgCategoriesCollection, id);
  await updateDoc(ref, { ...updates, updatedAt: new Date().toISOString() });
};

/** Delete a background image category */
export const deleteBgCategory = async (id: string): Promise<void> => {
  await deleteDoc(doc(bgCategoriesCollection, id));
};

/** Reorder categories by updating their order field */
export const reorderBgCategories = async (
  orderedIds: string[],
): Promise<void> => {
  const batch = writeBatch(db);
  orderedIds.forEach((id, index) => {
    const ref = doc(bgCategoriesCollection, id);
    batch.update(ref, { order: index, updatedAt: new Date().toISOString() });
  });
  await batch.commit();
};

/** Reorder background images within a category by updating their order field */
export const reorderBackgroundImages = async (
  orderedImages: { id: string; order: number }[],
): Promise<void> => {
  const batch = writeBatch(db);
  orderedImages.forEach((img) => {
    const ref = doc(backgroundImagesCollection, img.id);
    batch.update(ref, { order: img.order });
  });
  await batch.commit();
};

/** Rename category field on all images that belong to oldName → newName */
export const renameCategoryOnImages = async (
  oldName: string,
  newName: string,
): Promise<void> => {
  const q = query(backgroundImagesCollection, where("category", "==", oldName));
  const snap = await getDocsFromServer(q);
  if (snap.empty) return;
  const now = new Date().toISOString();
  // Firestore batch limit is 500 ops
  const chunks: (typeof snap.docs)[] = [];
  for (let i = 0; i < snap.docs.length; i += 499) {
    chunks.push(snap.docs.slice(i, i + 499));
  }
  for (const chunk of chunks) {
    const b = writeBatch(db);
    chunk.forEach((d) => {
      b.update(d.ref, { category: newName, updatedAt: now });
    });
    await b.commit();
  }
};

/** Move all images of a given category to another category */
export const moveImagesToCategoryBatch = async (
  fromCategory: string,
  toCategory: string,
): Promise<void> => {
  await renameCategoryOnImages(fromCategory, toCategory);
};

/** Delete all images in a category */
export const deleteImagesByCategory = async (
  categoryName: string,
): Promise<void> => {
  const q = query(
    backgroundImagesCollection,
    where("category", "==", categoryName),
  );
  const snap = await getDocsFromServer(q);
  if (snap.empty) return;
  const chunks: (typeof snap.docs)[] = [];
  for (let i = 0; i < snap.docs.length; i += 499) {
    chunks.push(snap.docs.slice(i, i + 499));
  }
  for (const chunk of chunks) {
    const b = writeBatch(db);
    chunk.forEach((d) => b.delete(d.ref));
    await b.commit();
  }
};

// ============================================
// ÍTEM 8 — TEAM SCORES subcollection
// teams/{teamId}/scores/{userId}
// ============================================

export const upsertTeamScore = async (
  teamId: string,
  userId: string,
  delta: Partial<
    Pick<
      TeamScore,
      | "xpTotal"
      | "xpWeek"
      | "xpMonth"
      | "tasksCompleted"
      | "tasksCreated"
      | "commentsAdded"
      | "streak"
      | "level"
      | "rankPosition"
    >
  >,
): Promise<void> => {
  const ref = doc(db, "teams", teamId, "scores", userId);
  await setDoc(
    ref,
    {
      userId,
      ...delta,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
};

export const subscribeToTeamScores = (
  teamId: string,
  callback: (scores: TeamScore[]) => void,
): Unsubscribe => {
  const q = query(
    collection(db, "teams", teamId, "scores"),
    orderBy("xpTotal", "desc"),
  );
  return onSnapshot(
    q,
    (snap) => {
      const scores = snap.docs.map((d) => ({
        ...d.data(),
        userId: d.id,
        updatedAt: toDate(d.data().updatedAt),
      })) as TeamScore[];
      callback(scores);
    },
    () => callback([]),
  );
};

export const getTeamScores = async (teamId: string): Promise<TeamScore[]> => {
  const snap = await getDocs(
    query(
      collection(db, "teams", teamId, "scores"),
      orderBy("xpTotal", "desc"),
    ),
  );
  return snap.docs.map((d) => ({
    ...d.data(),
    userId: d.id,
    updatedAt: toDate(d.data().updatedAt),
  })) as TeamScore[];
};

// ============================================
// ÍTEM 9 — /backgrounds collection
// ============================================

export const sharedBackgroundsCollection = collection(db, "backgrounds");

export const subscribeToSharedBackgrounds = (
  callback: (backgrounds: Background[]) => void,
): Unsubscribe => {
  return onSnapshot(
    query(sharedBackgroundsCollection, orderBy("createdAt", "desc")),
    (snap) => {
      const bgs = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        createdAt: toDate(d.data().createdAt),
      })) as Background[];
      callback(bgs);
    },
    () => callback([]),
  );
};

export const createSharedBackground = async (
  bg: Omit<Background, "id" | "createdAt">,
): Promise<string> => {
  const ref = doc(sharedBackgroundsCollection);
  await setDoc(ref, { ...bg, createdAt: serverTimestamp() });
  return ref.id;
};

export const deleteSharedBackground = async (bgId: string): Promise<void> => {
  await deleteDoc(doc(sharedBackgroundsCollection, bgId));
};

// ============================================
// ÍTEM 10 — tasks/{taskId}/history & comments
// ============================================

// ---- Task History subcollection ----

export const addTaskHistoryEntry = async (
  taskId: string,
  entry: Omit<TaskHistoryEntry, "id">,
): Promise<void> => {
  const ref = doc(collection(db, "tasks", taskId, "history"));
  await setDoc(ref, {
    ...stripUndefined(entry),
    createdAt: serverTimestamp(),
  });
};

export const subscribeToTaskHistory = (
  taskId: string,
  callback: (entries: TaskHistoryEntry[]) => void,
): Unsubscribe => {
  const q = query(
    collection(db, "tasks", taskId, "history"),
    orderBy("createdAt", "desc"),
    firestoreLimit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        createdAt: toDate(d.data().createdAt),
      })) as unknown as TaskHistoryEntry[];
      callback(entries);
    },
    () => callback([]),
  );
};

// ---- Task Comments subcollection (additive alongside /comments) ----

export const addTaskCommentSubcollection = async (
  taskId: string,
  comment: Omit<TaskComment, "id" | "createdAt" | "updatedAt">,
): Promise<string> => {
  const ref = doc(collection(db, "tasks", taskId, "comments"));
  const now = serverTimestamp();
  await setDoc(ref, {
    ...comment,
    taskId,
    createdAt: now,
    updatedAt: now,
    isEdited: false,
  });
  return ref.id;
};

export const updateTaskCommentSubcollection = async (
  taskId: string,
  commentId: string,
  text: string,
): Promise<void> => {
  await updateDoc(doc(db, "tasks", taskId, "comments", commentId), {
    text,
    isEdited: true,
    updatedAt: serverTimestamp(),
  });
};

export const deleteTaskCommentSubcollection = async (
  taskId: string,
  commentId: string,
): Promise<void> => {
  await deleteDoc(doc(db, "tasks", taskId, "comments", commentId));
};

export const subscribeToTaskCommentsSubcollection = (
  taskId: string,
  callback: (comments: TaskComment[]) => void,
): Unsubscribe => {
  const q = query(
    collection(db, "tasks", taskId, "comments"),
    orderBy("createdAt", "asc"),
  );
  return onSnapshot(
    q,
    (snap) => {
      const comments = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        createdAt: toDate(d.data().createdAt),
        updatedAt: toDate(d.data().updatedAt),
      })) as unknown as TaskComment[];
      callback(comments);
    },
    () => callback([]),
  );
};

// ---- Task Attachments subcollection ----

export const addTaskAttachment = async (
  taskId: string,
  attachment: Omit<TaskAttachment, "id" | "createdAt">,
): Promise<string> => {
  const ref = doc(collection(db, "tasks", taskId, "attachments"));
  await setDoc(ref, {
    ...stripUndefined(attachment),
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

/**
 * Step 1 of an upload: create the metadata doc with status "uploading".
 * Firestore rules check full task permissions here; Storage rules then only
 * need this one document (they may read at most two per request).
 */
export const reserveTaskAttachment = async (
  taskId: string,
  data: Pick<TaskAttachment, "name" | "type" | "size" | "category" | "uploadedBy" | "uploadedByName">,
): Promise<string> => {
  const ref = doc(collection(db, "tasks", taskId, "attachments"));
  await setDoc(ref, {
    ...stripUndefined({ ...data, taskId }),
    url: "",
    storagePath: "",
    status: "uploading",
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

/** Step 3 of an upload: store the final URLs and mark it complete. */
export const completeTaskAttachment = async (
  taskId: string,
  attachmentId: string,
  data: Partial<
    Pick<
      TaskAttachment,
      | "url"
      | "storagePath"
      | "thumbUrl"
      | "thumbStoragePath"
      | "previewUrl"
      | "previewStoragePath"
      | "type"
      | "category"
    >
  >,
): Promise<void> => {
  await updateDoc(doc(db, "tasks", taskId, "attachments", attachmentId), {
    ...stripUndefined(data),
    status: "complete",
  });
};

const isVisibleAttachment = (a: { status?: string; url?: string }) =>
  a.status !== "uploading" && !!a.url;

/** Marks an attachment for deletion by `uid` (lets Storage rules allow the
 * object delete for anyone who can edit the task, not only the uploader). */
export const markTaskAttachmentDeleting = async (
  taskId: string,
  attachmentId: string,
  uid: string,
): Promise<void> => {
  await updateDoc(doc(db, "tasks", taskId, "attachments", attachmentId), {
    status: "deleting",
    deletedBy: uid,
  });
};

export const deleteTaskAttachmentMetadata = async (
  taskId: string,
  attachmentId: string,
): Promise<void> => {
  await deleteDoc(doc(db, "tasks", taskId, "attachments", attachmentId));
};

/** One-time read of all attachments of a task (oldest first). */
export const getTaskAttachments = async (
  taskId: string,
): Promise<TaskAttachment[]> => {
  const snap = await getDocs(
    query(collection(db, "tasks", taskId, "attachments"), orderBy("createdAt", "asc")),
  );
  return (snap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
    createdAt: toDate(d.data().createdAt),
  })) as unknown as TaskAttachment[]).filter(isVisibleAttachment);
};

/**
 * Recompute the denormalised attachment summary stored on the task document
 * (count + first three previews). Cards read it instead of opening one
 * real-time listener per task. Self-healing: always derived from the
 * attachments subcollection.
 */
export const refreshTaskAttachmentSummary = async (
  taskId: string,
): Promise<{ count: number; previews: TaskAttachmentPreview[] }> => {
  const all = await getTaskAttachments(taskId);
  const previews: TaskAttachmentPreview[] = all.slice(0, 3).map((a) =>
    stripUndefined({
      id: a.id,
      name: a.name,
      type: a.type,
      category: a.category,
      url: a.url,
      thumbUrl: a.thumbUrl,
    }) as TaskAttachmentPreview,
  );
  await updateDoc(doc(db, "tasks", taskId), {
    attachmentCount: all.length,
    attachmentPreviews: previews,
  });
  return { count: all.length, previews };
};

export const subscribeToTaskAttachments = (
  taskId: string,
  callback: (attachments: TaskAttachment[]) => void,
): Unsubscribe => {
  const q = query(
    collection(db, "tasks", taskId, "attachments"),
    orderBy("createdAt", "desc"),
  );
  return onSnapshot(
    q,
    (snap) => {
      const attachments = (snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        createdAt: toDate(d.data().createdAt),
      })) as unknown as TaskAttachment[]).filter(isVisibleAttachment);
      callback(attachments);
    },
    () => callback([]),
  );
};

// ============================================
// ÍTEM 11 — Technician Reports
// ============================================

export const reportsCollection = collection(db, "reports");

export const createTechnicianReport = async (
  report: Omit<TechnicianReport, "id" | "createdAt">,
): Promise<string> => {
  const reportRef = doc(reportsCollection);
  const cleanReport = stripUndefined(report);
  await setDoc(reportRef, {
    ...cleanReport,
    createdAt: serverTimestamp(),
  });
  return reportRef.id;
};

export const updateTechnicianReport = async (
  reportId: string,
  updates: Partial<TechnicianReport>,
): Promise<void> => {
  const reportRef = doc(db, "reports", reportId);
  const { id, createdAt, ...rest } = updates;
  const cleanUpdates = stripUndefined(rest) as Record<string, unknown>;
  await updateDoc(reportRef, withTimestamps(cleanUpdates));
};

/** Read the report straight from the server to confirm it was persisted. */
export const verifyTechnicianReportSaved = async (
  reportId: string,
): Promise<{ exists: boolean; evidenceCount: number; status?: string }> => {
  const snap = await getDocFromServer(doc(db, "reports", reportId));
  if (!snap.exists()) return { exists: false, evidenceCount: 0 };
  const data = snap.data();
  return {
    exists: true,
    evidenceCount: Array.isArray(data.evidences) ? data.evidences.length : 0,
    status: data.submissionStatus,
  };
};

export const deleteTechnicianReport = async (
  reportId: string,
): Promise<void> => {
  await deleteDoc(doc(db, "reports", reportId));
};

export const getTechnicianReport = async (
  reportId: string,
): Promise<TechnicianReport | null> => {
  const docRef = doc(db, "reports", reportId);
  const docSnap = await getDoc(docRef);
  if (!docSnap.exists()) return null;
  const data = docSnap.data();
  return {
    ...data,
    id: docSnap.id,
    createdAt: toDate(data.createdAt),
    updatedAt: data.updatedAt ? toDate(data.updatedAt) : undefined,
  } as TechnicianReport;
};

export const subscribeToMyReports = (
  userId: string,
  callback: (reports: TechnicianReport[]) => void,
): Unsubscribe => {
  const q = query(
    reportsCollection,
    where("createdBy", "==", userId),
    orderBy("createdAt", "desc"),
    firestoreLimit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const reports = snap.docs.map((doc) => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
          updatedAt: data.updatedAt ? toDate(data.updatedAt) : undefined,
        } as TechnicianReport;
      });
      callback(reports);
    },
    (error) => {
      console.error("[subscribeToMyReports] Error:", error);
      callback([]);
    },
  );
};

export const subscribeToAllReports = (
  teamId: string,
  callback: (reports: TechnicianReport[]) => void,
): Unsubscribe => {
  const q = query(
    reportsCollection,
    where("teamId", "==", teamId),
    orderBy("createdAt", "desc"),
    firestoreLimit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      const reports = snap.docs.map((doc) => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
          updatedAt: data.updatedAt ? toDate(data.updatedAt) : undefined,
        } as TechnicianReport;
      });
      callback(reports);
    },
    (error) => {
      console.error("[subscribeToAllReports] Error:", error);
      callback([]);
    },
  );
};

export const subscribeToReportsByTask = (
  taskId: string,
  callback: (reports: TechnicianReport[]) => void,
): Unsubscribe => {
  const q = query(
    reportsCollection,
    where("linkedTaskId", "==", taskId),
    orderBy("createdAt", "desc"),
    firestoreLimit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const reports = snap.docs.map((doc) => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          createdAt: toDate(data.createdAt),
          updatedAt: data.updatedAt ? toDate(data.updatedAt) : undefined,
        } as TechnicianReport;
      });
      callback(reports);
    },
    (error) => {
      console.error("[subscribeToReportsByTask] Error:", error);
      callback([]);
    },
  );
};
