// ============================================
// TASKLYN — Report → linked task navigation
// ============================================

import type { TechnicianReport } from "@/types";
import { getTaskSummary } from "./firestore";
import { showToast } from "@/stores/toastStore";

interface PushRouter {
  push: (href: string) => void;
}

/**
 * Open the task linked to a technician report.
 * Resolves the task's list from Firestore (the cached listId on the report
 * can be missing or stale), verifies the task still exists, then deep-links
 * to /lists/:listId?task=:taskId which opens the task's full view.
 */
export const openLinkedReportTask = async (
  report: TechnicianReport,
  router: PushRouter,
): Promise<void> => {
  const taskId = report.linkedTaskId;
  if (!taskId) return;

  const summary = await getTaskSummary(taskId);
  if (!summary) {
    showToast({
      variant: "error",
      message:
        "La tarea vinculada fue eliminada o ya no está disponible para tu cuenta.",
    });
    return;
  }

  const listId = summary.listId || report.linkedTaskListId;
  if (!listId) {
    showToast({
      variant: "error",
      message: "No se pudo determinar la lista de la tarea vinculada.",
    });
    return;
  }

  if (summary.status === "archived") {
    showToast({
      variant: "info",
      message: "La tarea está archivada. Se abrirá la lista donde puedes consultarla.",
    });
  }

  router.push(`/lists/${listId}?task=${taskId}`);
};
