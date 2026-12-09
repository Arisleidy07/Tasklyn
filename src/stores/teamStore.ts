// ============================================
// TASKLYN — Team Store
// Real-time team state management
// ============================================

import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { debugLog } from "@/lib/utils";
import type { Team, TeamRole, Goal, Achievement } from "@/types";
import {
  type SubcollectionTeamMember,
  createTeam,
  updateTeam,
  deleteTeam,
  addTeamMember,
  removeTeamMember,
  leaveTeam,
  transferTeamOwnership,
  updateTeamMemberRole,
  subscribeToUserTeams,
  subscribeToTeamMembers,
  migrateTeamMembersToSubcollection,
  getUserTeams,
  createGoal,
  updateGoal,
  subscribeToTeamGoals,
  createAchievement,
  subscribeToUserAchievements,
  subscribeToTeamAchievements,
} from "@/lib/firestore";

interface TeamState {
  // Teams
  teams: Team[];
  /** True once the first teams snapshot arrived (distinguishes "loading" from "empty"). */
  teamsReady: boolean;
  currentTeam: Team | null;
  loading: boolean;
  error: string | null;

  // Subcollection members: teamId -> SubcollectionTeamMember[]
  teamMembers: Record<string, SubcollectionTeamMember[]>;
  teamMembersLoading: Record<string, boolean>;

  // Goals
  goals: Goal[];
  goalsLoading: boolean;

  // Achievements
  achievements: Achievement[];
  achievementsLoading: boolean;

  // Actions
  subscribeToTeams: (userId: string) => void;
  unsubscribeFromTeams: () => void;
  refreshTeams: (userId: string) => Promise<void>;
  subscribeToMembersForTeam: (teamId: string) => void;
  unsubscribeFromMembersForTeam: (teamId: string) => void;
  migrateMembers: (teamId: string) => Promise<void>;
  createTeam: (
    team: Omit<
      Team,
      "id" | "createdAt" | "updatedAt" | "members" | "stats" | "settings"
    >,
    ownerId: string,
  ) => Promise<string>;
  updateTeam: (teamId: string, updates: Partial<Team>) => Promise<void>;
  deleteTeam: (teamId: string) => Promise<void>;
  setCurrentTeam: (team: Team | null) => void;
  addTeamMember: (
    teamId: string,
    userId: string,
    role: TeamRole,
    invitedBy?: string,
  ) => Promise<void>;
  removeTeamMember: (teamId: string, userId: string) => Promise<void>;
  leaveTeam: (teamId: string, userId: string) => Promise<void>;
  transferOwnership: (teamId: string, currentOwnerId: string, newOwnerId: string) => Promise<void>;
  updateTeamMemberRole: (
    teamId: string,
    userId: string,
    role: TeamRole,
  ) => Promise<void>;

  // Goal actions
  subscribeToGoals: (teamId: string) => void;
  unsubscribeFromGoals: () => void;
  createGoal: (goal: Omit<Goal, "id" | "createdAt">) => Promise<string>;
  updateGoal: (goalId: string, updates: Partial<Goal>) => Promise<void>;

  // Achievement actions
  subscribeToAchievements: (userId: string) => void;
  subscribeToTeamAchievements: (teamId: string) => void;
  unsubscribeFromAchievements: () => void;
  createAchievement: (
    achievement: Omit<Achievement, "id" | "createdAt">,
  ) => Promise<string>;

  // Utility
  getTeamById: (teamId: string) => Team | null;
  getTeamMembers: (teamId: string) => SubcollectionTeamMember[];
  getUserRoleInTeam: (
    teamId: string,
    userId: string,
  ) => TeamRole | null;
  isTeamOwner: (teamId: string, userId: string) => boolean;
  isTeamAdmin: (teamId: string, userId: string) => boolean;
  isTeamMember: (teamId: string, userId: string) => boolean;
}

let teamsUnsubscribe: (() => void) | null = null;
let goalsUnsubscribe: (() => void) | null = null;
let achievementsUnsubscribe: (() => void) | null = null;
const membersUnsubscribes: Record<string, () => void> = {};

export const useTeamStore = create<TeamState>()(
  devtools(
    (set, get) => ({
      // Initial state
      teams: [],
      teamsReady: false,
      currentTeam: null,
      loading: false,
      error: null,
      teamMembers: {},
      teamMembersLoading: {},
      goals: [],
      goalsLoading: false,
      achievements: [],
      achievementsLoading: false,

      // Teams subscription
      subscribeToTeams: (userId: string) => {
        debugLog("👥 Subscribing to teams for user:", userId);
        set({ loading: true, error: null });

        teamsUnsubscribe?.(); // Cleanup previous subscription

        teamsUnsubscribe = subscribeToUserTeams(userId, (rawTeams) => {
          debugLog("📦 Teams received:", rawTeams.length);
          // Filter out any legacy auto-created personal/default teams
          const noPersonal = rawTeams.filter(
            (t) => !(t as Team & { isPersonal?: boolean }).isPersonal,
          );
          // Final dedup safety net
          const seen = new Set<string>();
          const teams = noPersonal.filter((t) => {
            if (seen.has(t.id)) return false;
            seen.add(t.id);
            return true;
          });
          set({ teams, teamsReady: true, loading: false });
        });
      },

      unsubscribeFromTeams: () => {
        teamsUnsubscribe?.();
        teamsUnsubscribe = null;
        // Also unsubscribe from all member subscriptions
        Object.values(membersUnsubscribes).forEach((unsub) => unsub());
        Object.keys(membersUnsubscribes).forEach(
          (k) => delete membersUnsubscribes[k],
        );
        set({
          teams: [],
          teamsReady: false,
          currentTeam: null,
          loading: false,
          teamMembers: {},
          teamMembersLoading: {},
        });
      },

      subscribeToMembersForTeam: (teamId: string) => {
        if (membersUnsubscribes[teamId]) return; // Already subscribed
        set((state) => ({
          teamMembersLoading: { ...state.teamMembersLoading, [teamId]: true },
        }));
        membersUnsubscribes[teamId] = subscribeToTeamMembers(
          teamId,
          (members) => {
            set((state) => ({
              teamMembers: { ...state.teamMembers, [teamId]: members },
              teamMembersLoading: {
                ...state.teamMembersLoading,
                [teamId]: false,
              },
            }));
          },
        );
      },

      unsubscribeFromMembersForTeam: (teamId: string) => {
        membersUnsubscribes[teamId]?.();
        delete membersUnsubscribes[teamId];
        set((state) => {
          const next = { ...state.teamMembers };
          delete next[teamId];
          return { teamMembers: next };
        });
      },

      migrateMembers: async (teamId: string) => {
        try {
          await migrateTeamMembersToSubcollection(teamId);
          debugLog("✅ Migration complete for team:", teamId);
        } catch (error) {
          console.error("Migration failed:", error);
          throw error;
        }
      },

      refreshTeams: async (userId: string) => {
        set({ loading: true, error: null });
        try {
          const teams = await getUserTeams(userId);
          set({ teams, teamsReady: true, loading: false });
        } catch (error) {
          console.error("Failed to refresh teams:", error);
          set({ error: (error as Error).message, loading: false });
        }
      },

      createTeam: async (teamData, ownerId: string) => {
        try {
          // The live teams subscription picks the new team up on its own
          // (local writes are reflected immediately), so no extra server read.
          const teamId = await createTeam({ ...teamData, ownerId });
          debugLog("✅ Team created:", teamId);
          return teamId;
        } catch (error) {
          console.error("Failed to create team:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      updateTeam: async (teamId: string, updates: Partial<Team>) => {
        try {
          await updateTeam(teamId, updates);
          debugLog("✅ Team updated:", teamId);
        } catch (error) {
          console.error("Failed to update team:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      deleteTeam: async (teamId: string) => {
        try {
          await deleteTeam(teamId);
          // Remove team from local state
          const currentTeams = get().teams;
          set({
            teams: currentTeams.filter((t) => t.id !== teamId),
            currentTeam:
              get().currentTeam?.id === teamId ? null : get().currentTeam,
          });
          debugLog("✅ Team deleted:", teamId);
        } catch (error) {
          console.error("Failed to delete team:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      setCurrentTeam: (team: Team | null) => {
        set({ currentTeam: team });
      },

      addTeamMember: async (
        teamId: string,
        userId: string,
        role: TeamRole,
        invitedBy?: string,
      ) => {
        try {
          await addTeamMember(teamId, userId, role, invitedBy);
          debugLog("✅ Team member added:", userId);
        } catch (error) {
          console.error("Failed to add team member:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      removeTeamMember: async (teamId: string, userId: string) => {
        try {
          await removeTeamMember(teamId, userId);
          debugLog("✅ Team member removed:", userId);
        } catch (error) {
          console.error("Failed to remove team member:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      leaveTeam: async (teamId: string, userId: string) => {
        await leaveTeam(teamId, userId);
        // Drop it locally right away; the subscription confirms it.
        set((state) => ({
          teams: state.teams.filter((t) => t.id !== teamId),
          currentTeam:
            state.currentTeam?.id === teamId ? null : state.currentTeam,
        }));
      },

      transferOwnership: async (teamId, currentOwnerId, newOwnerId) => {
        await transferTeamOwnership(teamId, currentOwnerId, newOwnerId);
      },

      updateTeamMemberRole: async (
        teamId: string,
        userId: string,
        role: TeamRole,
      ) => {
        try {
          await updateTeamMemberRole(teamId, userId, role);
          debugLog("✅ Team member role updated:", userId, role);
        } catch (error) {
          console.error("Failed to update team member role:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      // Goals subscription
      subscribeToGoals: (teamId: string) => {
        debugLog("🎯 Subscribing to goals for team:", teamId);
        set({ goalsLoading: true });

        goalsUnsubscribe?.(); // Cleanup previous subscription

        goalsUnsubscribe = subscribeToTeamGoals(teamId, (goals) => {
          debugLog("📦 Goals received:", goals.length);
          set({ goals, goalsLoading: false });
        });
      },

      unsubscribeFromGoals: () => {
        goalsUnsubscribe?.();
        goalsUnsubscribe = null;
        set({ goals: [], goalsLoading: false });
      },

      createGoal: async (goalData) => {
        try {
          const goalId = await createGoal(goalData);
          debugLog("✅ Goal created:", goalId);
          return goalId;
        } catch (error) {
          console.error("Failed to create goal:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      updateGoal: async (goalId: string, updates: Partial<Goal>) => {
        try {
          await updateGoal(goalId, updates);
          debugLog("✅ Goal updated:", goalId);
        } catch (error) {
          console.error("Failed to update goal:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      // Achievements subscription
      subscribeToAchievements: (userId: string) => {
        debugLog("🏆 Subscribing to achievements for user:", userId);
        set({ achievementsLoading: true });

        achievementsUnsubscribe?.(); // Cleanup previous subscription

        achievementsUnsubscribe = subscribeToUserAchievements(
          userId,
          (achievements) => {
            debugLog("📦 Achievements received:", achievements.length);
            set({ achievements, achievementsLoading: false });
          },
        );
      },

      subscribeToTeamAchievements: (teamId: string) => {
        debugLog("🏆 Subscribing to team achievements:", teamId);
        set({ achievementsLoading: true });

        achievementsUnsubscribe?.(); // Cleanup previous subscription

        achievementsUnsubscribe = subscribeToTeamAchievements(
          teamId,
          (achievements) => {
            debugLog("📦 Team achievements received:", achievements.length);
            set({ achievements, achievementsLoading: false });
          },
        );
      },

      unsubscribeFromAchievements: () => {
        achievementsUnsubscribe?.();
        achievementsUnsubscribe = null;
        set({ achievements: [], achievementsLoading: false });
      },

      createAchievement: async (achievementData) => {
        try {
          const achievementId = await createAchievement(achievementData);
          debugLog("✅ Achievement created:", achievementId);
          return achievementId;
        } catch (error) {
          console.error("Failed to create achievement:", error);
          set({ error: (error as Error).message });
          throw error;
        }
      },

      // Utility methods
      getTeamById: (teamId: string) => {
        const { teams } = get();
        return teams.find((team) => team.id === teamId) || null;
      },

      getTeamMembers: (teamId: string) => {
        return get().teamMembers[teamId] || [];
      },

      getUserRoleInTeam: (teamId: string, userId: string) => {
        // Primary: subcollection (real-time, authoritative)
        const subcollectionMembers = get().teamMembers[teamId];
        if (subcollectionMembers) {
          const m = subcollectionMembers.find((m) => m.userId === userId);
          if (m) return m.role;
        }
        // Fallback: legacy members array (during migration)
        const team = get().getTeamById(teamId);
        if (!team) return null;
        const member = team.members.find((m) => m.userId === userId);
        return member?.role || null;
      },

      isTeamOwner: (teamId: string, userId: string) => {
        // Also check the team.owner field directly (most reliable)
        const team = get().getTeamById(teamId);
        if (team && team.owner === userId) return true;
        return get().getUserRoleInTeam(teamId, userId) === "owner";
      },

      isTeamAdmin: (teamId: string, userId: string) => {
        const role = get().getUserRoleInTeam(teamId, userId);
        return role === "owner" || role === "admin";
      },

      isTeamMember: (teamId: string, userId: string) => {
        return get().getUserRoleInTeam(teamId, userId) !== null;
      },
    }),
    { name: "team-store" },
  ),
);
