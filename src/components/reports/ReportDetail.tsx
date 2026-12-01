"use client";

import React, { useEffect, useState } from "react";
import { useReportStore } from "@/stores/reportStore";
import { useAuthStore } from "@/stores/authStore";
import { useTeamStore } from "@/stores/teamStore";
import { showToast } from "@/stores/toastStore";
import ConfirmDeleteDialog from "@/components/ui/ConfirmDeleteDialog";
import type { ServiceType, ReportResult, TechnicianReport } from "@/types";
import {
  ArrowLeft,
  MapPin,
  CheckCircle,
  AlertCircle,
  X,
  Download,
  Image as ImageIcon,
  Video,
  FileText,
  Link as LinkIcon,
  ExternalLink,
  Trash2,
  Loader2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Button from "@/components/ui/Button";

interface ReportDetailProps {
  reportId: string;
  onBack: () => void;
  onNavigateToTask?: (report: TechnicianReport) => void;
  onDeleted?: () => void;
}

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

const RESULT_COLORS: Record<ReportResult, string> = {
  TERMINADO: "#16a34a",
  PENDIENTE: "#d97706",
  NO_SE_PUDO_REALIZAR: "#dc2626",
  OTROS: "#6b7280",
};

export default function ReportDetail({
  reportId,
  onBack,
  onNavigateToTask,
  onDeleted,
}: ReportDetailProps) {
  const { user } = useAuthStore();
  const {
    getReport,
    currentReport,
    setCurrentReport,
    deleteReport,
    isLoading: storeLoading,
  } = useReportStore();
  const {
    getUserRoleInTeam,
    isTeamOwner,
    subscribeToMembersForTeam,
  } = useTeamStore();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    loadReport();
  }, [reportId]);

  const report = currentReport;

  // Keep team member roles fresh so delete permission resolves correctly.
  useEffect(() => {
    if (report?.teamId) subscribeToMembersForTeam(report.teamId);
  }, [report?.teamId, subscribeToMembersForTeam]);

  const canDelete = (() => {
    if (!report || !user) return false;
    if (report.createdBy === user.id) return true;
    const teamId = report.teamId;
    if (!teamId) return false;
    const role = getUserRoleInTeam(teamId, user.id);
    return role === "owner" || role === "admin" || isTeamOwner(teamId, user.id);
  })();

  const handleDelete = async () => {
    if (!report || deleting) return;
    setDeleting(true);
    try {
      await deleteReport(report);
      showToast({
        variant: "success",
        message: "Reporte eliminado correctamente",
      });
      setShowDeleteConfirm(false);
      if (onDeleted) onDeleted();
      else onBack();
    } catch (err) {
      console.error("[ReportDetail] delete failed:", err);
      const code = (err as { code?: string })?.code;
      showToast({
        variant: "error",
        message:
          code === "permission-denied"
            ? "No tienes permiso para eliminar este reporte"
            : "No se pudo eliminar el reporte. Inténtalo de nuevo.",
      });
    } finally {
      setDeleting(false);
    }
  };

  const loadReport = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getReport(reportId);
      if (!data) {
        setError(
          "No se encontró el reporte o ya no está disponible para tu cuenta.",
        );
      } else {
        setCurrentReport(data);
      }
    } catch (err) {
      console.error("[loadReport] Error:", err);
      setError("No se pudo cargar el reporte. Inténtalo de nuevo.");
    } finally {
      setIsLoading(false);
    }
  };

  // "YYYY-MM-DD" parsed as LOCAL date (new Date(str) treats it as UTC and
  // can show the previous day in negative-offset timezones)
  const formatServiceDate = (d?: string) => {
    if (!d) return "—";
    const [y, m, day] = d.split("-").map(Number);
    if (!y || !m || !day) return d;
    return new Date(y, m - 1, day).toLocaleDateString("es-DO", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  // "HH:MM" (24h) → "8:00 a. m." — never shows seconds
  const formatTime12 = (t?: string) => {
    if (!t) return "—";
    const [hStr, mStr] = t.split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr || "0", 10);
    if (isNaN(h)) return t;
    const ampm = h >= 12 ? "p. m." : "a. m.";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
  };

  const serviceDuration = (() => {
    if (!report?.arrivalTime || !report?.departureTime) return null;
    const [ah, am] = report.arrivalTime.split(":").map(Number);
    const [dh, dm] = report.departureTime.split(":").map(Number);
    if ([ah, am, dh, dm].some(isNaN)) return null;
    let mins = dh * 60 + dm - (ah * 60 + am);
    if (mins < 0) mins += 24 * 60;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h > 0 ? `${h} h ${m} min` : `${m} min`;
  })();

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const isVideo = (fileType: string) => fileType.startsWith("video/");
  const isImage = (fileType: string) => fileType.startsWith("image/");

  const mapsHref = report?.locationGPS
    ? report.locationGPS.startsWith("http")
      ? report.locationGPS
      : `https://www.google.com/maps?q=${encodeURIComponent(report.locationGPS)}`
    : null;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2
          size={32}
          className="animate-spin"
          style={{ color: "var(--text-tertiary)" }}
        />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="text-center py-12 px-4">
        <AlertCircle size={48} style={{ color: "var(--text-error)" }} />
        <p className="mt-4 text-sm" style={{ color: "var(--text-error)" }}>
          {error || "No se encontró el reporte"}
        </p>
        <Button variant="ghost" onClick={onBack} className="mt-4">
          Volver a reportes
        </Button>
      </div>
    );
  }

  const cardStyle: React.CSSProperties = {
    backgroundColor: "var(--bg-card)",
    border: "1px solid var(--border-color)",
  };

  const sectionTitle = (text: string) => (
    <h2
      className="text-xs font-semibold uppercase tracking-wider mb-3"
      style={{ color: "var(--text-tertiary)" }}
    >
      {text}
    </h2>
  );

  const field = (label: string, value: React.ReactNode) => (
    <div className="min-w-0">
      <p
        className="text-[11px] font-medium uppercase tracking-wide"
        style={{ color: "var(--text-tertiary)" }}
      >
        {label}
      </p>
      <div
        className="text-sm font-medium mt-0.5 break-words"
        style={{ color: "var(--text-primary)" }}
      >
        {value}
      </div>
    </div>
  );

  const evidences = report.evidences ?? [];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-5xl mx-auto p-4 sm:p-6"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-5">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm font-medium transition-colors"
          style={{ color: "var(--text-secondary)" }}
        >
          <ArrowLeft size={16} />
          Volver
        </button>
        <div className="flex items-center gap-2">
          {canDelete && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={deleting || storeLoading}
              className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium transition-colors hover:bg-[var(--bg-error)] disabled:opacity-50"
              style={{
                color: "var(--text-error)",
                border: "1px solid var(--border-color)",
              }}
            >
              {deleting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Trash2 size={15} />
              )}
              <span className="hidden sm:inline">Eliminar reporte</span>
            </button>
          )}
          <span
            className="px-3 py-1.5 rounded-lg text-sm font-medium"
            style={{
              backgroundColor: `${RESULT_COLORS[report.result]}1a`,
              color: RESULT_COLORS[report.result],
            }}
          >
            {RESULT_LABELS[report.result]}
          </span>
        </div>
      </div>

      {/* Title */}
      <div className="mb-5">
        <h1
          className="text-xl sm:text-2xl font-bold"
          style={{ color: "var(--text-primary)" }}
        >
          {report.clientNameOrCode}
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          {SERVICE_TYPE_LABELS[report.serviceType]}
          {report.serviceType === "OTROS" && report.serviceTypeOther
            ? ` · ${report.serviceTypeOther}`
            : ""}
          {" · "}
          {formatServiceDate(report.serviceDate)}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main column */}
        <div className="lg:col-span-2 space-y-4">
          {/* Cliente */}
          <section className="p-4 rounded-xl" style={cardStyle}>
            {sectionTitle("Cliente")}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field("Nombre o código", report.clientNameOrCode)}
              {field(
                "Teléfono",
                report.clientPhone ? (
                  <a
                    href={`tel:${report.clientPhone.replace(/\s/g, "")}`}
                    className="hover:underline"
                    style={{ color: "var(--text-link)" }}
                  >
                    {report.clientPhone}
                  </a>
                ) : (
                  "—"
                ),
              )}
            </div>
          </section>

          {/* Trabajo realizado */}
          <section className="p-4 rounded-xl" style={cardStyle}>
            {sectionTitle("Trabajo realizado")}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {field("Llegada", formatTime12(report.arrivalTime))}
              {field("Salida", formatTime12(report.departureTime))}
              {field(
                "Monto cobrado",
                report.amountCharged != null
                  ? `$${report.amountCharged.toFixed(2)}`
                  : "No registrado",
              )}
              {field("Duración", serviceDuration ?? "—")}
            </div>
          </section>

          {/* Evidencias */}
          <section className="p-4 rounded-xl" style={cardStyle}>
            {sectionTitle(`Evidencias (${evidences.length})`)}
            {evidences.length === 0 ? (
              <p
                className="text-sm"
                style={{ color: "var(--text-tertiary)" }}
              >
                Este reporte no tiene archivos adjuntos.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {evidences.map((evidence) => (
                  <div
                    key={evidence.id}
                    className="rounded-lg overflow-hidden"
                    style={{ backgroundColor: "var(--bg-secondary)" }}
                  >
                    <div className="flex items-center justify-between px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {isImage(evidence.fileType) ? (
                          <ImageIcon
                            size={15}
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        ) : isVideo(evidence.fileType) ? (
                          <Video
                            size={15}
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        ) : (
                          <FileText
                            size={15}
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        )}
                        <span
                          className="text-xs font-medium truncate"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {evidence.type === "location_photo"
                            ? "Foto del lugar"
                            : "Evidencia del trabajo"}
                        </span>
                      </div>
                      <span
                        className="text-[11px] flex-shrink-0 ml-2"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {formatFileSize(evidence.fileSize)}
                      </span>
                    </div>

                    {isImage(evidence.fileType) ? (
                      <div className="relative">
                        <img
                          src={evidence.url}
                          alt={evidence.fileName}
                          className="w-full h-56 object-contain cursor-zoom-in"
                          onClick={() => setFullscreenImage(evidence.url)}
                        />
                        <a
                          href={evidence.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="absolute top-2 right-2 p-2 rounded-lg transition-colors"
                          style={{
                            backgroundColor: "rgba(0,0,0,0.55)",
                            color: "white",
                          }}
                          aria-label="Descargar imagen"
                        >
                          <Download size={15} />
                        </a>
                      </div>
                    ) : isVideo(evidence.fileType) ? (
                      <video
                        src={evidence.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full object-contain"
                        style={{ maxHeight: "420px", backgroundColor: "#000" }}
                      />
                    ) : (
                      <a
                        href={evidence.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 px-3 py-3 text-sm font-medium transition-colors hover:underline"
                        style={{ color: "var(--text-link)" }}
                      >
                        <Download size={16} />
                        Descargar {evidence.fileName}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Resultado */}
          <section className="p-4 rounded-xl" style={cardStyle}>
            {sectionTitle("Resultado")}
            <div className="flex items-start gap-3">
              {report.result === "TERMINADO" ? (
                <CheckCircle
                  size={22}
                  className="flex-shrink-0 mt-0.5"
                  style={{ color: RESULT_COLORS.TERMINADO }}
                />
              ) : (
                <AlertCircle
                  size={22}
                  className="flex-shrink-0 mt-0.5"
                  style={{ color: RESULT_COLORS[report.result] }}
                />
              )}
              <div className="min-w-0">
                <p
                  className="text-sm font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {RESULT_LABELS[report.result]}
                </p>
                {report.result === "OTROS" && report.resultOther && (
                  <p
                    className="text-sm mt-1"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {report.resultOther}
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Side column */}
        <div className="space-y-4">
          {/* Datos del reporte */}
          <section className="p-4 rounded-xl" style={cardStyle}>
            {sectionTitle("Reporte")}
            <div className="space-y-3">
              {field("Técnico", report.createdByName)}
              {field("Fecha del servicio", formatServiceDate(report.serviceDate))}
              {field("Hora del reporte", formatTime12(report.reportTime))}
              {field(
                "Enviado",
                new Date(report.createdAt).toLocaleString("es-DO", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                }),
              )}
              {report.submissionStatus === "uploading" && (
                <p
                  className="text-xs font-medium"
                  style={{ color: "var(--text-warning, #b45309)" }}
                >
                  Envío incompleto: este reporte aún tiene archivos pendientes
                  de subir.
                </p>
              )}
            </div>
          </section>

          {/* Ubicación */}
          {report.locationGPS && (
            <section className="p-4 rounded-xl" style={cardStyle}>
              {sectionTitle("Ubicación")}
              <div className="flex items-start gap-2.5">
                <MapPin
                  size={17}
                  className="flex-shrink-0 mt-0.5"
                  style={{ color: "var(--text-tertiary)" }}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className="text-xs break-all"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {report.locationGPS}
                  </p>
                  {mapsHref && (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium"
                      style={{ color: "var(--text-link)" }}
                    >
                      <ExternalLink size={14} />
                      Abrir en Google Maps
                    </a>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Tarea vinculada */}
          {report.linkedTaskId && (
            <section className="p-4 rounded-xl" style={cardStyle}>
              {sectionTitle("Tarea vinculada")}
              <div className="flex items-start gap-2.5">
                <LinkIcon
                  size={17}
                  className="flex-shrink-0 mt-0.5"
                  style={{ color: "var(--text-link)" }}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className="text-sm font-medium break-words"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {report.linkedTaskTitle || "Tarea vinculada"}
                  </p>
                  {report.linkedTaskListName && (
                    <p
                      className="text-xs mt-0.5"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {report.linkedTaskListName}
                    </p>
                  )}
                  {onNavigateToTask && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-2"
                      onClick={() => onNavigateToTask(report)}
                    >
                      Ver tarea
                    </Button>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Declaración */}
          <section
            className="p-4 rounded-xl text-xs leading-relaxed"
            style={{ ...cardStyle, color: "var(--text-tertiary)" }}
          >
            <div className="flex items-start gap-2">
              <CheckCircle size={15} className="flex-shrink-0 mt-0.5" />
              <div>
                <p>
                  El técnico confirmó que la información corresponde al trabajo
                  realizado y que las evidencias adjuntas pertenecen a este
                  servicio.
                </p>
                {report.declarationConfirmedAt && (
                  <p className="mt-1.5">
                    Confirmado el{" "}
                    {new Date(report.declarationConfirmedAt).toLocaleString(
                      "es-DO",
                    )}
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Fullscreen Image Modal */}
      <AnimatePresence>
        {fullscreenImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
            onClick={() => setFullscreenImage(null)}
          >
            <button
              className="absolute top-4 right-4 p-2 rounded-full transition-colors hover:bg-white/20"
              style={{ color: "white" }}
              aria-label="Cerrar"
            >
              <X size={24} />
            </button>
            <img
              src={fullscreenImage}
              alt="Evidencia del reporte"
              className="max-w-full max-h-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDeleteDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Eliminar reporte"
        message={
          <>
            Se eliminará el reporte de{" "}
            <strong>{report.clientNameOrCode}</strong> junto con sus{" "}
            {evidences.length}{" "}
            {evidences.length === 1 ? "archivo adjunto" : "archivos adjuntos"}.
            Esta acción no se puede deshacer.
          </>
        }
        confirmLabel="Eliminar"
      />
    </motion.div>
  );
}
