"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useAuthStore } from "@/stores/authStore";
import { useReportStore } from "@/stores/reportStore";
import { useTeamStore } from "@/stores/teamStore";
import { showToast } from "@/stores/toastStore";
import ConfirmDeleteDialog from "@/components/ui/ConfirmDeleteDialog";
import type { TechnicianReport, ServiceType, ReportResult } from "@/types";
import {
  Search,
  Filter,
  Calendar,
  MapPin,
  Clock,
  Link as LinkIcon,
  CheckCircle,
  AlertCircle,
  Loader2,
  Plus,
  Trash2,
  Eye,
  Image as ImageIcon,
  Video,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import RowMenu from "@/components/ui/RowMenu";

interface ReportsListProps {
  onReportClick?: (report: TechnicianReport) => void;
  /** When set, shows the compact "+ Nuevo reporte" button. */
  onNewReport?: () => void;
  /** When set, locks the list to this team (embedded team panel) */
  fixedTeamId?: string;
  /** Hide the header (title, count, actions) when the parent renders it. */
  hideHeader?: boolean;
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

type ScopeFilter = "all" | "mine";

export default function ReportsList({
  onReportClick,
  onNewReport,
  fixedTeamId,
  hideHeader = false,
}: ReportsListProps) {
  const { user } = useAuthStore();
  const {
    myReports,
    allReports,
    loadMyReports,
    loadAllReports,
    deleteReport,
    isLoading,
  } = useReportStore();
  const {
    teams,
    teamMembers,
    getUserRoleInTeam,
    isTeamOwner,
    subscribeToMembersForTeam,
  } = useTeamStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [filterServiceType, setFilterServiceType] = useState<
    ServiceType | "all"
  >("all");
  const [filterResult, setFilterResult] = useState<ReportResult | "all">("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterTechnician, setFilterTechnician] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const activeTeamId =
    fixedTeamId ??
    (selectedTeamId && teams.some((t) => t.id === selectedTeamId)
      ? selectedTeamId
      : teams[0]?.id ?? null);

  // No team → fall back to the reports the user created personally.
  const hasTeamScope = !!activeTeamId;

  useEffect(() => {
    if (hasTeamScope) {
      loadAllReports(activeTeamId);
    } else if (user) {
      loadMyReports();
    }
  }, [hasTeamScope, activeTeamId, user, loadMyReports, loadAllReports]);

  const rawReports = hasTeamScope ? allReports : myReports;

  // Real team members for the technician filter (subcollection = source of
  // truth; report authors are added as fallback so nobody is missing).
  useEffect(() => {
    if (activeTeamId) subscribeToMembersForTeam(activeTeamId);
  }, [activeTeamId, subscribeToMembersForTeam]);

  const technicianOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (activeTeamId) {
      (teamMembers[activeTeamId] ?? []).forEach((m) => {
        if (m.userId && m.role !== "viewer") {
          map.set(m.userId, m.name || m.email || "Técnico");
        }
      });
    }
    rawReports.forEach((r) => {
      if (r.createdBy && !map.has(r.createdBy)) {
        map.set(r.createdBy, r.createdByName || "Técnico");
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [activeTeamId, teamMembers, rawReports]);

  // ---- Delete ----
  const [deleteTarget, setDeleteTarget] = useState<TechnicianReport | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  const canDeleteReport = (report: TechnicianReport): boolean => {
    if (!user) return false;
    if (report.createdBy === user.id) return true;
    const teamId = report.teamId || activeTeamId || undefined;
    if (!teamId) return false;
    const role = getUserRoleInTeam(teamId, user.id);
    return role === "owner" || role === "admin" || isTeamOwner(teamId, user.id);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteReport(deleteTarget);
      showToast({ variant: "success", message: "Reporte eliminado correctamente" });
      setDeleteTarget(null);
    } catch (error) {
      console.error("[ReportsList] delete failed:", error);
      const code = (error as { code?: string })?.code;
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

  // Filter reports (data arrives ordered by createdAt desc; we re-sort to
  // guarantee newest-first even if the source changes).
  const filteredReports = useMemo(() => {
    const list = rawReports.filter((report) => {
      // Reports whose files are still uploading are only visible to their
      // author (shown as "Envío incompleto"); never half-sent to the team.
      if (
        report.submissionStatus === "uploading" &&
        report.createdBy !== user?.id
      ) {
        return false;
      }
      if (scope === "mine" && report.createdBy !== user?.id) return false;

      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesSearch =
          report.clientNameOrCode.toLowerCase().includes(query) ||
          report.createdByName.toLowerCase().includes(query) ||
          (report.serviceTypeOther &&
            report.serviceTypeOther.toLowerCase().includes(query));
        if (!matchesSearch) return false;
      }
      if (filterServiceType !== "all" && report.serviceType !== filterServiceType) {
        return false;
      }
      if (filterResult !== "all" && report.result !== filterResult) {
        return false;
      }
      if (filterTechnician && report.createdBy !== filterTechnician) {
        return false;
      }
      if (filterDateFrom && report.serviceDate < filterDateFrom) return false;
      if (filterDateTo && report.serviceDate > filterDateTo) return false;
      return true;
    });

    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [
    rawReports,
    user?.id,
    scope,
    searchQuery,
    filterServiceType,
    filterResult,
    filterTechnician,
    filterDateFrom,
    filterDateTo,
  ]);

  const clearFilters = () => {
    setSearchQuery("");
    setScope("all");
    setFilterServiceType("all");
    setFilterResult("all");
    setFilterDateFrom("");
    setFilterDateTo("");
    setFilterTechnician("");
  };

  const hasActiveFilters =
    searchQuery ||
    scope !== "all" ||
    filterServiceType !== "all" ||
    filterResult !== "all" ||
    filterDateFrom ||
    filterDateTo ||
    filterTechnician;

  const inputStyle: React.CSSProperties = {
    border: "1px solid var(--border-input)",
    backgroundColor: "var(--bg-input)",
    color: "var(--text-primary)",
  };
  const selectClass =
    "h-10 px-3 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40";

  return (
    <div className="space-y-4">
      {/* Header: title + count + actions */}
      {!hideHeader && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1
              className="text-2xl font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              Reportes técnicos
            </h1>
            <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
              {filteredReports.length}{" "}
              {filteredReports.length === 1 ? "reporte" : "reportes"}
              {hasActiveFilters && " (filtrados)"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!fixedTeamId && teams.length > 1 && (
              <select
                value={activeTeamId ?? ""}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                className={selectClass}
                style={inputStyle}
                aria-label="Equipo"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            {onNewReport && (
              <button
                onClick={onNewReport}
                className="h-10 px-4 rounded-lg text-sm font-semibold flex items-center gap-1.5 transition-colors hover:opacity-90"
                style={{
                  backgroundColor: "var(--text-link)",
                  color: "#fff",
                }}
              >
                <Plus size={16} />
                Nuevo reporte
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search + scope + filters toggle */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--text-tertiary)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por cliente o técnico..."
            className="w-full h-11 pl-10 pr-4 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            style={inputStyle}
          />
        </div>
        <div className="flex items-center gap-2">
          {hasTeamScope && (
            <div
              className="flex rounded-lg p-0.5"
              style={{
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
              }}
              role="group"
              aria-label="Alcance de reportes"
            >
              {(
                [
                  ["all", "Todos"],
                  ["mine", "Míos"],
                ] as [ScopeFilter, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setScope(value)}
                  className="h-9 px-3 rounded-md text-sm font-medium transition-colors"
                  style={
                    scope === value
                      ? {
                          backgroundColor: "var(--bg-card)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-card, 0 1px 2px rgba(0,0,0,.08))",
                        }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-2 h-11 px-3 rounded-xl text-sm font-medium transition-colors"
            style={{
              backgroundColor: showFilters
                ? "var(--bg-info)"
                : "var(--bg-secondary)",
              color: showFilters
                ? "var(--text-link)"
                : "var(--text-secondary)",
              border: "1px solid var(--border-color)",
            }}
          >
            <Filter size={16} />
            Filtros
          </button>
        </div>
      </div>

      {/* Filters panel */}
      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div
              className="p-4 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
              style={{
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Técnico
                </label>
                <select
                  value={filterTechnician}
                  onChange={(e) => setFilterTechnician(e.target.value)}
                  className={`w-full ${selectClass}`}
                  style={inputStyle}
                >
                  <option value="">Todos</option>
                  {technicianOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Tipo de trabajo
                </label>
                <select
                  value={filterServiceType}
                  onChange={(e) =>
                    setFilterServiceType(e.target.value as ServiceType | "all")
                  }
                  className={`w-full ${selectClass}`}
                  style={inputStyle}
                >
                  <option value="all">Todos</option>
                  {Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Estado
                </label>
                <select
                  value={filterResult}
                  onChange={(e) =>
                    setFilterResult(e.target.value as ReportResult | "all")
                  }
                  className={`w-full ${selectClass}`}
                  style={inputStyle}
                >
                  <option value="all">Todos</option>
                  {Object.entries(RESULT_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Desde
                </label>
                <input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className={`w-full ${selectClass}`}
                  style={inputStyle}
                />
              </div>

              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Hasta
                </label>
                <input
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className={`w-full ${selectClass}`}
                  style={inputStyle}
                />
              </div>
            </div>

            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="mt-2 text-sm font-medium transition-colors"
                style={{ color: "var(--text-link)" }}
              >
                Limpiar filtros
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reports list */}
      {isLoading && filteredReports.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <Loader2
            size={32}
            className="animate-spin"
            style={{ color: "var(--text-tertiary)" }}
          />
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="text-center py-12">
          <AlertCircle size={48} style={{ color: "var(--text-tertiary)" }} />
          <p
            className="mt-4 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            {hasActiveFilters
              ? "No se encontraron reportes con los filtros aplicados"
              : hasTeamScope
                ? "No hay reportes en este equipo"
                : "Todavía no has creado ningún reporte"}
          </p>
          {!hasActiveFilters && onNewReport && (
            <button
              onClick={onNewReport}
              className="mt-4 h-10 px-4 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5"
              style={{ backgroundColor: "var(--text-link)", color: "#fff" }}
            >
              <Plus size={16} />
              Crear el primer reporte
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((report) => {
            const evidences = report.evidences ?? [];
            const thumbs = evidences.slice(0, 3);
            return (
              <motion.div
                key={report.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-xl cursor-pointer transition-colors hover:shadow-md relative"
                style={{
                  backgroundColor: "var(--bg-card)",
                  border: "1px solid var(--border-color)",
                }}
                onClick={() => onReportClick?.(report)}
              >
                <div className="absolute top-2.5 right-2.5">
                  <RowMenu
                    label="Acciones del reporte"
                    items={[
                      {
                        label: "Ver reporte",
                        icon: <Eye size={15} />,
                        onSelect: () => onReportClick?.(report),
                      },
                      ...(canDeleteReport(report)
                        ? [
                            {
                              label: "Eliminar reporte",
                              icon: <Trash2 size={15} />,
                              danger: true,
                              onSelect: () => setDeleteTarget(report),
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>

                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 pr-8">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <span
                        className="px-2 py-1 rounded text-xs font-medium"
                        style={{
                          backgroundColor: `${RESULT_COLORS[report.result]}1a`,
                          color: RESULT_COLORS[report.result],
                        }}
                      >
                        {RESULT_LABELS[report.result]}
                      </span>
                      <span
                        className="text-xs"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {SERVICE_TYPE_LABELS[report.serviceType]}
                      </span>
                      {report.submissionStatus === "uploading" && (
                        <span
                          className="px-2 py-1 rounded text-xs font-medium"
                          style={{
                            backgroundColor: "var(--bg-warning, #fef3c7)",
                            color: "var(--text-warning, #b45309)",
                          }}
                        >
                          Envío incompleto
                        </span>
                      )}
                    </div>

                    <h3
                      className="text-sm font-medium mb-1 line-clamp-2 break-words"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {report.clientNameOrCode}
                    </h3>

                    <div
                      className="flex flex-wrap items-center gap-3 text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <div className="flex items-center gap-1">
                        <Calendar size={14} />
                        {(() => {
                          const [y, m, d] = report.serviceDate
                            .split("-")
                            .map(Number);
                          return y && m && d
                            ? new Date(y, m - 1, d).toLocaleDateString(
                                "es-DO",
                              )
                            : report.serviceDate;
                        })()}
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock size={14} />
                        {(() => {
                          const [h, m] = (report.reportTime || "")
                            .split(":")
                            .map(Number);
                          if (isNaN(h)) return report.reportTime;
                          const ampm = h >= 12 ? "p. m." : "a. m.";
                          const h12 = h % 12 === 0 ? 12 : h % 12;
                          return `${h12}:${String(m || 0).padStart(2, "0")} ${ampm}`;
                        })()}
                      </div>
                      {report.locationGPS ? (
                        <a
                          href={
                            report.locationGPS.startsWith("http")
                              ? report.locationGPS
                              : `https://www.google.com/maps?q=${encodeURIComponent(report.locationGPS)}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1"
                          style={{ color: "var(--text-link)" }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <MapPin size={14} />
                          Google Maps
                        </a>
                      ) : null}
                    </div>

                    <div
                      className="flex items-center gap-2 mt-2 text-xs"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      <span>Técnico: {report.createdByName}</span>
                      {report.linkedTaskId && (
                        <div
                          className="flex items-center gap-1"
                          style={{ color: "var(--text-link)" }}
                        >
                          <LinkIcon size={12} />
                          {report.linkedTaskTitle || "Vinculado a tarea"}
                        </div>
                      )}
                    </div>

                    {/* Evidence thumbnails — fixed size, never stretch the card */}
                    {thumbs.length > 0 && (
                      <div className="flex items-center gap-1.5 mt-3">
                        {thumbs.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onReportClick?.(report);
                            }}
                            className="relative w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 flex items-center justify-center"
                            style={{ backgroundColor: "var(--bg-secondary)" }}
                            aria-label={
                              ev.fileType.startsWith("video/")
                                ? "Ver video"
                                : "Ver foto"
                            }
                          >
                            {ev.fileType.startsWith("video/") ? (
                              <video
                                src={ev.url}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <img
                                src={ev.url}
                                alt={ev.fileName}
                                loading="lazy"
                                className="w-full h-full object-contain"
                              />
                            )}
                            {ev.fileType.startsWith("video/") && (
                              <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                                <Video size={16} color="#fff" />
                              </span>
                            )}
                            {ev.fileType.startsWith("image/") && (
                              <span className="absolute bottom-0.5 right-0.5">
                                <ImageIcon size={12} color="#fff" />
                              </span>
                            )}
                          </button>
                        ))}
                        {evidences.length > thumbs.length && (
                          <span
                            className="text-xs font-medium"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            +{evidences.length - thumbs.length}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex-shrink-0 pt-6">
                    {report.result === "TERMINADO" ? (
                      <CheckCircle
                        size={20}
                        style={{ color: RESULT_COLORS.TERMINADO }}
                      />
                    ) : (
                      <AlertCircle
                        size={20}
                        style={{ color: RESULT_COLORS[report.result] }}
                      />
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <ConfirmDeleteDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Eliminar reporte"
        message={
          deleteTarget
            ? `Se eliminará el reporte de "${deleteTarget.clientNameOrCode}" junto con sus ${deleteTarget.evidences?.length ?? 0} archivo(s) adjuntos. Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
      />
    </div>
  );
}
