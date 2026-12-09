"use client";

import AttachmentViewer, {
  type ViewerItem,
} from "@/components/attachments/AttachmentViewer";
import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import {
  Task,
  MemberRole,
  TaskHistoryEntry,
  TaskAttachment,
  TaskReminder,
} from "@/types";
import { useTaskStore } from "@/stores/taskStore";
import { useAuthStore } from "@/stores/authStore";
import { canEditTask, canDeleteTask, canArchiveTask } from "@/lib/permissions";
import FilePickerButtons from "@/components/attachments/FilePickerButtons";
import UploadErrorDialog, { type UploadFailure } from "@/components/ui/UploadErrorDialog";
import {
  UploadController,
  isUploadCancelled,
  runUploadQueue,
} from "@/lib/storage";
import PendingFilesGrid, {
  pendingFileId,
  revokeObjectUrlFor,
  type PendingFileItem,
} from "@/components/attachments/PendingFilesGrid";
import ConfirmDeleteDialog from "@/components/ui/ConfirmDeleteDialog";
import TaskComments from "./TaskComments";
import ReminderPicker from "./pickers/ReminderPicker";
import DueDatePicker from "./pickers/DueDatePicker";
import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";
import { useUserProfiles } from "@/hooks/useUserProfiles";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { timeAgo } from "@/lib/utils";
import { subscribeToTaskHistory } from "@/lib/firestore";
import {
  resolveTaskLocation,
  normalizeMapsUrl,
  isMapsUrl,
  isInvalidMapsInput,
} from "@/lib/location";
import {
  X,
  Trash2,
  Archive,
  Phone,
  MapPin,
  Check,
  FileText,
  CalendarDays,
  Clock,
  Bell,
  User,
  MessageSquare,
  History,
  Copy,
  ExternalLink,
  MessageCircle,
  ChevronDown,
  Plus,
  AlertCircle,
  Paperclip,
  Download,
  Loader2,
  Link as LinkIcon,
  MoreHorizontal,
  ClipboardList,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useReportStore } from "@/stores/reportStore";

interface TaskDetailPanelProps {
  task: Task | null;
  isOpen: boolean;
  onClose: () => void;
  role: MemberRole | null;
  memberNames: Record<string, string>;
  listMembers?: Array<{ userId: string; role: string }>;
}

function formatPhoneForWhatsApp(phone: string): string {
  return phone.replace(/\D/g, "");
}

const REPORT_RESULT_LABELS: Record<string, string> = {
  TERMINADO: "Terminado",
  PENDIENTE: "Pendiente",
  NO_SE_PUDO_REALIZAR: "No se pudo realizar",
  OTROS: "Otros",
};

const REPORT_RESULT_COLORS: Record<string, string> = {
  TERMINADO: "#16a34a",
  PENDIENTE: "#d97706",
  NO_SE_PUDO_REALIZAR: "#dc2626",
  OTROS: "#6b7280",
};

function formatReportServiceDate(d?: string): string {
  if (!d) return "—";
  const [y, m, day] = d.split("-").map(Number);
  if (!y || !m || !day) return d;
  return new Date(y, m - 1, day).toLocaleDateString("es-DO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function copyToClipboard(text: string, showToast: (msg: string) => void) {
  navigator.clipboard.writeText(text).then(() => showToast("Copiado"));
}

function formatHistoryAction(action: TaskHistoryEntry["action"]): {
  label: string;
  showDiff: boolean;
} {
  switch (action) {
    case "title_changed":
      return { label: "cambió el título", showDiff: true };
    case "description_changed":
      return { label: "cambió la descripción", showDiff: true };
    case "location_changed":
      return { label: "cambió la ubicación", showDiff: true };
    case "phones_changed":
      return { label: "cambió el teléfono", showDiff: true };
    case "due_date_changed":
      return { label: "cambió la fecha", showDiff: true };
    case "reminder_set":
      return { label: "cambió el recordatorio", showDiff: true };
    case "priority_changed":
      return { label: "cambió la prioridad", showDiff: true };
    case "assigned":
      return { label: "cambió la asignación", showDiff: true };
    case "comment_added":
      return { label: "añadió un comentario", showDiff: false };
    case "comment_deleted":
      return { label: "eliminó un comentario", showDiff: false };
    case "comment_edited":
      return { label: "editó un comentario", showDiff: false };
    case "completed":
      return { label: "completó la tarea", showDiff: false };
    case "reopened":
      return { label: "reabrió la tarea", showDiff: false };
    case "archived":
      return { label: "archivó la tarea", showDiff: false };
    case "deleted":
      return { label: "eliminó la tarea", showDiff: false };
    case "restored":
      return { label: "restauró la tarea", showDiff: false };
    case "created":
      return { label: "creó la tarea", showDiff: false };
    default:
      return { label: "actualizó la tarea", showDiff: false };
  }
}

function formatHistoryValue(
  action: TaskHistoryEntry["action"],
  value?: string,
): string {
  if (value === undefined || value === null) return "—";
  if (value === "") return "—";
  return value;
}

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return (
    d.toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) +
    " · " +
    d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })
  );
}

function formatDateLabel(dateStr?: string | null): string {
  if (!dateStr) return "Sin fecha";
  const d = new Date(dateStr + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diff = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  if (diff > 1 && diff < 7)
    return d.toLocaleDateString("es-ES", { weekday: "long" });
  return d.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTimeLabel(timeStr?: string | null): string | null {
  if (!timeStr) return null;
  const [h, m] = timeStr.split(":");
  if (!h || !m) return timeStr;
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${m} ${ampm}`;
}

function formatReminderLabel(at?: string): string | null {
  if (!at) return null;
  // Tolerate legacy values stored with a space separator ("YYYY-MM-DD HH:mm")
  // which Safari/iOS cannot parse as a valid Date.
  const d = new Date(at.includes("T") ? at : at.replace(" ", "T"));
  if (isNaN(d.getTime())) return null;

  // Check if the date is too old (more than 1 year ago) - likely corrupted data
  const now = new Date();
  const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
  if (d < oneYearAgo) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diff = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );
  const dayLabel =
    diff === 0
      ? "Hoy"
      : diff === 1
        ? "Mañana"
        : d.toLocaleDateString("es-ES", {
            weekday: "short",
            day: "numeric",
            month: "short",
          });
  const time = d.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${dayLabel} ${time}`;
}

function toISODate(d: Date): string {
  // Local-timezone ISO date (YYYY-MM-DD). Never use toISOString() here —
  // it returns the UTC date, which is already "tomorrow" for users in
  // negative-offset timezones late in the evening.
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function genReminderId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function reminderQuickOptions() {
  const now = new Date();

  // En 15 minutos
  const in15Min = new Date(now.getTime() + 15 * 60 * 1000);

  // En 30 minutos
  const in30Min = new Date(now.getTime() + 30 * 60 * 1000);

  // En 1 hora
  const in1Hour = new Date(now.getTime() + 60 * 60 * 1000);

  // En 2 horas
  const in2Hours = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  // Esta noche (8 PM)
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  if (tonight <= now) {
    // Si ya pasó las 8 PM hoy, mover a mañana 8 PM
    tonight.setDate(tonight.getDate() + 1);
  }

  // Mañana (9 AM)
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);

  // Próxima semana (9 AM)
  const nextWeek = new Date(now);
  nextWeek.setDate(nextWeek.getDate() + 7);
  nextWeek.setHours(9, 0, 0, 0);

  return [
    { label: "En 15 minutos", value: in15Min.toISOString() },
    { label: "En 30 minutos", value: in30Min.toISOString() },
    { label: "En 1 hora", value: in1Hour.toISOString() },
    { label: "En 2 horas", value: in2Hours.toISOString() },
    { label: "Esta noche (8 PM)", value: tonight.toISOString() },
    { label: "Mañana", value: tomorrow.toISOString() },
    { label: "Próxima semana", value: nextWeek.toISOString() },
  ];
}

/** Property block used in the side column (desktop) and the properties card (mobile). */
function PropRow({
  icon,
  label,
  children,
  action,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2 min-h-[24px]">
        <span className="tl-label">
          {icon}
          {label}
        </span>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Content block used in the main column. */
function Block({
  icon,
  label,
  count,
  children,
  action,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="tl-heading">
          <span style={{ color: "var(--text-tertiary)" }}>{icon}</span>
          {label}
          {typeof count === "number" && count > 0 && (
            <span className="tl-tab-count">{count}</span>
          )}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function IconButton({
  onClick,
  icon,
  title,
  href,
  danger,
}: {
  onClick?: () => void;
  icon: React.ReactNode;
  title: string;
  href?: string;
  danger?: boolean;
}) {
  const className = cn(
    "tl-icon-btn tl-icon-btn-sm",
    danger && "tl-icon-btn-danger",
  );
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        title={title}
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {icon}
      </a>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={className}
      title={title}
      aria-label={title}
    >
      {icon}
    </button>
  );
}

const PRIORITY_OPTIONS = [
  { value: "low" as const, label: "Baja", color: "#22c55e" },
  { value: "medium" as const, label: "Media", color: "#f59e0b" },
  { value: "high" as const, label: "Alta", color: "#f97316" },
  { value: "urgent" as const, label: "Crítica", color: "#ef4444" },
];

function initialsOf(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function TaskDetailPanel({
  task,
  isOpen,
  onClose,
  role,
  memberNames,
  listMembers,
}: TaskDetailPanelProps) {
  const user = useAuthStore((s) => s.user);
  const updateTask = useTaskStore((s) => s.updateTask);
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const archiveTask = useTaskStore((s) => s.archiveTask);

  const [localTitle, setLocalTitle] = useState("");
  const [localDescription, setLocalDescription] = useState("");
  const [localLocation, setLocalLocation] = useState("");
  const [localLocationUrl, setLocalLocationUrl] = useState("");
  const locationAreaRef = useRef<HTMLTextAreaElement>(null);
  const [localPhones, setLocalPhones] = useState<string[]>([""]);
  const [localAssignedTo, setLocalAssignedTo] = useState<string | null>(null);
  const [localPriority, setLocalPriority] = useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [assignOpen, setAssignOpen] = useState(false);
  const [history, setHistory] = useState<TaskHistoryEntry[]>([]);
  const [historyLimit, setHistoryLimit] = useState(5);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [attachmentToDelete, setAttachmentToDelete] = useState<TaskAttachment | null>(null);
  const [deletingAttachment, setDeletingAttachment] = useState(false);
  const [uploadFailures, setUploadFailures] = useState<UploadFailure[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingFileItem[]>([]);
  const pendingFilesRef = useRef<PendingFileItem[]>([]);
  const uploadControllers = useRef(new Map<string, UploadController>());
  const isUploading = pendingFiles.some(
    (f) => f.status === "uploading" || f.status === "paused",
  );
  const waitingFiles = pendingFiles.filter(
    (f) => !f.status || f.status === "pending" || f.status === "error" || f.status === "canceled",
  ).length;
  useEffect(() => {
    pendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);
  // Release previews and drop unsaved files when the task changes / panel closes
  const taskIdForFiles = task?.id;
  useEffect(() => {
    return () => {
      pendingFilesRef.current.forEach((f) => revokeObjectUrlFor(f.file));
      setPendingFiles([]);
    };
  }, [taskIdForFiles]);

  // ── Linked technician reports (bidirectional task ↔ report) ──
  // Every TaskItem mounts a panel, so only subscribe while it is open —
  // otherwise each card would create its own Firestore listener.
  const router = useRouter();
  const taskReportsMap = useReportStore((s) => s.taskReports);
  const loadReportsByTask = useReportStore((s) => s.loadReportsByTask);
  const unloadReportsByTask = useReportStore((s) => s.unloadReportsByTask);
  const taskReports =
    isOpen && task?.id ? taskReportsMap.get(task.id) ?? [] : [];
  useEffect(() => {
    if (!isOpen || !task?.id) return;
    loadReportsByTask(task.id);
    return () => unloadReportsByTask(task.id);
  }, [isOpen, task?.id, loadReportsByTask, unloadReportsByTask]);

  const pendingSaveRef = useRef<{
    field: string;
    timer: ReturnType<typeof setTimeout>;
    updates: Partial<Task>;
  } | null>(null);
  const [reminderPickerOpen, setReminderPickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activityTab, setActivityTab] = useState<"comments" | "history">(
    "comments",
  );
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const isWide = useMediaQuery("(min-width: 1024px)");

  const canEdit = canEditTask(role);
  const canDelete = canDeleteTask(role);
  const canArchive = canArchiveTask(role);
  const isCompleted = task?.status === "completed";

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }, []);

  const queueSave = useCallback(
    (field: string, updates: Partial<Task>, delay = 700) => {
      if (!user || !task) return;
      // Merge with any pending updates so quick edits across different
      // fields (e.g. address then maps link) are never lost.
      const merged = pendingSaveRef.current
        ? { ...pendingSaveRef.current.updates, ...updates }
        : updates;
      if (pendingSaveRef.current) clearTimeout(pendingSaveRef.current.timer);
      pendingSaveRef.current = {
        field,
        timer: setTimeout(() => {
          updateTask(task.id, merged, user.id, user.name).catch((err) => {
            console.error("[TaskDetailPanel] Save failed:", err);
            showToast("No se pudo guardar el cambio. Intenta de nuevo.");
          });
          pendingSaveRef.current = null;
        }, delay),
        updates: merged,
      };
    },
    [user, task, updateTask, showToast],
  );

  const flushPending = useCallback(() => {
    if (pendingSaveRef.current) {
      clearTimeout(pendingSaveRef.current.timer);
      const { updates } = pendingSaveRef.current;
      pendingSaveRef.current = null;
      if (user && task) {
        updateTask(task.id, updates, user.id, user.name).catch((err) => {
          console.error("[TaskDetailPanel] Save failed:", err);
          showToast("No se pudo guardar el cambio. Intenta de nuevo.");
        });
      }
    }
  }, [user, task, updateTask, showToast]);

  // Resolve user names
  const userIdsToResolve = useMemo(() => {
    if (!task) return [];
    const ids = new Set<string>();
    if (task.createdBy) ids.add(task.createdBy);
    if (task.completedBy) ids.add(task.completedBy);
    if (task.performedBy) ids.add(task.performedBy);
    if (task.assignedTo) ids.add(task.assignedTo);
    (listMembers || []).forEach((m) => {
      if (m.userId) ids.add(m.userId);
    });
    history.forEach((h) => {
      if (h.performedBy) ids.add(h.performedBy);
    });
    return Array.from(ids);
  }, [task, history, listMembers]);

  const { getProfile } = useUserProfiles(userIdsToResolve);

  const resolveName = useCallback(
    (uid: string | null | undefined, fallback?: string): string => {
      if (!uid) return fallback || "—";
      if (user && uid === user.id) return user.name || "Tú";

      // Check memberNames first
      const name = memberNames[uid];
      if (
        name &&
        name !== uid &&
        !uid.startsWith("user_") &&
        !uid.match(/^[a-f0-9]{32}$/i)
      ) {
        return name;
      }

      // Check profile cache
      const profile = getProfile(uid);
      if (
        profile?.name &&
        profile.name !== uid &&
        !profile.name.match(/^[a-f0-9]{32}$/i)
      ) {
        return profile.name;
      }

      // Never return a raw UID as a name
      return fallback || "Usuario";
    },
    [user, memberNames, getProfile],
  );

  // Sync local state when task or panel opens
  useEffect(() => {
    if (task && isOpen) {
      setLocalTitle(task.title);
      setLocalDescription(task.description || "");
      // Tolerate legacy tasks where a maps link was saved in `location`
      const resolved = resolveTaskLocation(task);
      setLocalLocation(resolved?.address || "");
      setLocalLocationUrl(
        resolved?.hasExplicitUrl
          ? task.locationUrl?.trim() || task.location?.trim() || ""
          : "",
      );
      setLocalPhones(task.phoneNumbers?.length ? [...task.phoneNumbers] : [""]);
      setLocalAssignedTo(task.assignedTo || null);
      setLocalPriority(
        (task.priority === "normal" ? "medium" : task.priority) || "medium",
      );
      setShowDeleteConfirm(false);
      setAssignOpen(false);
      setHistoryLimit(5);
    }
  }, [task?.id, isOpen]);

  // Auto-grow the address textarea so multiline locations are fully visible
  useEffect(() => {
    const el = locationAreaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [localLocation, isOpen]);

  // Flush pending saves when closing
  useEffect(() => {
    if (!isOpen) {
      flushPending();
      // Reset local state to prevent stale values on next open
      setLocalTitle("");
      setLocalDescription("");
      setLocalLocation("");
      setLocalLocationUrl("");
      setLocalPhones([""]);
      setLocalAssignedTo(null);
      setLocalPriority("medium");
    }
  }, [isOpen, flushPending]);

  // Lock body scroll
  useEffect(() => {
    if (!isOpen) return;

    const scrollY = window.scrollY;
    const previous = {
      overflow: document.body.style.overflow,
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overscrollBehavior: document.documentElement.style.overscrollBehavior,
    };
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    document.documentElement.style.overscrollBehavior = "none";

    return () => {
      document.body.style.overflow = previous.overflow;
      document.body.style.position = previous.position;
      document.body.style.top = previous.top;
      document.body.style.width = previous.width;
      document.documentElement.style.overscrollBehavior =
        previous.overscrollBehavior;
      window.scrollTo(0, scrollY);
    };
  }, [isOpen]);

  // Escape closes when open
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, onClose]);

  // Subscribe to history subcollection
  useEffect(() => {
    if (!task?.id || !isOpen) return;
    const unsubscribe = subscribeToTaskHistory(task.id, (entries) => {
      setHistory(entries);
    });
    return () => unsubscribe();
  }, [task?.id, isOpen]);

  // Subscribe to attachments subcollection
  useEffect(() => {
    if (!task?.id || !isOpen) return;
    const unsubscribe = useTaskStore
      .getState()
      .subscribeToAttachments(task.id, (atts) => {
        setAttachments(atts);
      });
    return () => unsubscribe();
  }, [task?.id, isOpen]);

  // URL that is actually persisted (valid maps link from locationUrl, or a
  // legacy maps URL stored inside `location`). Used to avoid clobbering a
  // previously saved valid link when the user types an invalid value.
  const lastValidLocationUrl = useCallback((): string => {
    for (const candidate of [task?.locationUrl, task?.location]) {
      const v = candidate?.trim();
      if (v && isMapsUrl(v)) return normalizeMapsUrl(v);
    }
    return "";
  }, [task?.locationUrl, task?.location]);

  // Empty input clears the field; a valid maps URL is saved; anything else
  // preserves the last valid stored value instead of overwriting it.
  const locationUrlForSave = useCallback((): string | undefined => {
    const v = localLocationUrl.trim();
    if (!v) return undefined;
    if (isMapsUrl(v)) return normalizeMapsUrl(v);
    return lastValidLocationUrl() || undefined;
  }, [localLocationUrl, lastValidLocationUrl]);

  const assignOptions = useMemo(() => {
    const options: Array<{
      userId: string;
      name: string;
      photoURL?: string;
    }> = [{ userId: "", name: "Sin asignar" }];
    (listMembers || []).forEach((m) => {
      const name = resolveName(m.userId);
      options.push({
        userId: m.userId,
        name,
        photoURL: getProfile(m.userId).photoURL,
      });
    });
    return options;
  }, [listMembers, resolveName, getProfile]);

  if (!task) return null;

  // While editing, reflect the local (unsaved) values so the preview link
  // updates instantly; otherwise fall back to what is stored in Firestore.
  const resolvedLocation = canEdit
    ? resolveTaskLocation({
        location: localLocation,
        locationUrl: isMapsUrl(localLocationUrl) ? localLocationUrl : "",
      })
    : resolveTaskLocation(task);
  const locationUrlInvalid = isInvalidMapsInput(localLocationUrl);

  const handleDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteTask(task.id);
      setShowDeleteConfirm(false);
      onClose();
    } catch (error) {
      console.error("[TaskDetailPanel] delete failed:", error);
      const code = (error as { code?: string })?.code;
      showToast(
        code === "permission-denied"
          ? "No tienes permiso para eliminar esta tarea"
          : "No se pudo eliminar la tarea. Inténtalo nuevamente.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleArchive = () => {
    if (!user) return;
    archiveTask(task.id, user.id);
    onClose();
  };

  const handleCopyTask = () => {
    const lines: string[] = [];
    lines.push(`*${task.title}*`);
    if (task.description?.trim()) {
      lines.push("", task.description.trim());
    }
    const validPhones = (task.phoneNumbers || []).filter((p) => p.trim());
    if (validPhones.length) {
      lines.push("", `📞 ${validPhones.join(" / ")}`);
    }
    const loc = resolveTaskLocation(task);
    if (loc) {
      lines.push("");
      if (loc.address) lines.push(`📍 ${loc.address}`);
      lines.push(loc.address ? `🗺️ ${loc.url}` : `📍 ${loc.url}`);
    }
    if (task.dueDate) {
      lines.push(
        "",
        `📅 ${new Date(task.dueDate + "T00:00:00").toLocaleDateString("es-ES", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}`,
      );
    }
    copyToClipboard(lines.join("\n"), showToast);
  };

  const handleTitleChange = (value: string) => {
    setLocalTitle(value);
    if (value.trim()) {
      queueSave("title", { title: value.trim() });
    }
  };

  const handleDescriptionChange = (value: string) => {
    setLocalDescription(value);
    queueSave("description", {
      description: value.trim() || "",
    });
  };

  const handlePriorityChange = (
    priority: "low" | "medium" | "high" | "urgent",
  ) => {
    setLocalPriority(priority);
    queueSave("priority", { priority });
  };

  // Optimistic preview-only patch so the task card reflects typed text
  // immediately; the durable write still goes through queueSave/updateTask.
  const patchPreview = (updates: Partial<Task>) => {
    if (!task) return;
    useTaskStore.setState((s) => ({
      tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, ...updates } : t)),
    }));
  };

  // Both location fields are always written together so legacy tasks (maps
  // link stored in `location`) get migrated into the two-field model.
  const handleLocationChange = (value: string) => {
    setLocalLocation(value);
    patchPreview({
      location: value.trim() || undefined,
      locationUrl: locationUrlForSave(),
    });
    queueSave("location", {
      location: value.trim() || undefined,
      locationUrl: locationUrlForSave(),
    });
  };

  const handleLocationUrlChange = (value: string) => {
    setLocalLocationUrl(value);
    // Invalid (non-empty, non-maps) input must not be persisted; the queued
    // save keeps the previous valid link via locationUrlForSave().
    if (isInvalidMapsInput(value)) return;
    const url = value.trim() ? normalizeMapsUrl(value) : undefined;
    patchPreview({
      location: localLocation.trim() || undefined,
      locationUrl: url,
    });
    queueSave("locationUrl", {
      location: localLocation.trim() || undefined,
      locationUrl: url,
    });
  };

  const handleClearLocation = () => {
    setLocalLocation("");
    setLocalLocationUrl("");
    queueSave("location", { location: undefined, locationUrl: undefined }, 0);
  };

  const handlePhoneChange = (index: number, value: string) => {
    const updated = [...localPhones];
    updated[index] = value;
    setLocalPhones(updated);
    const valid = updated.filter((p) => p.trim());
    queueSave("phones", {
      phoneNumbers: valid.length ? valid : undefined,
    });
  };

  const handleAddPhone = () => {
    setLocalPhones([...localPhones, ""]);
  };

  const handleRemovePhone = (index: number) => {
    const updated = localPhones.filter((_, i) => i !== index);
    setLocalPhones(updated.length ? updated : [""]);
    const valid = updated.filter((p) => p.trim());
    queueSave("phones", {
      phoneNumbers: valid.length ? valid : undefined,
    });
  };

  const handleAssignedChange = (userId: string | null) => {
    setLocalAssignedTo(userId);
    setAssignOpen(false);
    queueSave("assignedTo", {
      assignedTo: userId || null,
    });
  };

  const handleQuickDate = (date: string | null) => {
    queueSave("dueDate", {
      dueDate: date || null,
      dueTime: date ? task.dueTime || null : null,
    });
  };

  const handleTimeChange = (time: string) => {
    queueSave("dueTime", {
      dueTime: time || null,
    });
  };

  const handleQuickReminder = async (at: string) => {
    if (!user || !task) return;
    try {
      const reminder: import("@/types").TaskReminder = {
        id: genReminderId(),
        at,
        sent: false,
        recipientType: "me",
      };
      await updateTask(task.id, { reminders: [reminder] }, user.id, user.name);
      showToast("Recordatorio establecido");
    } catch (error) {
      console.error("[handleQuickReminder] Failed:", error);
      showToast("Error al establecer recordatorio");
    }
  };

  const handleReminderSelect = async (reminders: TaskReminder[]) => {
    if (!user || !task) return;
    try {
      await updateTask(task.id, { reminders }, user.id, user.name);
      showToast(
        reminders.length ? "Recordatorio establecido" : "Recordatorio eliminado",
      );
    } catch (error) {
      console.error("[handleReminderSelect] Failed:", error);
      showToast("Error al establecer recordatorio");
    }
  };

  const handleClearReminder = async () => {
    if (!user || !task) return;
    try {
      await updateTask(
        task.id,
        { reminders: [] as TaskReminder[] },
        user.id,
        user.name,
      );
      showToast("Recordatorio eliminado");
    } catch (error) {
      console.error("[handleClearReminder] Failed:", error);
      showToast("Error al eliminar recordatorio");
    }
  };

  const assignedName = localAssignedTo ? resolveName(localAssignedTo) : null;

  // Filter out corrupted or old reminders (more than 1 year old)
  const validReminder = task.reminders?.[0]
    ? (() => {
        const label = formatReminderLabel(task.reminders[0].at);
        return label ? task.reminders[0] : null;
      })()
    : null;

  // Attachment handlers — files are previewed first, then saved.
  const addPendingFiles = (files: File[]) => {
    setPendingFiles((prev) => {
      // Skip files already selected (same name, size and date)
      const key = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
      const existing = new Set(prev.map((p) => key(p.file)));
      const fresh = files.filter((f) => {
        const k = key(f);
        if (existing.has(k)) return false;
        existing.add(k);
        return true;
      });
      return [
        ...prev,
        ...fresh.map((file) => ({ id: pendingFileId(), file, status: "pending" as const })),
      ];
    });
  };

  const removePendingFile = (id: string) => {
    setPendingFiles((prev) => {
      const gone = prev.find((f) => f.id === id);
      if (gone) revokeObjectUrlFor(gone.file);
      return prev.filter((f) => f.id !== id);
    });
  };

  const clearPendingFiles = () => {
    uploadControllers.current.forEach((c) => c.cancel());
    setPendingFiles((prev) => {
      prev.forEach((f) => revokeObjectUrlFor(f.file));
      return [];
    });
  };

  const patchPending = (id: string, data: Partial<PendingFileItem>) =>
    setPendingFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...data } : f)));

  const pauseUpload = (id: string) => {
    uploadControllers.current.get(id)?.pause();
    patchPending(id, { status: "paused" });
  };
  const resumeUpload = (id: string) => {
    uploadControllers.current.get(id)?.resume();
    patchPending(id, { status: "uploading" });
  };
  const cancelUpload = (id: string) => {
    uploadControllers.current.get(id)?.cancel();
  };

  /** Upload the given files (3 at a time); others keep their state. */
  const uploadItems = async (items: PendingFileItem[]) => {
    if (!user || !task || !items.length) return;
    const taskId = task.id;
    setUploadFailures([]);
    let ok = 0;
    let canceled = 0;
    const failed: UploadFailure[] = [];

    await runUploadQueue(items, 3, async (item) => {
      const controller = new UploadController();
      uploadControllers.current.set(item.id, controller);
      patchPending(item.id, { status: "uploading", progress: 0, error: undefined });
      try {
        await useTaskStore
          .getState()
          .addAttachment(taskId, item.file, user.id, user.name, (progress) =>
            setPendingFiles((prev) =>
              prev.map((f) =>
                f.id === item.id
                  ? { ...f, progress, status: controller.paused ? "paused" : "uploading" }
                  : f,
              ),
            ),
            controller,
          );
        ok++;
        // Saved → leave the preview (it now appears in the task's files)
        revokeObjectUrlFor(item.file);
        setPendingFiles((prev) => prev.filter((f) => f.id !== item.id));
      } catch (error) {
        if (isUploadCancelled(error)) {
          canceled++;
          patchPending(item.id, { status: "canceled", progress: 0, error: undefined });
          return;
        }
        const message =
          error instanceof Error ? error.message : "No se pudo subir el archivo.";
        console.error("[uploadPendingFiles]", item.file.name, error);
        failed.push({ name: item.file.name, message });
        patchPending(item.id, { status: "error", error: message });
      } finally {
        uploadControllers.current.delete(item.id);
      }
    });

    if (failed.length === 0) {
      if (ok > 0) showToast(ok === 1 ? "Archivo guardado" : `${ok} archivos guardados`);
      else if (canceled > 0) showToast(canceled === 1 ? "Subida cancelada" : "Subidas canceladas");
    } else {
      // Full error text in a modal (never over the previews); files stay selected
      if (ok > 0) showToast(`${ok} de ${items.length} archivos guardados`);
      setUploadFailures(failed);
    }
  };

  const uploadPendingFiles = () =>
    uploadItems(
      pendingFilesRef.current.filter(
        (f) => f.status !== "done" && f.status !== "uploading" && f.status !== "paused",
      ),
    );

  const retryPendingFile = (id: string) => {
    const item = pendingFilesRef.current.find((f) => f.id === id);
    if (item) void uploadItems([item]);
  };

  // Helper to get file category
  const getFileCategory = (file: File): "image" | "video" | "file" => {
    if (file.type.startsWith("image/")) return "image";
    if (file.type.startsWith("video/")) return "video";
    return "file";
  };

  // Helper to format file size
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const handleDeleteAttachment = async (attachment: TaskAttachment): Promise<boolean> => {
    if (!task || !user) return false;

    try {
      await useTaskStore
        .getState()
        .deleteAttachment(
          task.id,
          attachment.id,
          attachment.storagePath,
          attachment.thumbStoragePath,
          attachment.uploadedBy === user.id ? undefined : user.id,
          attachment.previewStoragePath,
        );
      showToast("Archivo eliminado");
      return true;
    } catch (error) {
      console.error("[handleDeleteAttachment] Failed to delete:", error);
      const code = (error as { code?: string })?.code || "";
      showToast(
        code.includes("permission-denied") || code.includes("unauthorized")
          ? "No tienes permiso para eliminar este archivo"
          : "No se pudo eliminar el archivo. Inténtalo nuevamente.",
      );
      return false;
    }
  };

  const confirmDeleteAttachment = async () => {
    if (!attachmentToDelete) return;
    setDeletingAttachment(true);
    await handleDeleteAttachment(attachmentToDelete);
    setDeletingAttachment(false);
    setAttachmentToDelete(null);
  };

  // Full-screen viewer over all attachments (images → videos → files)
  const viewerItems: ViewerItem[] = [
    ...attachments.filter((a) => a.category === "image"),
    ...attachments.filter((a) => a.category === "video"),
    ...attachments.filter((a) => a.category === "file"),
  ].map((a) => ({
    id: a.id,
    url: a.url,
    name: a.name,
    type: a.type,
    category: a.category,
    thumbUrl: a.thumbUrl,
    previewUrl: a.previewUrl,
    size: a.size,
    createdAt: a.createdAt,
    uploadedByName: a.uploadedByName,
    canDelete: canEdit,
  }));

  const deleteFromViewer = async (item: ViewerItem) => {
    const attachment = attachments.find((a) => a.id === item.id);
    if (!attachment || !(await handleDeleteAttachment(attachment))) {
      throw new Error("delete failed");
    }
  };
  const openViewer = (id: string) =>
    setViewerIndex(Math.max(0, viewerItems.findIndex((v) => v.id === id)));

  // Group attachments by category
  const images = attachments.filter((a) => a.category === "image");
  const videos = attachments.filter((a) => a.category === "video");
  const files = attachments.filter((a) => a.category === "file");

  // ─── STATUS ────────────────────────────────────────────────────
  const todayISO = toISODate(new Date());
  const isOverdue =
    !isCompleted && !!task.dueDate && task.dueDate < todayISO;
  const status = isCompleted
    ? { label: "Completada", color: "var(--text-success)", bg: "var(--bg-success)" }
    : isOverdue
      ? { label: "Vencida", color: "var(--text-error)", bg: "var(--bg-error)" }
      : { label: "Pendiente", color: "var(--accent)", bg: "var(--accent-soft)" };
  const activePriority = PRIORITY_OPTIONS.find((p) => p.value === localPriority);

  // ─── PROPERTY BLOCKS ───────────────────────────────────────────
  const priorityBlock = (canEdit || activePriority) && (
    <PropRow
      icon={<AlertCircle size={13} />}
      label="Prioridad"
    >
      {canEdit ? (
        <div className={cn("grid gap-1.5", isWide ? "grid-cols-2" : "grid-cols-4")} role="radiogroup" aria-label="Prioridad">
          {PRIORITY_OPTIONS.map((p) => {
            const active = localPriority === p.value;
            return (
              <button
                key={p.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handlePriorityChange(p.value)}
                onBlur={flushPending}
                className="h-9 px-1 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 border transition-colors min-w-0"
                style={{
                  backgroundColor: active ? `${p.color}1a` : "var(--bg-card)",
                  borderColor: active ? p.color : "var(--border-color)",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                }}
              >
                <span className="tl-dot" style={{ backgroundColor: p.color }} />
                <span className="truncate">{p.label}</span>
              </button>
            );
          })}
        </div>
      ) : (
        activePriority && (
          <span className="tl-badge" style={{ backgroundColor: `${activePriority.color}1a`, color: "var(--text-primary)" }}>
            <span className="tl-dot" style={{ backgroundColor: activePriority.color }} />
            {activePriority.label}
          </span>
        )
      )}
    </PropRow>
  );

  const dateBlock = (
    <PropRow
      icon={<CalendarDays size={13} />}
      label="Fecha límite"
      action={
        canEdit && task.dueDate ? (
          <IconButton icon={<X size={14} />} title="Quitar fecha" onClick={() => handleQuickDate(null)} danger />
        ) : undefined
      }
    >
      <div className="space-y-2">
        <div className="flex items-stretch gap-2">
          {canEdit ? (
            <button
              type="button"
              onClick={() => setDatePickerOpen(true)}
              className="tl-field flex-1"
              style={{ color: isOverdue ? "var(--text-error)" : task.dueDate ? "var(--text-primary)" : "var(--text-tertiary)" }}
            >
              <CalendarDays size={15} className="flex-shrink-0" style={{ color: "var(--text-tertiary)" }} />
              <span className="truncate">{formatDateLabel(task.dueDate)}</span>
            </button>
          ) : (
            <div className="tl-field flex-1" style={{ color: isOverdue ? "var(--text-error)" : "var(--text-primary)" }}>
              <CalendarDays size={15} className="flex-shrink-0" style={{ color: "var(--text-tertiary)" }} />
              <span className="truncate">{formatDateLabel(task.dueDate)}</span>
              {task.dueTime && (
                <span className="ml-auto text-[13px]" style={{ color: "var(--text-secondary)" }}>
                  {formatTimeLabel(task.dueTime)}
                </span>
              )}
            </div>
          )}
          {canEdit && task.dueDate && (
            <label className="tl-field flex-shrink-0 !px-2.5 !gap-1.5" style={{ width: 136 }} title="Hora">
              <Clock size={14} className="flex-shrink-0" style={{ color: "var(--text-tertiary)" }} />
              <input
                type="time"
                value={task.dueTime || ""}
                onChange={(e) => handleTimeChange(e.target.value)}
                onBlur={flushPending}
                aria-label="Hora límite"
                className="text-[13px] w-full min-w-0"
              />
            </label>
          )}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="tl-chip" onClick={() => handleQuickDate(todayISO)} data-active={task.dueDate === todayISO}>
              Hoy
            </button>
            <button
              type="button"
              className="tl-chip"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() + 1);
                handleQuickDate(toISODate(d));
              }}
            >
              Mañana
            </button>
            <button
              type="button"
              className="tl-chip"
              onClick={() => {
                const d = new Date();
                d.setDate(d.getDate() + 7);
                handleQuickDate(toISODate(d));
              }}
            >
              Próxima semana
            </button>
          </div>
        )}
      </div>
    </PropRow>
  );

  const reminderBlock = (canEdit || validReminder) && (
    <PropRow
      icon={<Bell size={13} />}
      label="Recordatorio"
      action={
        canEdit && validReminder ? (
          <IconButton icon={<X size={14} />} title="Quitar recordatorio" onClick={handleClearReminder} danger />
        ) : undefined
      }
    >
      <div className="space-y-2">
        {canEdit ? (
          <button
            type="button"
            onClick={() => setReminderPickerOpen(true)}
            className="tl-field"
            style={{ color: validReminder ? "var(--text-primary)" : "var(--text-tertiary)" }}
          >
            <Bell size={15} className="flex-shrink-0" style={{ color: validReminder ? "var(--text-warning)" : "var(--text-tertiary)" }} />
            <span className="truncate">
              {validReminder ? formatReminderLabel(validReminder.at) : "Sin recordatorio"}
            </span>
          </button>
        ) : (
          <div className="tl-field">
            <Bell size={15} className="flex-shrink-0" style={{ color: "var(--text-warning)" }} />
            <span className="truncate">{validReminder && formatReminderLabel(validReminder.at)}</span>
          </div>
        )}
        {canEdit && (
          <div className="flex flex-wrap gap-1.5">
            {reminderQuickOptions()
              .filter((o) => ["En 1 hora", "Esta noche (8 PM)", "Mañana", "Próxima semana"].includes(o.label))
              .map((opt) => (
                <button key={opt.label} type="button" className="tl-chip" onClick={() => handleQuickReminder(opt.value)}>
                  {opt.label === "Esta noche (8 PM)" ? "Esta noche" : opt.label}
                </button>
              ))}
            <button type="button" className="tl-chip tl-chip-accent" onClick={() => setReminderPickerOpen(true)}>
              Personalizado
            </button>
          </div>
        )}
      </div>
    </PropRow>
  );

  const assignedBlock = (
    <PropRow icon={<User size={13} />} label="Responsable">
      <div className="relative">
        {canEdit ? (
          <button
            type="button"
            onClick={() => setAssignOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={assignOpen}
            className="tl-field"
          >
            {assignedName ? (
              <>
                {getProfile(localAssignedTo!).photoURL ? (
                  <img src={getProfile(localAssignedTo!).photoURL} alt="" className="w-6 h-6 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                    style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                  >
                    {initialsOf(assignedName)}
                  </span>
                )}
                <span className="truncate">{assignedName}</span>
              </>
            ) : (
              <>
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 border border-dashed"
                  style={{ borderColor: "var(--border-input)", color: "var(--text-tertiary)" }}
                >
                  <User size={12} />
                </span>
                <span style={{ color: "var(--text-tertiary)" }}>Sin asignar</span>
              </>
            )}
            <ChevronDown size={15} className="ml-auto flex-shrink-0" style={{ color: "var(--text-tertiary)" }} />
          </button>
        ) : (
          <div className="tl-field">
            {assignedName ? (
              <>
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                >
                  {initialsOf(assignedName)}
                </span>
                <span className="truncate">{assignedName}</span>
              </>
            ) : (
              <span style={{ color: "var(--text-tertiary)" }}>Sin asignar</span>
            )}
          </div>
        )}
        <AnimatePresence>
          {assignOpen && canEdit && (
            <>
              <button
                type="button"
                aria-label="Cerrar selector"
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setAssignOpen(false)}
              />
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.12 }}
                role="listbox"
                className="tl-menu absolute left-0 right-0 top-full mt-1 z-50 overflow-y-auto max-h-64"
              >
                {assignOptions.map((opt) => (
                  <button
                    key={opt.userId || "none"}
                    type="button"
                    role="option"
                    aria-selected={localAssignedTo === (opt.userId || null)}
                    onClick={() => handleAssignedChange(opt.userId || null)}
                    className="tl-menu-item"
                  >
                    {opt.userId ? (
                      opt.photoURL ? (
                        <img src={opt.photoURL} alt="" className="w-6 h-6 rounded-full object-cover flex-shrink-0" />
                      ) : (
                        <span
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                          style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                        >
                          {initialsOf(opt.name)}
                        </span>
                      )
                    ) : (
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 border border-dashed"
                        style={{ borderColor: "var(--border-input)", color: "var(--text-tertiary)" }}
                      >
                        <User size={12} />
                      </span>
                    )}
                    <span className="truncate">{opt.name}</span>
                    {(localAssignedTo || "") === opt.userId && (
                      <Check size={14} className="ml-auto flex-shrink-0" style={{ color: "var(--accent)" }} />
                    )}
                  </button>
                ))}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </PropRow>
  );

  const locationBlock = (canEdit || resolvedLocation) && (
    <PropRow
      icon={<MapPin size={13} />}
      label="Ubicación"
      action={
        canEdit && (localLocation.trim() || localLocationUrl.trim()) ? (
          <IconButton icon={<X size={14} />} title="Quitar ubicación" onClick={handleClearLocation} danger />
        ) : undefined
      }
    >
      <div className="space-y-2">
        {canEdit && (
          <>
            <label className="tl-field !items-start py-2.5" htmlFor="task-location-address">
              <MapPin size={15} className="flex-shrink-0 mt-0.5" style={{ color: "var(--text-tertiary)" }} />
              <textarea
                id="task-location-address"
                ref={locationAreaRef}
                value={localLocation}
                onChange={(e) => handleLocationChange(e.target.value)}
                onBlur={flushPending}
                placeholder="Dirección o lugar"
                aria-label="Dirección o nombre del lugar"
                rows={1}
                className="text-[14px] resize-none overflow-hidden leading-snug"
              />
            </label>
            <label
              className="tl-field"
              htmlFor="task-location-url"
              aria-invalid={locationUrlInvalid || undefined}
            >
              <LinkIcon size={15} className="flex-shrink-0" style={{ color: "var(--text-tertiary)" }} />
              <input
                id="task-location-url"
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={localLocationUrl}
                onChange={(e) => handleLocationUrlChange(e.target.value)}
                onBlur={flushPending}
                placeholder="Enlace de Google Maps"
                aria-label="Enlace de Google Maps"
                aria-invalid={locationUrlInvalid || undefined}
                className="text-[14px]"
              />
            </label>
            {locationUrlInvalid && (
              <p className="text-[12px] flex items-start gap-1.5" style={{ color: "var(--text-error)" }}>
                <AlertCircle size={13} className="flex-shrink-0 mt-px" />
                Pega un enlace válido de Google Maps (maps.app.goo.gl, google.com/maps…)
              </p>
            )}
          </>
        )}

        {!canEdit && resolvedLocation?.address && (
          <div className="flex items-start justify-between gap-2">
            <p className="text-[14px] leading-relaxed break-words whitespace-pre-wrap min-w-0" style={{ color: "var(--text-primary)" }}>
              {resolvedLocation.address}
            </p>
            <IconButton icon={<Copy size={14} />} title="Copiar dirección" onClick={() => copyToClipboard(resolvedLocation.address, showToast)} />
          </div>
        )}

        {resolvedLocation && (
          <a
            href={resolvedLocation.hasExplicitUrl ? resolvedLocation.explicitUrl : resolvedLocation.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="tl-btn tl-btn-secondary w-full !justify-start !font-medium"
            title={resolvedLocation.hasExplicitUrl ? resolvedLocation.explicitUrl : undefined}
          >
            <ExternalLink size={14} className="flex-shrink-0" style={{ color: "var(--accent)" }} />
            <span className="truncate">
              {resolvedLocation.hasExplicitUrl ? "Abrir en Google Maps" : "Buscar en Google Maps"}
            </span>
          </a>
        )}
      </div>
    </PropRow>
  );

  const phonesBlock = (canEdit || task.phoneNumbers?.some((p) => p.trim())) && (
    <PropRow
      icon={<Phone size={13} />}
      label="Teléfono"
      action={
        canEdit ? (
          <button type="button" onClick={handleAddPhone} className="tl-chip !h-7 !px-2 !border-transparent tl-chip-accent">
            <Plus size={13} /> Añadir
          </button>
        ) : undefined
      }
    >
      <div className="space-y-2">
        {(canEdit ? localPhones : (task.phoneNumbers || []).filter((p) => p.trim())).map((phone, i) => (
          <div key={i} className="tl-field !pr-1">
            {canEdit ? (
              <input
                type="tel"
                value={phone}
                onChange={(e) => handlePhoneChange(i, e.target.value)}
                onBlur={flushPending}
                placeholder="809-555-5555"
                aria-label={`Teléfono ${i + 1}`}
                className="text-[14px]"
              />
            ) : (
              <span className="flex-1 min-w-0 truncate">{phone}</span>
            )}
            {phone.trim() && (
              <div className="flex items-center flex-shrink-0">
                <IconButton icon={<Copy size={14} />} title="Copiar" onClick={() => copyToClipboard(phone.trim(), showToast)} />
                <IconButton icon={<Phone size={14} />} title="Llamar" href={`tel:${phone.trim().replace(/\s/g, "")}`} />
                <IconButton
                  icon={<MessageCircle size={14} />}
                  title="WhatsApp"
                  href={`https://wa.me/${formatPhoneForWhatsApp(phone.trim())}`}
                />
              </div>
            )}
            {canEdit && localPhones.length > 1 && (
              <IconButton icon={<X size={14} />} title="Eliminar teléfono" onClick={() => handleRemovePhone(i)} danger />
            )}
          </div>
        ))}
      </div>
    </PropRow>
  );

  const propertyBlocks = (
    <>
      {priorityBlock}
      {assignedBlock}
      {dateBlock}
      {reminderBlock}
      {locationBlock}
      {phonesBlock}
    </>
  );

  // ─── MAIN BLOCKS ───────────────────────────────────────────────
  const titleBlock = canEdit ? (
    <AutoResizeTextarea
      value={localTitle}
      onChange={handleTitleChange}
      onBlur={flushPending}
      placeholder="Título de la tarea"
      aria-label="Título de la tarea"
      minRows={1}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
      className={cn(
        "w-full -mx-2 px-2 py-1 rounded-lg bg-transparent text-[22px] sm:text-[24px] font-semibold leading-tight tracking-[-0.01em] transition-colors hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]",
        isCompleted && "line-through decoration-2 decoration-[var(--text-tertiary)]",
      )}
      style={{ color: "var(--text-primary)", width: "calc(100% + 1rem)" }}
    />
  ) : (
    <h2
      className={cn(
        "text-[22px] sm:text-[24px] font-semibold leading-tight tracking-[-0.01em] break-words",
        isCompleted && "line-through decoration-2 decoration-[var(--text-tertiary)]",
      )}
      style={{ color: "var(--text-primary)" }}
    >
      {task.title}
    </h2>
  );

  const descriptionBlock = (canEdit || task.description) && (
    <Block icon={<FileText size={15} />} label="Descripción">
      {canEdit ? (
        <div className="tl-field !items-start !p-0">
          <AutoResizeTextarea
            value={localDescription}
            onChange={handleDescriptionChange}
            onBlur={flushPending}
            placeholder="Añade detalles, pasos o notas…"
            aria-label="Descripción"
            className="text-[14px] px-3 py-2.5 w-full leading-relaxed bg-transparent focus:outline-none"
            minRows={3}
          />
        </div>
      ) : (
        <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words" style={{ color: "var(--text-secondary)" }}>
          {task.description}
        </p>
      )}
    </Block>
  );

  const attachmentsBlock = (canEdit || attachments.length > 0) && (
    <Block icon={<Paperclip size={15} />} label="Archivos adjuntos" count={attachments.length}>
      <div className="space-y-3">
        {canEdit && <FilePickerButtons onFiles={addPendingFiles} heightClassName="h-11" />}

        {canEdit && pendingFiles.length > 0 && (
          <div className="tl-card p-3 space-y-3" style={{ backgroundColor: "var(--bg-secondary)", boxShadow: "none" }}>
            <PendingFilesGrid
              items={pendingFiles}
              onRemove={removePendingFile}
              onRetry={retryPendingFile}
              onPause={pauseUpload}
              onResume={resumeUpload}
              onCancel={cancelUpload}
              columnsClassName="grid-cols-3 sm:grid-cols-4"
            />
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={clearPendingFiles} className="tl-btn tl-btn-ghost">
                {isUploading ? "Cancelar todo" : "Cancelar"}
              </button>
              <button
                type="button"
                onClick={() => void uploadPendingFiles()}
                disabled={waitingFiles === 0}
                className="tl-btn tl-btn-primary"
              >
                {waitingFiles === 0 && pendingFiles.some((f) => f.status === "uploading") && (
                  <Loader2 size={14} className="animate-spin" />
                )}
                {waitingFiles === 0
                  ? pendingFiles.every((f) => f.status === "paused")
                    ? "En pausa"
                    : "Subiendo…"
                  : pendingFiles.some((f) => f.status === "error" || f.status === "canceled")
                    ? "Reintentar"
                    : `Guardar ${waitingFiles} ${waitingFiles === 1 ? "archivo" : "archivos"}`}
              </button>
            </div>
          </div>
        )}

        <UploadErrorDialog
          isOpen={uploadFailures.length > 0}
          failures={uploadFailures}
          retrying={isUploading}
          onClose={() => setUploadFailures([])}
          onRetry={() => void uploadPendingFiles()}
        />

        {images.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {images.map((img) => (
              <div
                key={img.id}
                className="relative aspect-square rounded-xl overflow-hidden group"
                style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}
              >
                <button type="button" className="block w-full h-full cursor-zoom-in" onClick={() => openViewer(img.id)} aria-label={`Ver ${img.name}`}>
                  <img src={img.thumbUrl || img.url} alt={img.name} loading="lazy" className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setAttachmentToDelete(img)}
                    aria-label={`Eliminar ${img.name}`}
                    className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center transition-opacity bg-black/60 text-white hover:bg-black/80 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus:opacity-100"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {videos.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {videos.map((vid) => (
              <div
                key={vid.id}
                className="relative rounded-xl overflow-hidden"
                style={{ backgroundColor: "#000", border: "1px solid var(--border-color)" }}
              >
                <video src={vid.url} poster={vid.thumbUrl} controls playsInline preload="metadata" className="w-full max-h-56" style={{ objectFit: "contain" }} />
                <button
                  type="button"
                  onClick={() => openViewer(vid.id)}
                  className="absolute top-2 left-2 h-7 px-2.5 rounded-full text-[12px] font-medium bg-black/60 text-white hover:bg-black/80"
                >
                  Ampliar
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setAttachmentToDelete(vid)}
                    aria-label={`Eliminar ${vid.name}`}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center bg-black/60 text-white hover:bg-black/80"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {files.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {files.map((file) => (
              <div key={file.id} className="tl-field !min-h-[52px] !pr-1">
                <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}>
                  <FileText size={15} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium truncate" style={{ color: "var(--text-primary)" }} title={file.name}>
                    {file.name}
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                    {formatFileSize(file.size)}
                  </p>
                </div>
                <IconButton icon={<ExternalLink size={14} />} title="Abrir" href={file.url} />
                <a href={file.url} download={file.name} className="tl-icon-btn tl-icon-btn-sm" title="Descargar" aria-label="Descargar">
                  <Download size={14} />
                </a>
                {canEdit && <IconButton icon={<X size={14} />} title="Eliminar" onClick={() => setAttachmentToDelete(file)} danger />}
              </div>
            ))}
          </div>
        )}

        {canEdit && attachments.length > 0 && (
          <label htmlFor="showPreviewInCard" className="flex items-center gap-2 cursor-pointer select-none w-fit">
            <input
              type="checkbox"
              id="showPreviewInCard"
              checked={task.showPreviewInCard !== false}
              onChange={async (e) => {
                if (!user || !task) return;
                const checked = e.target.checked;
                try {
                  await updateTask(task.id, { showPreviewInCard: checked }, user.id, user.name);
                  showToast(checked ? "Vista previa activada" : "Vista previa desactivada");
                } catch (error) {
                  console.error("[showPreviewInCard] Failed:", error);
                  showToast("Error al actualizar preferencia");
                }
              }}
              className="w-4 h-4 rounded"
              style={{ accentColor: "var(--accent)" }}
            />
            <span className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
              Mostrar vista previa en la tarjeta
            </span>
          </label>
        )}

        {attachments.length === 0 && !isUploading && !canEdit && (
          <p className="text-[13px]" style={{ color: "var(--text-tertiary)" }}>
            Sin archivos adjuntos
          </p>
        )}
      </div>
    </Block>
  );

  const historyList = (
    <div>
      {history.length === 0 ? (
        <p className="text-[13px] py-2" style={{ color: "var(--text-tertiary)" }}>
          Todavía no hay actividad registrada.
        </p>
      ) : (
        <ol className="relative space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-[var(--border-color)]">
          {history.slice(0, historyLimit).map((entry, i) => {
            const name = entry.performedByName || resolveName(entry.performedBy);
            const { label, showDiff } = formatHistoryAction(entry.action);
            return (
              <li key={entry.id || i} className="relative pl-8">
                <span
                  className="absolute left-0 top-0 w-[23px] h-[23px] rounded-full flex items-center justify-center"
                  style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-color)" }}
                >
                  <History size={11} style={{ color: "var(--text-tertiary)" }} />
                </span>
                <p className="text-[13px] leading-snug" style={{ color: "var(--text-secondary)" }}>
                  <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{name}</span> {label}
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: "var(--text-tertiary)" }}>
                  {formatDateTime(entry.performedAt || (entry as unknown as { createdAt?: string }).createdAt)}
                </p>
                {showDiff && (
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    <div className="rounded-lg px-3 py-2 text-[12px]" style={{ backgroundColor: "var(--bg-secondary)", color: "var(--text-secondary)" }}>
                      <span className="tl-label !text-[10px]">Antes</span>
                      <p className="mt-0.5 break-words line-through decoration-[var(--text-muted)]">
                        {formatHistoryValue(entry.action, entry.previousValue)}
                      </p>
                    </div>
                    <div className="rounded-lg px-3 py-2 text-[12px]" style={{ backgroundColor: "var(--accent-soft)", color: "var(--text-primary)" }}>
                      <span className="tl-label !text-[10px]" style={{ color: "var(--accent)" }}>Ahora</span>
                      <p className="mt-0.5 break-words">{formatHistoryValue(entry.action, entry.newValue)}</p>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex items-center justify-between gap-2 mt-4">
        {historyLimit < history.length ? (
          <button type="button" onClick={() => setHistoryLimit((l) => l + 5)} className="tl-btn tl-btn-secondary">
            Ver más
          </button>
        ) : (
          <span />
        )}
        <Link href="/history" className="text-[12px] font-medium hover:underline" style={{ color: "var(--text-link)" }}>
          Ver todo el historial
        </Link>
      </div>
    </div>
  );

  const reportsBlock = (
    <Block
      icon={<ClipboardList size={15} />}
      label="Reportes vinculados"
      count={taskReports.length}
    >
      {taskReports.length === 0 ? (
        <p
          className="text-[13px] px-1"
          style={{ color: "var(--text-tertiary)" }}
        >
          Ningún reporte técnico está vinculado a esta tarea.
        </p>
      ) : (
        <ul className="space-y-2">
          {taskReports.map((r) => {
            const color = REPORT_RESULT_COLORS[r.result] ?? "#6b7280";
            return (
              <li
                key={r.id}
                className="tl-card flex items-center gap-3 p-3"
                style={{ boxShadow: "none" }}
              >
                <span
                  className="tl-badge flex-shrink-0"
                  style={{ backgroundColor: `${color}1a`, color }}
                >
                  {REPORT_RESULT_LABELS[r.result] ?? r.result}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className="text-[13px] font-medium truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {r.clientNameOrCode}
                  </p>
                  <p
                    className="text-[11px] truncate"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {r.createdByName} · {formatReportServiceDate(r.serviceDate)}
                    {r.submissionStatus === "uploading"
                      ? " · Envío incompleto"
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/reports/${r.id}`)}
                  className="tl-btn tl-btn-secondary flex-shrink-0 !h-8 !px-3 !text-[12px]"
                >
                  Ver reporte
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Block>
  );

  const activityBlock = (
    <section className="min-w-0">
      <div className="tl-tabs mb-4" role="tablist" aria-label="Actividad de la tarea">
        <button
          type="button"
          role="tab"
          aria-selected={activityTab === "comments"}
          onClick={() => setActivityTab("comments")}
          className="tl-tab"
        >
          <MessageSquare size={14} /> Comentarios
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activityTab === "history"}
          onClick={() => setActivityTab("history")}
          className="tl-tab"
        >
          <History size={14} /> Historial
          {history.length > 0 && <span className="tl-tab-count">{history.length}</span>}
        </button>
      </div>
      {activityTab === "comments" ? (
        <TaskComments taskId={task.id} listId={task.listId} memberNames={memberNames} />
      ) : (
        historyList
      )}
    </section>
  );

  // ─── PANEL CONTENT ─────────────────────────────────────────────
  const panelContent = (
    <div className="relative flex flex-col h-full min-h-0" style={{ backgroundColor: "var(--bg-card)" }}>
      {/* Header */}
      <header
        className="flex-shrink-0 flex items-center gap-2 pl-4 pr-2 sm:pl-6 sm:pr-3 h-14 border-b"
        style={{ borderColor: "var(--border-color)" }}
      >
        <span className="tl-badge" style={{ backgroundColor: status.bg, color: status.color }}>
          {isCompleted ? <Check size={12} strokeWidth={3} /> : <span className="tl-dot" style={{ backgroundColor: status.color }} />}
          {status.label}
        </span>
        {activePriority && (
          <span className="tl-badge hidden min-[380px]:inline-flex" style={{ backgroundColor: "var(--bg-secondary)", color: "var(--text-secondary)" }}>
            <span className="tl-dot" style={{ backgroundColor: activePriority.color }} />
            {activePriority.label}
          </span>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <button type="button" onClick={handleCopyTask} title="Copiar para compartir" aria-label="Copiar para compartir" className="tl-icon-btn">
            <Copy size={17} />
          </button>
          {(canArchive || canDelete) && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                title="Más acciones"
                aria-label="Más acciones"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="tl-icon-btn"
                data-active={menuOpen}
              >
                <MoreHorizontal size={18} />
              </button>
              <AnimatePresence>
                {menuOpen && (
                  <>
                    <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-40 cursor-default" onClick={() => setMenuOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      role="menu"
                      className="tl-menu absolute right-0 top-full mt-1.5 z-50 origin-top-right"
                    >
                      {canArchive && (
                        <button
                          type="button"
                          role="menuitem"
                          className="tl-menu-item"
                          onClick={() => {
                            setMenuOpen(false);
                            handleArchive();
                          }}
                        >
                          <Archive size={15} style={{ color: "var(--text-tertiary)" }} /> Archivar tarea
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          role="menuitem"
                          className="tl-menu-item tl-menu-item-danger"
                          onClick={() => {
                            setMenuOpen(false);
                            setShowDeleteConfirm(true);
                          }}
                        >
                          <Trash2 size={15} /> Eliminar tarea
                        </button>
                      )}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          )}
          <span className="w-px h-5 mx-1" style={{ backgroundColor: "var(--border-color)" }} aria-hidden />
          <button type="button" onClick={onClose} title="Cerrar (Esc)" aria-label="Cerrar" className="tl-icon-btn">
            <X size={19} />
          </button>
        </div>
      </header>

      {/* Body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain"
        style={{ touchAction: "pan-y", WebkitOverflowScrolling: "touch" }}
      >
        <div className={cn(isWide && "grid grid-cols-[minmax(0,1fr)_344px] min-h-full")}>
          <div
            className="px-4 sm:px-6 pt-5 space-y-7 min-w-0"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 40px)" }}
          >
            <div>
              {titleBlock}
              <p className="mt-2 text-[12px] flex items-center gap-1.5 flex-wrap" style={{ color: "var(--text-tertiary)" }}>
                <Clock size={12} />
                Creada {timeAgo(task.createdAt)} por
                <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
                  {resolveName(task.createdBy)}
                </span>
              </p>
            </div>

            {!isWide && (
              <div className="tl-card p-4 space-y-5" style={{ boxShadow: "none" }}>
                {propertyBlocks}
              </div>
            )}

            {descriptionBlock}
            {attachmentsBlock}
            {reportsBlock}
            {activityBlock}
          </div>

          {isWide && (
            <aside
              className="border-l px-5 py-5 space-y-6 min-w-0"
              style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-primary)" }}
              aria-label="Propiedades de la tarea"
            >
              {propertyBlocks}
            </aside>
          )}
        </div>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.12 }}
            role="status"
            className="absolute left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg text-[13px] font-medium shadow-[var(--shadow-toast)] flex items-center gap-2 max-w-[calc(100%-2rem)]"
            style={{
              bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)",
              backgroundColor: "var(--bg-tooltip)",
              color: "var(--text-inverse)",
            }}
          >
            <Check size={14} style={{ color: "var(--text-success)" }} />
            <span className="truncate">{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  // Portal rendering
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[9000]"
            style={{ backgroundColor: "var(--bg-modal-overlay)", backdropFilter: "blur(2px)" }}
            onClick={onClose}
            aria-hidden
          />

          {isDesktop ? (
            <motion.div
              key="task-panel-desktop"
              role="dialog"
              aria-modal="true"
              aria-label={task.title}
              initial={{ x: 32, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 32, opacity: 0 }}
              transition={{ type: "spring", damping: 34, stiffness: 340 }}
              className="fixed top-2 bottom-2 right-2 z-[9001] overflow-hidden rounded-2xl shadow-[var(--shadow-modal)]"
              style={{
                width: isWide ? "min(1040px, calc(100vw - 96px))" : "min(640px, calc(100vw - 16px))",
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-color)",
              }}
            >
              {panelContent}
            </motion.div>
          ) : (
            <motion.div
              key="task-panel-mobile"
              role="dialog"
              aria-modal="true"
              aria-label={task.title}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 34, stiffness: 340 }}
              className="fixed inset-0 z-[9001] flex flex-col overflow-hidden"
              style={{
                width: "100vw",
                height: "100dvh",
                backgroundColor: "var(--bg-card)",
                paddingTop: "env(safe-area-inset-top, 0px)",
                touchAction: "pan-y",
              }}
            >
              {panelContent}
            </motion.div>
          )}

          <AttachmentViewer
            open={viewerIndex !== null}
            items={viewerItems}
            index={viewerIndex ?? 0}
            onClose={() => setViewerIndex(null)}
            onDelete={canEdit ? deleteFromViewer : undefined}
          />

          <ConfirmDeleteDialog
            isOpen={attachmentToDelete !== null}
            onClose={() => !deletingAttachment && setAttachmentToDelete(null)}
            onConfirm={confirmDeleteAttachment}
            loading={deletingAttachment}
            title="Eliminar archivo"
            message={
              <>
                ¿Eliminar &quot;{attachmentToDelete?.name}&quot;? Esta acción no se puede deshacer.
              </>
            }
          />

          <ReminderPicker
            isOpen={reminderPickerOpen}
            onClose={() => setReminderPickerOpen(false)}
            onSelect={handleReminderSelect}
            currentReminders={task.reminders}
            taskDueDate={task.dueDate}
            taskDueTime={task.dueTime}
            teamMembers={assignOptions
              .filter((o) => o.userId)
              .map((o) => ({ userId: o.userId, name: o.name }))}
          />
          <DueDatePicker
            isOpen={datePickerOpen}
            onClose={() => setDatePickerOpen(false)}
            onSelect={(date) => {
              handleQuickDate(date);
              flushPending();
            }}
            selectedDate={task.dueDate}
          />

          <ConfirmDeleteDialog
            isOpen={showDeleteConfirm}
            onClose={() => setShowDeleteConfirm(false)}
            onConfirm={handleDelete}
            loading={isDeleting}
            title="Eliminar tarea"
            message={
              <>
                ¿Eliminar &quot;{task.title}&quot;? Esta acción no se puede deshacer.
              </>
            }
          />
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
