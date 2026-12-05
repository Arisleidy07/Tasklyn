// ============================================
// TASKLYN — Planes y precios
// ============================================
"use client";

import { useShallow } from "zustand/react/shallow";
import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import Header from "@/components/layout/Header";
import SubscriptionUpgradeModal from "@/components/paypal/SubscriptionUpgradeModal";
import type { PlanType } from "@/types/subscription";
import PlanCards from "@/components/pricing/PlanCards";
import { ShieldCheck, RefreshCw, Receipt } from "lucide-react";

export default function PricingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated } = useAuthStore(
    useShallow((s) => ({ user: s.user, isAuthenticated: s.isAuthenticated })),
  );
  // Pre-select a plan when arriving from the landing page after login
  // (?plan=pro&subscribe=1).
  const [selectedPlan, setSelectedPlan] = useState<"pro" | "business" | null>(
    () => {
      const plan = searchParams.get("plan");
      return searchParams.get("subscribe") === "1" &&
        (plan === "pro" || plan === "business")
        ? plan
        : null;
    },
  );

  const currentPlan = user?.plan ?? "free";


  const handleSelectPlan = (planId: string) => {
    if (planId === "free") {
      if (isAuthenticated || user) {
        router.push("/activity");
      } else {
        if (typeof window !== "undefined") {
          localStorage.setItem("tasklyn-redirect-after-login", "/activity");
        }
        void useAuthStore.getState().login();
      }
      return;
    }

    setSelectedPlan(planId as "pro" | "business");
  };

  const isPaying = currentPlan === "pro" || currentPlan === "business";

  return (
    <>
      <Header
        title="Planes y precios"
        description="Elige el plan que mejor se adapte a tu uso de Tasklyn."
        showMenuButton={true}
      />

      <div className="p-4 md:p-8 max-w-6xl mx-auto">
        <div className="text-center mb-10 md:mb-12">
          <span
            className="tl-badge mb-4"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            {isPaying ? `Plan ${currentPlan === "business" ? "Business" : "Pro"} activo` : "Estás en el plan Gratis"}
          </span>
          <h1
            className="text-[26px] md:text-[34px] font-semibold tracking-[-0.02em]"
            style={{ color: "var(--text-primary)" }}
          >
            Un plan para cada forma de trabajar
          </h1>
          <p
            className="text-[15px] md:text-base max-w-xl mx-auto mt-2"
            style={{ color: "var(--text-secondary)" }}
          >
            Empieza gratis y mejora cuando tu equipo lo necesite.
          </p>
        </div>

        <PlanCards
          currentPlan={currentPlan as PlanType}
          onSelectPlan={handleSelectPlan}
        />

        <div
          className="mt-10 grid gap-3 sm:grid-cols-3 text-[13px]"
          style={{ color: "var(--text-secondary)" }}
        >
          {[
            { icon: ShieldCheck, text: "Pagos procesados de forma segura por PayPal" },
            { icon: RefreshCw, text: "Puedes cancelar tu suscripción desde tu perfil" },
            { icon: Receipt, text: "Consulta tus facturas en el historial de pagos" },
          ].map(({ icon: Icon, text }) => (
            <div key={text} className="tl-card !shadow-none px-4 py-3 flex items-center gap-2.5">
              <Icon size={16} className="flex-shrink-0" style={{ color: "var(--accent)" }} />
              <span>{text}</span>
            </div>
          ))}
        </div>
      </div>

      <SubscriptionUpgradeModal
        planId={selectedPlan ?? "pro"}
        isOpen={!!selectedPlan}
        onClose={() => setSelectedPlan(null)}
      />
    </>
  );
}
