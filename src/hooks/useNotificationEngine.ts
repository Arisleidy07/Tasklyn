"use client";

import { useEffect, useRef } from "react";
import { useAuthStore } from "@/stores/authStore";
import { useNotificationStore } from "@/stores/notificationStore";
import {
  requestNotificationPermission,
  registerForegroundHandler,
  registerServiceWorker,
  showInAppNotification,
} from "@/lib/notifications";
import { notifyReminder, notifyDueSoon } from "@/lib/notify";
import { useTaskStore } from "@/stores/taskStore";
import { useTeamStore } from "@/stores/teamStore";
import { updateTask } from "@/lib/firestore";
import { db } from "@/lib/firebase";
import { arrayUnion, doc, updateDoc } from "firebase/firestore";

/**
 * Global notification engine.
 * Mount once in the app layout.
 * - Registers FCM foreground handler
 * - Checks for due reminders periodically
 * - Checks for upcoming due dates
 */
export function useNotificationEngine() {
  // Depend on the id only: the profile object changes on every user-doc
  // snapshot and must not re-run subscriptions or FCM registration.
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const subscribe = useNotificationStore((s) => s.subscribe);
  const unsubscribe = useNotificationStore((s) => s.unsubscribe);
  const hasTasks = useTaskStore((s) => s.tasks.length > 0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dueSoonNotifiedRef = useRef<Set<string>>(new Set());
  const dueNowNotifiedRef = useRef<Set<string>>(new Set());

  // Subscribe to user notifications on mount
  useEffect(() => {
    if (!userId) return;
    subscribe(userId);
    return () => unsubscribe();
  }, [userId, subscribe, unsubscribe]);

  // Register service worker & FCM on mount
  // Deferred until the browser is idle so FCM never competes with first paint.
  useEffect(() => {
    if (!userId) return;
    let unsubscribe: (() => void) | undefined;
    const run = () => {
      void registerServiceWorker();
      unsubscribe = registerForegroundHandler((payload) => {
        if (payload.title && payload.body) {
          showInAppNotification(payload.title, payload.body);
        }
      });
      if (
        typeof Notification === "undefined" ||
        Notification.permission === "denied"
      ) {
        return;
      }
      void requestNotificationPermission()
        .then(async (token) => {
          if (!token) return;
          // Skip the write when this device's token is already stored.
          const known = (
            useAuthStore.getState().user as { notificationTokens?: unknown } | null
          )?.notificationTokens;
          if (Array.isArray(known) && known.includes(token)) return;
          await updateDoc(doc(db, "users", userId), {
            notificationTokens: arrayUnion(token),
          });
        })
        .catch((error) => {
          console.error(
            "No se pudo registrar este dispositivo para notificaciones:",
            error,
          );
        });
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleId = w.requestIdleCallback
      ? w.requestIdleCallback(run, { timeout: 4000 })
      : window.setTimeout(run, 2500);
    return () => {
      if (w.cancelIdleCallback) w.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
      unsubscribe?.();
    };
  }, [userId]);

  // Periodic check for reminders and due dates
  // Reads the latest tasks from the store at check time instead of re-running
  // (and re-scanning every task) on each snapshot.
  useEffect(() => {
    if (!userId || !hasTasks) return;

    const checkRemindersAndDueDates = () => {
      const now = new Date();
      const tasks = useTaskStore.getState().tasks;

      tasks.forEach((task) => {
        if (task.status === "completed") return;

        // Check reminders
        if (task.reminders) {
          task.reminders.forEach((reminder) => {
            if (reminder.sent) return;
            const reminderTime = new Date(reminder.at);
            if (reminderTime <= now) {
              // Resolve recipients: explicit members > whole team > self
              let recipientIds: string[] = [];
              if (
                reminder.recipientType === "members" &&
                reminder.recipientIds?.length
              ) {
                recipientIds = reminder.recipientIds;
              } else if (reminder.recipientType === "team" && task.teamId) {
                recipientIds = (
                  useTeamStore.getState().getTeamMembers(task.teamId) || []
                )
                  .map((m) => m.userId)
                  .filter(Boolean);
              }
              if (recipientIds.length === 0) recipientIds = [userId];
              recipientIds.forEach((uid) => {
                if (uid) void notifyReminder(uid, task.title, task.id, task.listId);
              });
              const updatedReminders = task.reminders?.map((r) =>
                r.id === reminder.id ? { ...r, sent: true } : r,
              );
              if (updatedReminders) {
                void updateTask(task.id, { reminders: updatedReminders });
              }
            }
          });
        }

        // Check due dates (notify 24h before and at due time)
        if (task.dueDate) {
          const due = new Date(
            task.dueTime
              ? `${task.dueDate}T${task.dueTime}`
              : `${task.dueDate}T23:59:59`,
          );
          const diffMs = due.getTime() - now.getTime();
          const diffHours = diffMs / (1000 * 60 * 60);

          // 24h antes (ventana de 10 minutos para evitar disparos múltiples por desfases)
          if (
            diffHours <= 24 &&
            diffHours > 24 - 10 / 60 &&
            !dueSoonNotifiedRef.current.has(task.id)
          ) {
            notifyDueSoon(
              userId,
              task.title,
              task.dueTime ? `${task.dueDate} · ${task.dueTime}` : task.dueDate,
              task.id,
              task.listId,
            );
            dueSoonNotifiedRef.current.add(task.id);
          }

          // Exactamente en el vencimiento (ventana de 10 minutos)
          if (
            diffHours <= 0 &&
            diffHours > -10 / 60 &&
            !dueNowNotifiedRef.current.has(task.id)
          ) {
            notifyDueSoon(userId, task.title, "Ahora", task.id, task.listId);
            dueNowNotifiedRef.current.add(task.id);
          }
        }
      });
    };

    // First check once the UI has settled, then every minute.
    const first = window.setTimeout(checkRemindersAndDueDates, 3000);
    intervalRef.current = setInterval(checkRemindersAndDueDates, 60 * 1000);

    return () => {
      window.clearTimeout(first);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [userId, hasTasks]);
}
