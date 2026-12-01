"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import ReportDetail from "@/components/reports/ReportDetail";
import { openLinkedReportTask } from "@/lib/reportNavigation";

export default function ReportPage() {
  const params = useParams();
  const router = useRouter();
  const reportId = params.id as string;

  return (
    <div
      className="min-h-screen p-4 sm:p-6"
      style={{ backgroundColor: "var(--bg-primary)" }}
    >
      <div className="max-w-5xl mx-auto">
        <ReportDetail
          reportId={reportId}
          onBack={() => router.push("/technicians")}
          onNavigateToTask={(report) =>
            void openLinkedReportTask(report, router)
          }
          onDeleted={() => router.push("/technicians")}
        />
      </div>
    </div>
  );
}
