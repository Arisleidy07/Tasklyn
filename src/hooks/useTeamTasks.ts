"use client";

import { useEffect, useMemo, useState } from "react";
import {
  subscribeToTeamListIds,
  subscribeToTasksForLists,
} from "@/lib/firestore";
import type { Task } from "@/types";

const EMPTY_LIST_TEAM: Map<string, string> = new Map();

/**
 * Real-time tasks of every list that belongs to the given teams, read
 * straight from Firestore (not only the lists shared with the viewer).
 * Each task is tagged with its team through `listTeam`.
 */
export function useTeamTasks(teamIds: string[]) {
  const teamKey = [...new Set(teamIds.filter(Boolean))].sort().join(",");
  // Results are stored with the key they belong to, so a change of teams
  // or lists reads as "loading" without resetting state inside effects.
  const [lists, setLists] = useState<{
    key: string;
    listTeam: Map<string, string>;
  } | null>(null);
  const [taskState, setTaskState] = useState<{
    key: string;
    tasks: Task[];
  } | null>(null);

  useEffect(() => {
    const ids = teamKey ? teamKey.split(",") : [];
    return subscribeToTeamListIds(ids, (listTeam) =>
      setLists({ key: teamKey, listTeam }),
    );
  }, [teamKey]);

  const listTeam = lists?.key === teamKey ? lists.listTeam : null;
  const listKey = listTeam ? [...listTeam.keys()].sort().join(",") : null;

  useEffect(() => {
    if (listKey === null) return;
    const ids = listKey ? listKey.split(",") : [];
    return subscribeToTasksForLists(ids, (tasks) =>
      setTaskState({ key: listKey, tasks }),
    );
  }, [listKey]);

  const tasks =
    listKey !== null && taskState?.key === listKey ? taskState.tasks : null;

  const teamTasks = useMemo(
    () =>
      (tasks ?? [])
        .filter((task) => !task.isDeleted)
        .map((task) => ({
          ...task,
          teamId: listTeam?.get(task.listId) ?? task.teamId,
        })),
    [tasks, listTeam],
  );

  return {
    tasks: teamTasks,
    listTeam: listTeam ?? EMPTY_LIST_TEAM,
    loading: listTeam === null || tasks === null,
  };
}
