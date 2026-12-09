"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import Button from "@/components/ui/Button";
import { useAuthStore } from "@/stores/authStore";
import { useReportStore } from "@/stores/reportStore";
import { useListStore } from "@/stores/listStore";
import { useTeamStore } from "@/stores/teamStore";
import {
  UploadController,
  isUploadCancelled,
  runUploadQueue,
  uploadReportEvidence,
  type ReportEvidenceUploadResult,
} from "@/lib/storage";
import {
  subscribeToListTasks,
  verifyTechnicianReportSaved,
} from "@/lib/firestore";
import FilePickerButtons, { useIsTouchDevice } from "@/components/attachments/FilePickerButtons";
import PendingFilesGrid, {
  type PendingFileItem,
} from "@/components/attachments/PendingFilesGrid";
import {
  focusFirstInvalidField,
  notifyInvalidFields,
} from "@/lib/formValidation";
import { showToast } from "@/stores/toastStore";
import type { Unsubscribe as FsUnsubscribe } from "firebase/firestore";
import type {
  Task,
  ServiceType,
  ReportResult,
  ReportEvidence,
} from "@/types";
import {
  X,
  MapPin,
  Camera,
  AlertCircle,
  Loader2,
  Search,
  ChevronRight,
  ExternalLink,
  Link2,
  ClipboardList,
  UserRound,
  Clock,
  ImagePlus,
  CheckCircle2,
  LocateFixed,
  Send,
} from "lucide-react";
import UploadErrorDialog, { type UploadFailure } from "@/components/ui/UploadErrorDialog";
import { motion, AnimatePresence } from "framer-motion";

interface CreateReportFormProps {
  onSuccess?: () => void;
  onCancel?: () => void;
  defaultTaskId?: string;
}

const SERVICE_TYPES: ServiceType[] = [
  "INSTALACION",
  "AVERIA",
  "REVISION",
  "RETIRO",
  "CAMBIO_DE_CABLE",
  "CAMBIO_DE_TERMINAL",
  "CAMBIO_ROUTER",
  "TRASLADO",
  "OTROS",
];

const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  INSTALACION: "Instalación",
  AVERIA: "Avería",
  REVISION: "Revisión",
  RETIRO: "Retiro",
  CAMBIO_DE_CABLE: "Cambio de cable",
  CAMBIO_DE_TERMINAL: "Cambio de terminal",
  CAMBIO_ROUTER: "Cambio de router",
  TRASLADO: "Traslado",
  OTROS: "Otros",
};

const RESULT_LABELS: Record<ReportResult, string> = {
  TERMINADO: "Terminado",
  PENDIENTE: "Pendiente",
  NO_SE_PUDO_REALIZAR: "No se pudo realizar",
  OTROS: "Otros",
};

const RESULTS: ReportResult[] = [
  "TERMINADO",
  "PENDIENTE",
  "NO_SE_PUDO_REALIZAR",
  "OTROS",
];

interface PendingFile {
  id: string;
  file: File;
  progress: number;
  uploading?: boolean;
  paused?: boolean;
  canceled?: boolean;
  error?: string;
  evidence?: ReportEvidence; // set once uploaded to Storage
}

interface SelectedTask {
  id: string;
  title: string;
  listId: string;
  listName: string;
  teamId?: string;
}

function toLocalISODate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function genFileId() {
  return `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatDuration(arrival?: string, departure?: string): string | null {
  if (!arrival || !departure) return null;
  const [ah, am] = arrival.split(":").map(Number);
  const [dh, dm] = departure.split(":").map(Number);
  if ([ah, am, dh, dm].some(isNaN)) return null;
  let mins = dh * 60 + dm - (ah * 60 + am);
  if (mins < 0) mins += 24 * 60; // overnight service
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

// Accepts a Google Maps URL or raw "lat,lng" coordinates; returns a usable
// maps URL or null when the input is neither.
function resolveMapsUrl(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(v)) {
    return `https://www.google.com/maps?q=${v.replace(/\s/g, "")}`;
  }
  try {
    const u = new URL(v.startsWith("http") ? v : `https://${v}`);
    const host = u.hostname.toLowerCase();
    const isMaps =
      host.includes("google.") ||
      host === "maps.app.goo.gl" ||
      host.endsWith("goo.gl") ||
      host.includes("maps");
    return isMaps ? u.toString() : null;
  } catch {
    return null;
  }
}

export default function CreateReportForm({
  onSuccess,
  onCancel,
  defaultTaskId,
}: CreateReportFormProps) {
  const { user } = useAuthStore();
  const { createReport, updateReport } = useReportStore();
  const { lists } = useListStore();
  const { teams } = useTeamStore();

  // ---- Form state ----
  const [serviceDate, setServiceDate] = useState(() =>
    toLocalISODate(new Date()),
  );
  const [reportTime, setReportTime] = useState(() =>
    new Date().toTimeString().slice(0, 5),
  );
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [serviceType, setServiceType] = useState<ServiceType>("INSTALACION");
  const [serviceTypeOther, setServiceTypeOther] = useState("");
  const [arrivalTime, setArrivalTime] = useState("");
  const [departureTime, setDepartureTime] = useState("");
  const [amountCharged, setAmountCharged] = useState("");
  const [locationGPS, setLocationGPS] = useState("");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [result, setResult] = useState<ReportResult>("TERMINADO");
  const [resultOther, setResultOther] = useState("");
  const [declarationConfirmed, setDeclarationConfirmed] = useState(false);
  const [linkedTask, setLinkedTask] = useState<SelectedTask | undefined>(
    undefined,
  );
  const [reportTeamId, setReportTeamId] = useState<string | undefined>(
    undefined,
  );

  // ---- Multi-file state ----
  const [locationPhotos, setLocationPhotos] = useState<PendingFile[]>([]);
  const [workFiles, setWorkFiles] = useState<PendingFile[]>([]);
  const uploadControllers = useRef(new Map<string, UploadController>());

  // ---- Task picker state ----
  const [showTaskPicker, setShowTaskPicker] = useState(false);
  const [pickerTeamId, setPickerTeamId] = useState<string | null>(null);
  const [pickerListId, setPickerListId] = useState<string | null>(null);
  const [pickerTasks, setPickerTasks] = useState<Task[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [taskSearch, setTaskSearch] = useState("");
  const taskUnsubRef = useRef<FsUnsubscribe | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittedReportIdRef = useRef<string | null>(null);
  // Submit / upload failures are shown in a modal (never over previews)
  const [submitError, setSubmitError] = useState<{
    title: string;
    message: string;
    failures?: UploadFailure[];
    canRetry: boolean;
  } | null>(null);
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});

  const clearFieldError = (key: string) =>
    setValidationErrors((v) => (v[key] ? { ...v, [key]: "" } : v));

  const isTouch = useIsTouchDevice();
  const locationPhotoRef = useRef<HTMLInputElement>(null);
  const workEvidenceRef = useRef<HTMLInputElement>(null);

  // User's teams (store already filters to teams the user belongs to)
  const userTeams = useMemo(
    () => teams.filter((t) => t.memberIds?.includes(user?.id || "")),
    [teams, user?.id],
  );

  // Default report team: linked task's team, first user team, or undefined
  useEffect(() => {
    if (reportTeamId || userTeams.length === 0) return;
    setReportTeamId(userTeams[0].id);
  }, [userTeams, reportTeamId]);

  // Default task link
  useEffect(() => {
    if (defaultTaskId && !linkedTask) {
      // Resolve title async via lists/tasks stores is complex; keep id and
      // let the picker fill details. Store minimal selection.
      setLinkedTask({
        id: defaultTaskId,
        title: "Tarea vinculada",
        listId: "",
        listName: "",
      });
    }
  }, [defaultTaskId, linkedTask]);

  // ---- File helpers ----
  const makePendingFiles = (files: FileList | File[] | null, kind: "photo" | "work") => {
    if (!files?.length) return;
    // Skip files already selected (same name, size and date)
    const key = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
    const existing = new Set(
      (kind === "photo" ? locationPhotos : workFiles).map((p) => key(p.file)),
    );
    const items: PendingFile[] = [];
    Array.from(files).forEach((file) => {
      const k = key(file);
      if (existing.has(k)) return;
      existing.add(k);
      items.push({ id: genFileId(), file, progress: 0 });
    });
    if (!items.length) return;
    if (kind === "photo") {
      setLocationPhotos((prev) => [...prev, ...items]);
      setValidationErrors((v) => ({ ...v, locationPhotos: "" }));
    } else {
      setWorkFiles((prev) => [...prev, ...items]);
      setValidationErrors((v) => ({ ...v, workEvidence: "" }));
    }
  };

  const setFileState = (id: string, update: Partial<PendingFile>) => {
    const apply = (list: PendingFile[]) =>
      list.map((f) => (f.id === id ? { ...f, ...update } : f));
    setLocationPhotos(apply);
    setWorkFiles(apply);
  };
  const pauseFile = (id: string) => {
    uploadControllers.current.get(id)?.pause();
    setFileState(id, { paused: true });
  };
  const resumeFile = (id: string) => {
    uploadControllers.current.get(id)?.resume();
    setFileState(id, { paused: false });
  };
  const cancelFile = (id: string) => uploadControllers.current.get(id)?.cancel();

  const removePendingFile = (kind: "photo" | "work", id: string) => {
    if (kind === "photo") setLocationPhotos((prev) => prev.filter((f) => f.id !== id));
    else setWorkFiles((prev) => prev.filter((f) => f.id !== id));
  };

  // ---- GPS / Maps ----
  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError("Tu navegador no permite obtener la ubicación. Pega un enlace de Google Maps.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setLocationGPS(
          `https://www.google.com/maps?q=${latitude},${longitude}`,
        );
        setLocationError(null);
      },
      () => {
        setLocationError(
          "No se pudo obtener la ubicación. Activa el GPS o pega un enlace de Google Maps.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const mapsUrl = useMemo(() => resolveMapsUrl(locationGPS), [locationGPS]);

  // ---- Task picker ----
  const pickerLists = useMemo(
    () =>
      pickerTeamId
        ? lists.filter((l) => l.teamId === pickerTeamId)
        : lists.filter((l) => !l.teamId),
    [lists, pickerTeamId],
  );

  useEffect(() => {
    if (!showTaskPicker) return;
    if (!pickerTeamId && userTeams.length > 0) {
      setPickerTeamId(userTeams[0].id);
    }
    if (!pickerListId && pickerLists.length > 0) {
      setPickerListId(pickerLists[0].id);
    }
  }, [showTaskPicker, pickerTeamId, pickerLists, userTeams]);

  // Real-time tasks subscription for the selected list
  useEffect(() => {
    if (!showTaskPicker || !pickerListId) {
      setPickerTasks([]);
      return;
    }
    setPickerLoading(true);
    taskUnsubRef.current?.();
    taskUnsubRef.current = subscribeToListTasks(pickerListId, (tasks) => {
      setPickerTasks(tasks);
      setPickerLoading(false);
    });
    return () => {
      taskUnsubRef.current?.();
      taskUnsubRef.current = null;
    };
  }, [showTaskPicker, pickerListId]);

  const filteredPickerTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    if (!q) return pickerTasks;
    return pickerTasks.filter((t) => t.title.toLowerCase().includes(q));
  }, [pickerTasks, taskSearch]);

  const selectTask = (task: Task) => {
    const list = lists.find((l) => l.id === task.listId);
    setLinkedTask({
      id: task.id,
      title: task.title,
      listId: task.listId,
      listName: list?.name || "Lista",
      teamId: list?.teamId || pickerTeamId || undefined,
    });
    if (list?.teamId) setReportTeamId(list.teamId);
    setShowTaskPicker(false);
  };

  // ---- Validation ----
  /** Returns the number of invalid fields (0 = valid). */
  const validateForm = (): number => {
    const errors: Record<string, string> = {};

    if (!serviceDate)
      errors.serviceDate = "Selecciona la fecha del servicio";
    if (!clientName.trim())
      errors.clientName = "Introduce el nombre o el código del cliente";
    if (!clientPhone.trim()) errors.clientPhone = "Introduce el teléfono del cliente";
    else if (clientPhone.replace(/\D/g, "").length < 7)
      errors.clientPhone = "Introduce un número de teléfono válido";
    if (locationPhotos.length === 0)
      errors.locationPhotos = "Añade al menos una fotografía del lugar";
    if (!serviceType) errors.serviceType = "Selecciona el tipo de trabajo realizado";
    if (serviceType === "OTROS" && !serviceTypeOther.trim()) {
      errors.serviceTypeOther = "Describe el tipo de trabajo realizado";
    }
    if (!arrivalTime) errors.arrivalTime = "Introduce una hora de llegada válida";
    if (!departureTime)
      errors.departureTime = "Introduce una hora de salida válida";
    if (locationGPS.trim() && !mapsUrl) {
      errors.locationGPS =
        "Ingresa un enlace válido de Google Maps o coordenadas";
    }
    if (workFiles.length === 0)
      errors.workEvidence = "Adjunta al menos una fotografía o un video del trabajo realizado";
    if (!result) errors.result = "Selecciona el resultado del servicio";
    if (result === "OTROS" && !resultOther.trim()) {
      errors.resultOther = "Describe el resultado del servicio";
    }
    if (!declarationConfirmed) {
      errors.declaration = "Confirma la declaración para enviar el reporte";
    }

    if (arrivalTime && departureTime) {
      const [arrH, arrM] = arrivalTime.split(":").map(Number);
      const [depH, depM] = departureTime.split(":").map(Number);
      const arrMinutes = arrH * 60 + arrM;
      const depMinutes = depH * 60 + depM;
      if (depMinutes < arrMinutes && depMinutes > arrMinutes - 12 * 60) {
        errors.departureTime =
          "La hora de salida parece anterior a la de llegada";
      }
    }

    setValidationErrors(errors);
    return Object.keys(errors).length;
  };

  // ---- Submit ----
  const submittingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submittingRef.current) return; // no double submit
    setSubmitError(null);

    if (!user) {
      setSubmitError({
        title: "Inicia sesión",
        message: "Debes iniciar sesión para enviar un reporte.",
        canRetry: false,
      });
      return;
    }
    const invalidCount = validateForm();
    if (invalidCount > 0) {
      focusFirstInvalidField(formRef.current);
      notifyInvalidFields(invalidCount);
      return;
    }

    // Read-only members cannot submit reports
    const reportTeam = userTeams.find((t) => t.id === reportTeamId);
    const myRole =
      reportTeam?.owner === user.id
        ? "owner"
        : reportTeam?.members?.find((m) => m.userId === user.id)?.role;
    if (reportTeam && myRole === "viewer") {
      setSubmitError({
        title: "No puedes enviar este reporte",
        message: "Tu rol en este equipo es de solo lectura. Pide a un administrador que cambie tu rol.",
        canRetry: false,
      });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    const reportPayload = {
      createdBy: user.id,
      createdByName: user.name,
      reportTime,
      serviceDate,
      serviceType,
      serviceTypeOther:
        serviceType === "OTROS" ? serviceTypeOther : undefined,
      clientNameOrCode: clientName.trim(),
      clientPhone: clientPhone.trim(),
      arrivalTime,
      departureTime,
      amountCharged: amountCharged ? parseFloat(amountCharged) : undefined,
      locationGPS: mapsUrl || locationGPS.trim(),
      result,
      resultOther: result === "OTROS" ? resultOther : undefined,
      declarationConfirmed: true,
      declarationConfirmedAt: new Date().toISOString(),
      linkedTaskId: linkedTask?.id,
      linkedTaskTitle: linkedTask?.title,
      linkedTaskListName: linkedTask?.listName || undefined,
      linkedTaskListId: linkedTask?.listId || undefined,
      teamId: reportTeamId,
    };

    const patch = (kind: "photo" | "work", id: string, update: Partial<PendingFile>) => {
      const apply = (list: PendingFile[]) =>
        list.map((f) => (f.id === id ? { ...f, ...update } : f));
      if (kind === "photo") setLocationPhotos(apply);
      else setWorkFiles(apply);
    };

    try {
      // 1) The report document must exist before uploading: Storage rules
      //    verify that the uploader is its creator. On retry the SAME report
      //    is reused, so no duplicate report or orphan files are created.
      let reportId = submittedReportIdRef.current;
      if (reportId) {
        await updateReport(reportId, { ...reportPayload, submissionStatus: "uploading" });
      } else {
        reportId = await createReport({
          ...reportPayload,
          evidences: [],
          submissionStatus: "uploading",
        });
        submittedReportIdRef.current = reportId;
      }

      // 2) Upload every file not uploaded yet. A failure does not stop the
      //    others; results are collected locally (state updates are async).
      const allFiles = [
        ...locationPhotos.map((item) => ({ item, kind: "photo" as const, type: "location_photo" as const })),
        ...workFiles.map((item) => ({ item, kind: "work" as const, type: "work_evidence" as const })),
      ];
      const uploaded = new Map<string, ReportEvidence>();
      const failures: Array<{ name: string; message: string }> = [];

      allFiles.forEach(({ item }) => {
        if (item.evidence) uploaded.set(item.id, item.evidence); // done on a previous attempt
      });
      // Up to 3 files at a time; each can be paused or cancelled.
      await runUploadQueue(
        allFiles.filter(({ item }) => !item.evidence),
        3,
        async ({ item, kind, type }) => {
          const controller = new UploadController();
          uploadControllers.current.set(item.id, controller);
          patch(kind, item.id, {
            uploading: true,
            paused: false,
            canceled: false,
            progress: 0,
            error: undefined,
          });
          try {
            const up: ReportEvidenceUploadResult = await uploadReportEvidence(
              reportId,
              type,
              item.file,
              (p) => patch(kind, item.id, { progress: p }),
              controller,
            );
            const evidence: ReportEvidence = {
              id: `${type}-${item.id}`,
              type,
              url: up.url,
              storagePath: up.storagePath,
              fileName: up.fileName,
              fileType: up.fileType,
              fileSize: up.fileSize,
              ...(up.thumbUrl ? { thumbUrl: up.thumbUrl, thumbStoragePath: up.thumbStoragePath } : {}),
              ...(up.previewUrl
                ? { previewUrl: up.previewUrl, previewStoragePath: up.previewStoragePath }
                : {}),
              uploadedAt: new Date().toISOString(),
            };
            uploaded.set(item.id, evidence);
            patch(kind, item.id, { uploading: false, paused: false, progress: 100, evidence });
          } catch (err) {
            if (isUploadCancelled(err)) {
              failures.push({ name: item.file.name, message: "Subida cancelada." });
              patch(kind, item.id, { uploading: false, paused: false, canceled: true, progress: 0 });
              return;
            }
            const isPhoto = item.file.type.startsWith("image/");
            const message =
              err instanceof Error && err.message
                ? err.message
                : isPhoto
                  ? "No se pudo subir esta fotografía. Inténtalo nuevamente."
                  : "No se pudo subir este archivo. Inténtalo nuevamente.";
            failures.push({ name: item.file.name, message });
            patch(kind, item.id, { uploading: false, paused: false, error: message });
          } finally {
            uploadControllers.current.delete(item.id);
          }
        },
      );

      // 3) Persist the evidence that IS uploaded (keeps progress on retry)
      const evidences = allFiles
        .map(({ item }) => uploaded.get(item.id))
        .filter((ev): ev is ReportEvidence => !!ev);
      await updateReport(reportId, {
        evidences,
        submissionStatus: failures.length ? "uploading" : "complete",
      });

      if (failures.length > 0) {
        setSubmitError({
          title:
            failures.length === 1
              ? "No se pudo subir un archivo"
              : `No se pudieron subir ${failures.length} archivos`,
          message:
            "El reporte aún no se envió. Tus datos y los archivos ya subidos se conservan; pulsa Reintentar para subir los que faltan.",
          failures,
          canRetry: true,
        });
        return;
      }

      // 4) Only confirm after reading the report back from the server
      const check = await verifyTechnicianReportSaved(reportId);
      if (!check.exists || check.evidenceCount !== evidences.length || check.status !== "complete") {
        throw new Error("No se pudo confirmar que el reporte se guardó. Inténtalo nuevamente.");
      }

      submittedReportIdRef.current = null;
      resetForm();
      showToast({ variant: "success", message: "Reporte enviado correctamente" });
      onSuccess?.();
    } catch (err) {
      console.error("[handleSubmit] Error:", err);
      const code = (err as { code?: string })?.code;
      const message =
        code === "permission-denied"
          ? "No tienes permiso para enviar reportes en este equipo."
          : code === "unavailable"
            ? "Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo."
            : err instanceof Error
              ? err.message
              : "No se pudo enviar el reporte.";
      setSubmitError({
        title: "No se pudo enviar el reporte",
        message: `${message} Tus datos y archivos se conservan.`,
        canRetry: code !== "permission-denied",
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setServiceDate(toLocalISODate(new Date()));
    setReportTime(new Date().toTimeString().slice(0, 5));
    setClientName("");
    setClientPhone("");
    setServiceType("INSTALACION");
    setServiceTypeOther("");
    setArrivalTime("");
    setDepartureTime("");
    setAmountCharged("");
    setLocationGPS("");
    setLocationError(null);
    setResult("TERMINADO");
    setResultOther("");
    setDeclarationConfirmed(false);
    setLinkedTask(undefined);
    setLocationPhotos([]);
    setWorkFiles([]);
    setValidationErrors({});
    setSubmitError(null);
    if (locationPhotoRef.current) locationPhotoRef.current.value = "";
    if (workEvidenceRef.current) workEvidenceRef.current.value = "";
  };

  const duration = formatDuration(arrivalTime, departureTime);

  // Reusable file-grid renderer (real thumbnails, status, retry, viewer)
  const toGridItems = (files: PendingFile[]): PendingFileItem[] =>
    files.map((f) => ({
      id: f.id,
      file: f.file,
      progress: f.progress,
      error: f.error,
      status: f.evidence
        ? "done"
        : f.uploading
          ? f.paused
            ? "paused"
            : "uploading"
          : f.canceled
            ? "canceled"
            : f.error
              ? "error"
              : isSubmitting || submittedReportIdRef.current
                ? "pending"
                : undefined,
    }));

  // ---- Small presentational helpers (keep markup compact) ----
  const inputStyle = (invalid?: boolean): React.CSSProperties => ({
    border: invalid ? "1px solid var(--text-error)" : "1px solid var(--border-input)",
    backgroundColor: "var(--bg-input)",
    color: "var(--text-primary)",
  });
  const inputClass =
    "w-full h-11 px-3.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-shadow";

  const fieldError = (key: string) =>
    validationErrors[key] ? (
      <p data-field-error className="text-xs mt-1 flex items-start gap-1" style={{ color: "var(--text-error)" }}>
        <AlertCircle size={12} className="flex-shrink-0 mt-[1px]" />
        {validationErrors[key]}
      </p>
    ) : null;

  const label = (text: string, required?: boolean, hint?: string) => (
    <label className="block text-xs font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
      {text}
      {required && <span style={{ color: "var(--text-error)" }}> *</span>}
      {hint && <span className="font-normal" style={{ color: "var(--text-tertiary)" }}> · {hint}</span>}
    </label>
  );

  const section = (
    step: number,
    title: string,
    Icon: React.ComponentType<{ size?: number }>,
    children: React.ReactNode,
    aside?: React.ReactNode,
  ) => (
    <section
      className="rounded-2xl p-4 sm:p-5"
      style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-color)" }}
    >
      <header className="flex items-center gap-2.5 mb-4">
        <span
          className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: "var(--bg-secondary)", color: "var(--text-secondary)" }}
          aria-hidden
        >
          <Icon size={15} />
        </span>
        <h2 className="text-sm font-semibold flex-1 min-w-0" style={{ color: "var(--text-primary)" }}>
          <span className="sr-only">Paso {step}: </span>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  );

  // Single-choice chips (replace long selects; one tap to choose)
  const chips = <T extends string>(
    name: string,
    options: T[],
    labels: Record<T, string>,
    value: T,
    onChange: (v: T) => void,
    invalid?: boolean,
  ) => (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            role="radio"
            aria-checked={active}
            aria-invalid={invalid && !value ? true : undefined}
            onClick={() => onChange(opt)}
            className="h-9 px-3 rounded-full text-[13px] font-medium transition-colors active:scale-[0.98]"
            style={
              active
                ? { backgroundColor: "var(--text-link)", color: "#fff", border: "1px solid transparent" }
                : {
                    backgroundColor: "var(--bg-secondary)",
                    color: "var(--text-secondary)",
                    border: `1px solid ${invalid ? "var(--text-error)" : "var(--border-color)"}`,
                  }
            }
          >
            {labels[opt]}
          </button>
        );
      })}
    </div>
  );

  // Evidence picker: phones/tablets → Galería / Cámara; computers → a
  // compact drop zone (click or drag & drop). Previews right below.
  const evidencePicker = (
    kind: "photo" | "work",
    errorKey: string,
    files: PendingFile[],
  ) => {
    const invalid = !!validationErrors[errorKey];
    const accept = kind === "photo" ? "image/*" : "image/*,video/*";
    const inputRef = kind === "photo" ? locationPhotoRef : workEvidenceRef;
    return (
      <div data-field>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple
          onChange={(e) => {
            makePendingFiles(e.target.files, kind);
            e.target.value = "";
          }}
          className="hidden"
        />
        {isTouch ? (
          <div
            className="rounded-xl"
            style={invalid ? { outline: "1px dashed var(--text-error)", outlineOffset: 2 } : undefined}
          >
            <FilePickerButtons
              onFiles={(picked) => makePendingFiles(picked, kind)}
              allowDocuments={false}
              allowVideos={kind === "work"}
              disabled={isSubmitting}
              heightClassName="h-11"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = Array.from(e.dataTransfer.files).filter((f) =>
                kind === "photo"
                  ? f.type.startsWith("image/")
                  : f.type.startsWith("image/") || f.type.startsWith("video/"),
              );
              makePendingFiles(dropped, kind);
            }}
            disabled={isSubmitting}
            className="w-full h-14 rounded-xl border border-dashed flex items-center justify-center gap-2 text-sm transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
            style={{
              borderColor: invalid ? "var(--text-error)" : "var(--border-color)",
              backgroundColor: "var(--bg-secondary)",
              color: "var(--text-secondary)",
            }}
          >
            {kind === "photo" ? <Camera size={17} /> : <ImagePlus size={17} />}
            <span className="font-medium">
              {kind === "photo" ? "Añadir fotografías" : "Añadir fotos o videos"}
            </span>
            <span className="hidden sm:inline text-xs" style={{ color: "var(--text-tertiary)" }}>
              · o arrástralos aquí
            </span>
          </button>
        )}
        {files.length > 0 && (
          <div className="mt-2.5">
            <PendingFilesGrid
              items={toGridItems(files)}
              onRemove={isSubmitting ? undefined : (id) => removePendingFile(kind, id)}
              onRetry={isSubmitting ? undefined : () => void handleSubmit()}
              onPause={pauseFile}
              onResume={resumeFile}
              onCancel={cancelFile}
              columnsClassName="grid-cols-3 sm:grid-cols-5"
            />
          </div>
        )}
        {fieldError(errorKey)}
      </div>
    );
  };

  const totalFiles = locationPhotos.length + workFiles.length;
  const uploadedFiles = [...locationPhotos, ...workFiles].filter((f) => f.evidence).length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-3xl mx-auto px-3 py-4 sm:p-6"
    >
      <div className="mb-4 sm:mb-5">
        <h1 className="text-xl sm:text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
          Nuevo reporte técnico
        </h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
          {user?.name ? `${user.name} · ` : ""}Los campos con <span style={{ color: "var(--text-error)" }}>*</span> son obligatorios
        </p>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
        {/* 1 · Servicio */}
        {section(
          1,
          "Servicio",
          ClipboardList,
          <div className="space-y-4">
            {userTeams.length > 1 && (
              <div data-field>
                {label("Equipo del reporte", true)}
                <select
                  value={reportTeamId || ""}
                  onChange={(e) => setReportTeamId(e.target.value || undefined)}
                  className={inputClass}
                  style={inputStyle()}
                >
                  {userTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div data-field>
                {label("Fecha", true)}
                <input
                  type="date"
                  value={serviceDate}
                  onChange={(e) => { setServiceDate(e.target.value); clearFieldError("serviceDate"); }}
                  className={inputClass}
                  style={inputStyle(!!validationErrors.serviceDate)}
                />
                {fieldError("serviceDate")}
              </div>
              <div data-field>
                {label("Hora del reporte")}
                <input
                  type="time"
                  step={60}
                  value={reportTime}
                  onChange={(e) => setReportTime(e.target.value)}
                  className={inputClass}
                  style={inputStyle()}
                />
              </div>
            </div>

            <div data-field>
              {label("Tipo de trabajo", true)}
              {chips(
                "Tipo de trabajo",
                SERVICE_TYPES,
                SERVICE_TYPE_LABELS,
                serviceType,
                (v) => { setServiceType(v); clearFieldError("serviceType"); },
                !!validationErrors.serviceType,
              )}
              {fieldError("serviceType")}
            </div>

            {serviceType === "OTROS" && (
              <div data-field>
                {label("Describe el trabajo", true)}
                <textarea
                  value={serviceTypeOther}
                  onChange={(e) => { setServiceTypeOther(e.target.value); clearFieldError("serviceTypeOther"); }}
                  placeholder="¿Qué trabajo realizaste?"
                  rows={2}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-none"
                  style={inputStyle(!!validationErrors.serviceTypeOther)}
                />
                {fieldError("serviceTypeOther")}
              </div>
            )}
          </div>,
        )}

        {/* 2 · Cliente */}
        {section(
          2,
          "Cliente",
          UserRound,
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div data-field>
              {label("Nombre o código", true)}
              <input
                type="text"
                value={clientName}
                onChange={(e) => { setClientName(e.target.value); clearFieldError("clientName"); }}
                placeholder="Nombre del cliente"
                autoComplete="off"
                className={inputClass}
                style={inputStyle(!!validationErrors.clientName)}
              />
              {fieldError("clientName")}
            </div>
            <div data-field>
              {label("Teléfono", true)}
              <input
                type="tel"
                inputMode="tel"
                value={clientPhone}
                onChange={(e) => { setClientPhone(e.target.value); clearFieldError("clientPhone"); }}
                placeholder="809 000 0000"
                className={inputClass}
                style={inputStyle(!!validationErrors.clientPhone)}
              />
              {fieldError("clientPhone")}
            </div>
          </div>,
        )}

        {/* 3 · Horario y cobro */}
        {section(
          3,
          "Horario y cobro",
          Clock,
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div data-field>
                {label("Llegada", true)}
                <input
                  type="time"
                  step={60}
                  value={arrivalTime}
                  onChange={(e) => { setArrivalTime(e.target.value); clearFieldError("arrivalTime"); }}
                  className={inputClass}
                  style={inputStyle(!!validationErrors.arrivalTime)}
                />
                {fieldError("arrivalTime")}
              </div>
              <div data-field>
                {label("Salida", true)}
                <input
                  type="time"
                  step={60}
                  value={departureTime}
                  onChange={(e) => { setDepartureTime(e.target.value); clearFieldError("departureTime"); }}
                  className={inputClass}
                  style={inputStyle(!!validationErrors.departureTime)}
                />
                {fieldError("departureTime")}
              </div>
              <div data-field className="col-span-2 sm:col-span-1">
                {label("Monto cobrado", false, "opcional")}
                <input
                  type="number"
                  inputMode="decimal"
                  value={amountCharged}
                  onChange={(e) => setAmountCharged(e.target.value)}
                  placeholder="0.00"
                  step="0.01"
                  min="0"
                  className={inputClass}
                  style={inputStyle()}
                />
              </div>
            </div>
            {duration && (
              <p className="text-xs mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full" style={{ backgroundColor: "var(--bg-secondary)", color: "var(--text-secondary)" }}>
                <Clock size={12} /> Duración: {duration}
              </p>
            )}
          </>,
        )}

        {/* 4 · Ubicación y fotos del lugar */}
        {section(
          4,
          "Ubicación",
          MapPin,
          <div className="space-y-4">
            <div data-field>
              {label("Enlace de Google Maps o coordenadas", false, "opcional")}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={locationGPS}
                  onChange={(e) => {
                    setLocationGPS(e.target.value);
                    setLocationError(null);
                    clearFieldError("locationGPS");
                  }}
                  placeholder="https://maps.app.goo.gl/…"
                  className={`${inputClass} flex-1 min-w-0`}
                  style={inputStyle(!!validationErrors.locationGPS)}
                />
                <button
                  type="button"
                  onClick={getCurrentLocation}
                  className="h-11 px-3.5 rounded-xl flex items-center gap-1.5 text-sm font-medium flex-shrink-0 transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    color: "var(--text-link)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <LocateFixed size={16} />
                  <span>Mi ubicación</span>
                </button>
              </div>
              {locationError && (
                <p className="text-xs mt-1" style={{ color: "var(--text-error)" }}>
                  {locationError}
                </p>
              )}
              {!locationError && !validationErrors.locationGPS && locationGPS.trim() && !mapsUrl && (
                <p className="text-xs mt-1" style={{ color: "var(--text-error)" }}>
                  Ingresa un enlace válido de Google Maps o coordenadas
                </p>
              )}
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs mt-1.5 font-medium"
                  style={{ color: "var(--text-link)" }}
                >
                  <ExternalLink size={12} />
                  Abrir en Google Maps
                </a>
              )}
              {fieldError("locationGPS")}
            </div>

            <div>
              {label("Fotografías del lugar", true)}
              {evidencePicker("photo", "locationPhotos", locationPhotos)}
            </div>
          </div>,
        )}

        {/* 5 · Evidencias del trabajo */}
        {section(
          5,
          "Evidencias del trabajo",
          ImagePlus,
          <div>
            {label("Fotos y videos del trabajo realizado", true)}
            {evidencePicker("work", "workEvidence", workFiles)}
          </div>,
          workFiles.length > 0 ? (
            <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              {workFiles.length} {workFiles.length === 1 ? "archivo" : "archivos"}
            </span>
          ) : undefined,
        )}

        {/* 6 · Resultado */}
        {section(
          6,
          "Resultado",
          CheckCircle2,
          <div className="space-y-4">
            <div data-field>
              {chips(
                "Resultado",
                RESULTS,
                RESULT_LABELS,
                result,
                (v) => { setResult(v); clearFieldError("result"); },
                !!validationErrors.result,
              )}
              {fieldError("result")}
            </div>

            {result === "OTROS" && (
              <div data-field>
                {label("Describe el resultado", true)}
                <textarea
                  value={resultOther}
                  onChange={(e) => { setResultOther(e.target.value); clearFieldError("resultOther"); }}
                  placeholder="¿Cómo terminó el servicio?"
                  rows={2}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-none"
                  style={inputStyle(!!validationErrors.resultOther)}
                />
                {fieldError("resultOther")}
              </div>
            )}

            {/* Optional task link */}
            <div data-field>
              {label("Tarea vinculada", false, "opcional")}
              {linkedTask ? (
                <div
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl"
                  style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border-color)" }}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <Link2 size={15} className="flex-shrink-0" style={{ color: "var(--text-tertiary)" }} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {linkedTask.title}
                      </p>
                      <p className="text-xs truncate" style={{ color: "var(--text-tertiary)" }}>
                        {linkedTask.listName || "Tarea de Tasklyn"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLinkedTask(undefined)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 hover:bg-[var(--bg-hover)]"
                    style={{ color: "var(--text-secondary)" }}
                    aria-label="Quitar tarea vinculada"
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTaskPicker(true)}
                  className="w-full h-11 rounded-xl flex items-center justify-center gap-2 text-sm font-medium transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    color: "var(--text-link)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <Link2 size={15} />
                  Vincular a una tarea
                </button>
              )}
            </div>
          </div>,
        )}

        {/* Declaration + actions */}
        <div
          className="rounded-2xl p-4 sm:p-5 space-y-4"
          style={{ backgroundColor: "var(--bg-card)", border: "1px solid var(--border-color)" }}
        >
          <div data-field>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={declarationConfirmed}
                onChange={(e) => { setDeclarationConfirmed(e.target.checked); clearFieldError("declaration"); }}
                className="mt-0.5 w-5 h-5 rounded flex-shrink-0"
                style={{ accentColor: "var(--text-link)" }}
                aria-invalid={validationErrors.declaration ? true : undefined}
              />
              <span className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Declaro que la información y las evidencias adjuntas corresponden al
                trabajo realizado. <span style={{ color: "var(--text-error)" }}>*</span>
              </span>
            </label>
            {fieldError("declaration")}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
            {onCancel && (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={onCancel}
                disabled={isSubmitting}
                className="w-full sm:w-auto"
              >
                Cancelar
              </Button>
            )}
            <Button
              type="submit"
              size="lg"
              disabled={isSubmitting}
              className="w-full sm:w-auto sm:min-w-[180px]"
              icon={isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            >
              {isSubmitting
                ? totalFiles > 0
                  ? `Subiendo ${uploadedFiles}/${totalFiles}…`
                  : "Enviando…"
                : "Enviar reporte"}
            </Button>
          </div>
        </div>
      </form>

      <UploadErrorDialog
        isOpen={!!submitError}
        title={submitError?.title}
        message={submitError?.message}
        failures={submitError?.failures}
        retrying={isSubmitting}
        onClose={() => setSubmitError(null)}
        onRetry={
          submitError?.canRetry
            ? () => {
                setSubmitError(null);
                void handleSubmit();
              }
            : undefined
        }
      />

      {/* Task picker modal */}
      <AnimatePresence>
        {showTaskPicker && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[99998] bg-[var(--bg-modal-overlay)] backdrop-blur-sm"
              onClick={() => setShowTaskPicker(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className="fixed inset-x-0 bottom-0 sm:inset-0 z-[99999] flex items-end sm:items-center justify-center sm:p-4"
            >
              <div
                className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden"
                style={{
                  backgroundColor: "var(--bg-modal)",
                  border: "1px solid var(--border-color)",
                  maxHeight: "min(560px, calc(100dvh - 32px))",
                  boxShadow: "var(--shadow-modal)",
                }}
              >
                {/* Header */}
                <div
                  className="flex items-center justify-between px-5 py-4 border-b flex-shrink-0"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  <div className="flex items-center gap-2">
                    <Link2
                      size={18}
                      style={{ color: "var(--text-secondary)" }}
                    />
                    <h3
                      className="text-base font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Seleccionar tarea
                    </h3>
                  </div>
                  <button
                    onClick={() => setShowTaskPicker(false)}
                    aria-label="Cerrar"
                    className="min-w-10 min-h-10 p-1.5 rounded-lg flex items-center justify-center"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="overflow-y-auto flex-1 p-4 space-y-3">
                  {/* Team selector */}
                  {userTeams.length > 0 && (
                    <div>
                      <label
                        className="text-xs font-medium mb-1.5 block"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Equipo
                      </label>
                      <select
                        value={pickerTeamId || ""}
                        onChange={(e) => {
                          setPickerTeamId(e.target.value || null);
                          setPickerListId(null);
                        }}
                        className="w-full h-11 px-3 rounded-xl text-sm"
                        style={{
                          border: "1px solid var(--border-input)",
                          backgroundColor: "var(--bg-input)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {userTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* List selector */}
                  <div>
                    <label
                      className="text-xs font-medium mb-1.5 block"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Lista
                    </label>
                    <select
                      value={pickerListId || ""}
                      onChange={(e) => setPickerListId(e.target.value || null)}
                      className="w-full h-11 px-3 rounded-xl text-sm"
                      style={{
                        border: "1px solid var(--border-input)",
                        backgroundColor: "var(--bg-input)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {pickerLists.length === 0 && (
                        <option value="">Sin listas</option>
                      )}
                      {pickerLists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Search */}
                  <div className="relative">
                    <Search
                      size={16}
                      className="absolute left-3 top-1/2 -translate-y-1/2"
                      style={{ color: "var(--text-tertiary)" }}
                    />
                    <input
                      type="text"
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      placeholder="Buscar tarea por nombre..."
                      className="w-full h-11 pl-9 pr-3 rounded-xl text-sm"
                      style={{
                        border: "1px solid var(--border-input)",
                        backgroundColor: "var(--bg-input)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>

                  {/* Tasks */}
                  {pickerLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2
                        size={24}
                        className="animate-spin"
                        style={{ color: "var(--text-tertiary)" }}
                      />
                    </div>
                  ) : filteredPickerTasks.length === 0 ? (
                    <p
                      className="text-sm text-center py-8"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {pickerListId
                        ? "No hay tareas en esta lista"
                        : "Selecciona una lista para ver sus tareas"}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredPickerTasks.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => selectTask(task)}
                          className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            backgroundColor: "var(--bg-secondary)",
                            border: "1px solid var(--border-color)",
                          }}
                        >
                          <div className="flex-1 min-w-0">
                            <p
                              className="text-sm font-medium truncate"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {task.title}
                            </p>
                            <p
                              className="text-xs"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {task.dueDate
                                ? `Vence: ${task.dueDate}`
                                : "Sin fecha"}
                            </p>
                          </div>
                          <span
                            className="text-xs font-medium px-2 py-1 rounded-full flex-shrink-0"
                            style={{
                              backgroundColor:
                                task.status === "completed"
                                  ? "rgba(22,163,74,0.12)"
                                  : "rgba(217,119,6,0.12)",
                              color:
                                task.status === "completed"
                                  ? "#16a34a"
                                  : "#d97706",
                            }}
                          >
                            {task.status === "completed"
                              ? "Completada"
                              : "Pendiente"}
                          </span>
                          <ChevronRight
                            size={16}
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

    </motion.div>
  );
}
