// ============================================
// TASKLYN — Landing Pricing Section
// ============================================
"use client";

import { useShallow } from "zustand/react/shallow";
import { motion } from "framer-motion";
import type { PlanType } from "@/types/subscription";
import PlanCards from "@/components/pricing/PlanCards";
import { useAuthStore } from "@/stores/authStore";

interface PricingSectionProps {
  onSelectPlan: (planId: string) => void;
  isLoading: boolean;
}

export default function PricingSection({
  onSelectPlan,
  isLoading,
}: PricingSectionProps) {
  const { user } = useAuthStore(
    useShallow((s) => ({ user: s.user })),
  );
  const currentPlan = user?.plan ?? "free";

  return (
    <section
      id="pricing"
      className="py-20 sm:py-24 lg:py-28"
      style={{
        backgroundColor: "var(--bg-primary)",
        borderTop: "1px solid var(--border-color)",
      }}
    >
      <div className="max-w-6xl xl:max-w-7xl 2xl:max-w-[1440px] mx-auto px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="text-center mb-12 lg:mb-16"
        >
          <h2
            className="text-2xl sm:text-3xl lg:text-4xl font-bold mb-3"
            style={{ color: "var(--text-primary)" }}
          >
            Planes y precios
          </h2>
          <p
            className="text-sm sm:text-base lg:text-lg max-w-md mx-auto"
            style={{ color: "var(--text-secondary)" }}
          >
            Elige el plan que mejor se adapte a tu uso de Tasklyn.
          </p>
        </motion.div>

        <PlanCards
          currentPlan={user ? (currentPlan as PlanType) : null}
          onSelectPlan={onSelectPlan}
          isLoading={isLoading}
        />
      </div>
    </section>
  );
}
