"use client";

import { useShallow } from "zustand/react/shallow";
import React, { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import { useAuthStore } from "@/stores/authStore";
import { useTaskStore } from "@/stores/taskStore";
import { useTeamStore } from "@/stores/teamStore";
import { useListStore } from "@/stores/listStore";
import Header from "@/components/layout/Header";
import Button from "@/components/ui/Button";
import { TaskCalendar } from "@/components/calendar/TaskCalendar";
import Modal from "@/components/ui/Modal";
import {
  Calendar as CalendarIcon,
  Plus,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ListTodo,
  Tag,
  ArrowRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format, parseISO, isSameDay, isToday, isPast } from "date-fns";
import { es } from "date-fns/locale";
import type { Task } from "@/types";
import { useRouter } from "next/navigation";

export default function CalendarPage() {
  const user = useAuthStore((s) => s.user);
  const tasks = useTaskStore((s) => s.tasks);
  const { currentTeam } = useTeamStore(
    useShallow((s) => ({ currentTeam: s.currentTeam })),
  );
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [view, setView] = useState<"month" | "week" | "day">("month");
  const [selectedFilter, setSelectedFilter] = useState<
    "all" | "pending" | "completed" | "overdue"
  >("all");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const router = useRouter();
  const { lists } = useListStore(
    useShallow((s) => ({ lists: s.lists })),
  );

  // Get tasks with due dates
  const tasksWithDates = useMemo(
    () => tasks.filter((task) => task.dueDate && task.status !== "archived"),
    [tasks],
  );
  // dueDate is a calendar day ("YYYY-MM-DD"): a task due today is not overdue.
  const todayISO = format(new Date(), "yyyy-MM-dd");
  const isOverdue = (t: Task) =>
    !!t.dueDate && t.dueDate.slice(0, 10) < todayISO && t.status !== "completed";

  // Apply filters
  const filteredTasks = useMemo(() => {
    const now = new Date();
    switch (selectedFilter) {
      case "pending":
        return tasksWithDates.filter((t) => t.status === "pending");
      case "completed":
        return tasksWithDates.filter((t) => t.status === "completed");
      case "overdue":
        return tasksWithDates.filter(isOverdue);
      default:
        return tasksWithDates;
    }
  }, [tasksWithDates, selectedFilter]);

  const stats = {
    total: filteredTasks.length,
    pending: filteredTasks.filter((t) => t.status === "pending").length,
    completed: filteredTasks.filter((t) => t.status === "completed").length,
    overdue: filteredTasks.filter(isOverdue).length,
  };

  const handleTaskClick = (task: Task) => {
    setSelectedTask(task);
    setIsTaskModalOpen(true);
  };

  const getListName = (listId: string) => {
    const list = lists.find((l) => l.id === listId);
    return list?.name || "Lista";
  };

  if (!user) return null;

  return (
    <>
      <Header
        title="Calendario"
        description={
          currentTeam
            ? `Tareas del equipo ${currentTeam.name}`
            : "Todas tus tareas organizadas por fecha"
        }
        showMenuButton={true}
        actions={
          <Button
            icon={<Plus size={16} />}
            onClick={() => router.push("/dashboard?section=lists&view=todas")}
          >
            <span className="hidden sm:inline">Nueva tarea</span>
          </Button>
        }
      />

      <div className="p-3 sm:p-4 md:p-8 space-y-6 max-w-[1400px] mx-auto">
        {/* Stats (real values for the current filter) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Con fecha", value: stats.total, icon: CalendarIcon, color: "var(--accent)", bg: "var(--accent-soft)" },
            { label: "Pendientes", value: stats.pending, icon: Clock, color: "var(--text-warning)", bg: "var(--bg-warning)" },
            { label: "Completadas", value: stats.completed, icon: CheckCircle2, color: "var(--text-success)", bg: "var(--bg-success)" },
            {
              label: "Vencidas",
              value: stats.overdue,
              icon: AlertTriangle,
              color: stats.overdue ? "var(--text-error)" : "var(--text-tertiary)",
              bg: stats.overdue ? "var(--bg-error)" : "var(--bg-secondary)",
            },
          ].map((k) => (
            <div key={k.label} className="tl-card p-4 flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: k.bg, color: k.color }}>
                <k.icon size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-[22px] font-semibold leading-none tabular-nums" style={{ color: "var(--text-primary)" }}>
                  {k.value}
                </p>
                <p className="text-[12px] mt-1 truncate" style={{ color: "var(--text-secondary)" }}>
                  {k.label}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Calendar */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="tl-card p-3 sm:p-6"
        >
          <TaskCalendar
            tasks={filteredTasks}
            onTaskClick={handleTaskClick}
            className="bg-transparent shadow-none"
          />
        </motion.div>

        {/* Legend */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 text-sm"
          style={{ color: "var(--text-secondary)" }}
        >
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-green-500" />
            <span>Completada</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-yellow-500" />
            <span>Pendiente</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500" />
            <span>Vencida</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-orange-500" />
            <span>Alta prioridad</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-blue-500" />
            <span>Normal</span>
          </div>
        </motion.div>
      </div>

      {/* Task Detail Modal */}
      <Modal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        title="Detalle de Tarea"
        size="md"
      >
        {selectedTask && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5",
                  selectedTask.status === "completed"
                    ? "bg-green-500"
                    : "border-2",
                )}
                style={
                  selectedTask.status !== "completed"
                    ? { borderColor: "var(--border-color)" }
                    : {}
                }
              >
                {selectedTask.status === "completed" && (
                  <CheckCircle2
                    size={14}
                    style={{ color: "var(--text-on-accent)" }}
                  />
                )}
              </div>
              <div>
                <h3
                  className={cn(
                    "font-medium text-lg",
                    selectedTask.status === "completed" ? "line-through" : "",
                  )}
                >
                  {selectedTask.title}
                </h3>
                {selectedTask.description && (
                  <p
                    className="mt-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {selectedTask.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedTask.dueDate && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs",
                    isOverdue(selectedTask)
                      ? "text-red-700"
                      : isToday(parseISO(selectedTask.dueDate))
                        ? "text-blue-700"
                        : "",
                  )}
                >
                  <CalendarIcon size={12} />
                  {format(parseISO(selectedTask.dueDate), "d MMMM yyyy", {
                    locale: es,
                  })}
                  {selectedTask.dueTime && ` · ${selectedTask.dueTime}`}
                </span>
              )}

              <span
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  color: "var(--text-secondary)",
                }}
              >
                <ListTodo size={12} />
                {getListName(selectedTask.listId)}
              </span>

              {selectedTask.priority && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs",
                    selectedTask.priority === "urgent"
                      ? "text-red-700"
                      : selectedTask.priority === "high"
                        ? "text-orange-700"
                        : selectedTask.priority === "medium"
                          ? "text-yellow-700"
                          : "text-green-700",
                  )}
                >
                  <Tag size={12} />
                  {selectedTask.priority === "urgent"
                    ? "Urgente"
                    : selectedTask.priority === "high"
                      ? "Alta"
                      : selectedTask.priority === "medium"
                        ? "Media"
                        : "Baja"}
                </span>
              )}
            </div>

            <div
              className="pt-4 border-t"
              style={{ borderColor: "var(--border-color)" }}
            >
              <Button
                onClick={() => {
                  setIsTaskModalOpen(false);
                  router.push(`/lists/${selectedTask.listId}`);
                }}
                className="w-full"
                icon={<ArrowRight size={16} />}
              >
                Ver en lista
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
