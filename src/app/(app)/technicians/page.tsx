"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import CreateReportForm from "@/components/reports/CreateReportForm";
import ReportsList from "@/components/reports/ReportsList";
import ReportDetail from "@/components/reports/ReportDetail";
import { openLinkedReportTask } from "@/lib/reportNavigation";
import type { TechnicianReport } from "@/types";

type View = "home" | "create" | "detail";

export default function TechniciansPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [view, setView] = useState<View>("home");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const handleReportClick = (report: TechnicianReport) => {
    setSelectedReportId(report.id);
    setView("detail");
  };

  const handleOpenTask = (report: TechnicianReport) => {
    void openLinkedReportTask(report, router);
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Debes estar autenticado para acceder a esta sección
        </p>
      </div>
    );
  }

  if (view === "create") {
    return (
      <div
        className="min-h-screen"
        style={{ backgroundColor: "var(--bg-primary)" }}
      >
        <CreateReportForm
          onSuccess={() => setView("home")}
          onCancel={() => setView("home")}
        />
      </div>
    );
  }

  if (view === "detail" && selectedReportId) {
    return (
      <div
        className="min-h-screen"
        style={{ backgroundColor: "var(--bg-primary)" }}
      >
        <ReportDetail
          reportId={selectedReportId}
          onBack={() => {
            setSelectedReportId(null);
            setView("home");
          }}
          onNavigateToTask={handleOpenTask}
          onDeleted={() => {
            setSelectedReportId(null);
            setView("home");
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen p-4 sm:p-6"
      style={{ backgroundColor: "var(--bg-primary)" }}
    >
      <div className="max-w-5xl mx-auto">
        <ReportsList
          onNewReport={() => setView("create")}
          onReportClick={handleReportClick}
        />
      </div>
    </div>
  );
}
