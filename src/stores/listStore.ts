"use client";

import { create } from "zustand";
import {
  subscribeToUserLists,
  subscribeToListsOfTeams,
  getUserLists as getUserListsFromDb,
  createList as createListInDb,
  updateList as updateListInDb,
  deleteList as deleteListInDb,
  addListMember,
  removeListMember,
  updateMemberRole,
  setCustomName,
  reorderLists as reorderListsInDb,
} from "@/lib/firestore";
import { canCreateMoreLists } from "@/lib/permissions";
import { PLAN_FEATURES } from "@/types";
import type { TaskList, ListMember, MemberRole, ListType, Plan } from "@/types";
import { Unsubscribe } from "firebase/firestore";
import { debugLog } from "@/lib/utils";
import { useAuthStore } from "./authStore";

interface ListState {
  lists: TaskList[];
  activeListId: string | null;
  isLoading: boolean;
  unsubscribe: Unsubscribe | null;
  setActiveList: (id: string | null) => void;
  getList: (id: string) => TaskList | undefined;
  getUserLists: (userId: string) => TaskList[];
  getListsWithoutTeam: (userId: string) => TaskList[];
  getSharedLists: (userId: string) => TaskList[];
  createList: (
    name: string,
    owner: string,
    type: ListType,
    description?: string,
    teamId?: string,
    appearance?: { color?: string; icon?: string },
  ) => Promise<TaskList>;
  updateList: (
    id: string,
    updates: Partial<
      Pick<
        TaskList,
        "name" | "description" | "teamId" | "color" | "icon" | "backgroundImage"
      >
    >,
  ) => Promise<void>;
  deleteList: (id: string) => Promise<void>;
  addMember: (
    listId: string,
    userId: string,
    role: MemberRole,
  ) => Promise<void>;
  removeMember: (listId: string, userId: string) => Promise<void>;
  updateMemberRole: (
    listId: string,
    userId: string,
    role: MemberRole,
  ) => Promise<void>;
  setCustomName: (
    listId: string,
    userId: string,
    customName: string,
  ) => Promise<void>;
  getDisplayName: (listId: string, userId: string, fallback: string) => string;
  isMember: (listId: string, userId: string) => boolean;
  subscribeToLists: (userId: string) => void;
  /** Also load every list of these teams (the user's teams). */
  syncTeamLists: (teamIds: string[]) => void;
  unsubscribeFromLists: () => void;
  refreshLists: (userId: string) => Promise<void>;
  reorderLists: (orderedIds: string[]) => Promise<void>;
}

// Two live sources merged into `lists`: lists where the user is a member
// (memberIds) and every list of the user's teams (team members are not in a
// team list's memberIds). Deduplicated by id; member copy wins.
let memberLists: TaskList[] = [];
let teamLists: TaskList[] = [];
let teamListsUnsub: Unsubscribe | null = null;
let teamListsKey = "";
let memberListsLoaded = false;

type StoreGet = () => ListState;
type StoreSet = (partial: Partial<ListState>) => void;

function commitLists(get: StoreGet, set: StoreSet) {
  const byId = new Map<string, TaskList>();
  teamLists.forEach((l) => byId.set(l.id, l));
  memberLists.forEach((l) => byId.set(l.id, l));
  const incoming = [...byId.values()];
  // Structural sharing: keep the previous object for lists whose data did
  // not change, so components keyed on them don't re-render on every
  // snapshot (metadata/cache → server confirmations fire several times).
  const prev = get().lists;
  const prevById = new Map(prev.map((l) => [l.id, l]));
  let changed = incoming.length !== prev.length;
  const lists = incoming.map((list, i) => {
    const old = prevById.get(list.id);
    if (old && JSON.stringify(old) === JSON.stringify(list)) {
      if (prev[i] !== old) changed = true;
      return old;
    }
    changed = true;
    return list;
  });
  if (!memberListsLoaded) {
    if (changed) set({ lists });
    return;
  }
  if (changed || get().isLoading) set({ lists, isLoading: false });
}

export const useListStore = create<ListState>((set, get) => ({
  lists: [],
  activeListId: null,
  isLoading: false,
  unsubscribe: null,

  setActiveList: (id) => set({ activeListId: id }),

  getList: (id) => get().lists.find((l) => l.id === id),

  // The store only holds lists the user can open (member lists + lists of
  // their teams), so nothing is filtered out by the members array.
  getUserLists: () => get().lists,

  getListsWithoutTeam: () => get().lists.filter((l) => !l.teamId),

  getSharedLists: (userId) =>
    get().lists.filter(
      (l) => l.type === "shared" && l.members.some((m) => m.userId === userId),
    ),

  createList: async (name, owner, type, description, teamId, appearance) => {
    const newListData: Omit<TaskList, "id" | "createdAt"> = {
      name,
      owner,
      type,
      description: description || "",
      teamId: teamId || undefined,
      ...(appearance?.color ? { color: appearance.color } : {}),
      ...(appearance?.icon ? { icon: appearance.icon } : {}),
      members: [
        {
          userId: owner,
          role: "owner" as MemberRole,
          joinedAt: new Date().toISOString(),
        },
      ] as ListMember[],
      customNames: {},
    };

    const id = await createListInDb(newListData);

    const newList: TaskList = {
      id,
      ...newListData,
      createdAt: new Date().toISOString(),
    };

    return newList;
  },

  updateList: async (id, updates) => {
    const previous = get().lists.find((list) => list.id === id);
    // Optimistic update — reflect immediately, Firestore snapshot will confirm
    set((state) => ({
      lists: state.lists.map((l) => (l.id === id ? { ...l, ...updates } : l)),
    }));
    try {
      await updateListInDb(id, updates);
    } catch (error) {
      if (previous) {
        set((state) => ({
          lists: state.lists.map((list) => (list.id === id ? previous : list)),
        }));
      }
      throw error;
    }
  },

  deleteList: async (id) => {
    await deleteListInDb(id);
    set((state) => ({
      lists: state.lists.filter((l) => l.id !== id),
      activeListId: state.activeListId === id ? null : state.activeListId,
    }));
  },

  addMember: async (listId, userId, role) => {
    await addListMember(listId, userId, role);
  },

  removeMember: async (listId, userId) => {
    await removeListMember(listId, userId);
  },

  updateMemberRole: async (listId, userId, role) => {
    await updateMemberRole(listId, userId, role);
  },

  setCustomName: async (listId, userId, customName) => {
    await setCustomName(listId, userId, customName);
  },

  getDisplayName: (listId, userId, fallback) => {
    const list = get().lists.find((l) => l.id === listId);
    return list?.customNames?.[userId] || fallback;
  },

  isMember: (listId, userId) => {
    const list = get().lists.find((l) => l.id === listId);
    return list?.members.some((m) => m.userId === userId) ?? false;
  },

  subscribeToLists: (userId) => {
    // Unsubscribe from existing listener
    get().unsubscribe?.();
    memberLists = [];
    memberListsLoaded = false;
    set({ isLoading: true });

    const unsubscribe = subscribeToUserLists(userId, (incoming) => {
      memberLists = incoming;
      memberListsLoaded = true;
      commitLists(get, set);
    });

    set({ unsubscribe });
  },

  syncTeamLists: (teamIds) => {
    const key = [...new Set(teamIds)].sort().join(",");
    if (key === teamListsKey) return;
    teamListsKey = key;
    teamListsUnsub?.();
    teamListsUnsub = null;
    teamLists = [];
    if (!key) {
      commitLists(get, set);
      return;
    }
    teamListsUnsub = subscribeToListsOfTeams(key.split(","), (incoming) => {
      teamLists = incoming;
      commitLists(get, set);
    });
  },

  unsubscribeFromLists: () => {
    get().unsubscribe?.();
    teamListsUnsub?.();
    teamListsUnsub = null;
    teamListsKey = "";
    memberLists = [];
    memberListsLoaded = false;
    teamLists = [];
    set({ unsubscribe: null, lists: [] });
  },

  reorderLists: async (orderedIds) => {
    // Optimistic update: reorder local state immediately
    set((state) => {
      const listMap = new Map(state.lists.map((l) => [l.id, l]));
      const reordered = orderedIds
        .map((id, index) => {
          const l = listMap.get(id);
          return l ? { ...l, order: index * 1000 } : null;
        })
        .filter(Boolean) as typeof state.lists;
      // Keep any lists not in orderedIds at the end
      const rest = state.lists.filter((l) => !orderedIds.includes(l.id));
      return { lists: [...reordered, ...rest] };
    });
    // Persist only lists the user is a member of; a team list created by
    // someone else may be read-only for them and would fail the batch.
    const own = new Set(memberLists.map((l) => l.id));
    const updates = orderedIds
      .map((id, index) => ({ id, order: index * 1000 }))
      .filter((u) => own.has(u.id));
    if (updates.length) await reorderListsInDb(updates);
  },

  refreshLists: async (userId) => {
    debugLog("[listStore] Refreshing lists for user:", userId);
    set({ isLoading: true });
    try {
      const lists = await getUserListsFromDb(userId);
      debugLog("[listStore] Refreshed lists:", lists.length);
      memberLists = lists;
      memberListsLoaded = true;
      commitLists(get, set); // keeps the team lists
    } catch (error) {
      console.error("[listStore] Error refreshing lists:", error);
      set({ isLoading: false });
      throw error;
    }
  },
}));
