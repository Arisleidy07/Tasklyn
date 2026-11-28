"use client";

/**
 * Plan cards shared by the in-app pricing page and the public landing page,
 * so both always show the same plans, prices and states.
 * Prices and features come from AVAILABLE_PLANS — never hard-code them here.
 */

import { Check, Crown, Sparkles, Building2, Loader2 } from "lucide-react";
import { AVAILABLE_PLANS, type PlanType } from "@/types/subscription";
import { cn } from "@/lib/utils";

const PLAN_ICON: Record<PlanType, React.ElementType> = {
  free: Sparkles,
  pro: Crown,
  business: Building2,
};

const CTA: Record<PlanType, string> = {
  free: "Comenzar gratis",
  pro: "Elegir Pro",
  business: "Elegir Business",
};

function formatPrice(price: number) {
  return price.toFixed(price % 1 === 0 ? 0 : 2);
}

export default function PlanCards({
  currentPlan,
  onSelectPlan,
  isLoading,
  className,
}: {
  /** The signed-in user's plan; omit for anonymous visitors. */
  currentPlan?: PlanType | null;
  onSelectPlan: (planId: PlanType) => void;
  isLoading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5 items-stretch", className)}>
      {AVAILABLE_PLANS.map((plan) => {
        const Icon = PLAN_ICON[plan.id];
        const isCurrent = currentPlan === plan.id;
        const featured = !!plan.popular;
        return (
          <article
            key={plan.id}
            className={cn(
              "relative flex flex-col rounded-2xl border p-6 lg:p-7 transition-shadow",
              featured ? "md:-my-2 md:py-8 lg:py-9" : "",
            )}
            style={{
              backgroundColor: "var(--bg-card)",
              borderColor: featured ? "var(--accent)" : "var(--border-color)",
              boxShadow: featured
                ? "0 0 0 1px var(--accent), 0 18px 40px -18px rgba(37,99,235,0.35)"
                : "var(--shadow-card)",
            }}
            aria-label={`Plan ${plan.name}`}
          >
            {featured && (
              <span
                className="absolute -top-3 left-1/2 -translate-x-1/2 tl-badge !h-6 !text-[11px] uppercase tracking-wide"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
              >
                Más popular
              </span>
            )}

            <div className="flex items-center gap-2.5">
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{
                  backgroundColor: featured ? "var(--accent)" : "var(--accent-soft)",
                  color: featured ? "var(--accent-contrast)" : "var(--accent)",
                }}
              >
                <Icon size={18} />
              </span>
              <h3 className="text-[18px] font-semibold" style={{ color: "var(--text-primary)" }}>
                {plan.name}
              </h3>
              {isCurrent && (
                <span
                  className="tl-badge ml-auto !text-[11px]"
                  style={{ backgroundColor: "var(--bg-success)", color: "var(--text-success)" }}
                >
                  <Check size={12} strokeWidth={3} /> Tu plan
                </span>
              )}
            </div>
            <p className="text-[14px] mt-2" style={{ color: "var(--text-secondary)" }}>
              {plan.description}
            </p>

            <div className="mt-5 flex items-baseline gap-1.5">
              {plan.price === 0 ? (
                <span className="text-[36px] font-semibold tracking-tight leading-none" style={{ color: "var(--text-primary)" }}>
                  Gratis
                </span>
              ) : (
                <>
                  <span className="text-[15px] font-medium self-start mt-1" style={{ color: "var(--text-secondary)" }}>
                    US$
                  </span>
                  <span className="text-[40px] font-semibold tracking-tight leading-none tabular-nums" style={{ color: "var(--text-primary)" }}>
                    {formatPrice(plan.price)}
                  </span>
                  <span className="text-[14px]" style={{ color: "var(--text-tertiary)" }}>
                    / mes
                  </span>
                </>
              )}
            </div>

            <div className="my-6 h-px" style={{ backgroundColor: "var(--border-color)" }} />

            <ul className="space-y-3 flex-1">
              {plan.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-[14px]" style={{ color: "var(--text-secondary)" }}>
                  <span
                    className="w-[18px] h-[18px] rounded-full flex items-center justify-center flex-shrink-0 mt-px"
                    style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    <Check size={11} strokeWidth={3} />
                  </span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7">
              {isCurrent ? (
                <div
                  className="tl-btn w-full !h-11 cursor-default"
                  style={{ backgroundColor: "var(--bg-secondary)", color: "var(--text-tertiary)" }}
                  aria-disabled
                >
                  Plan actual
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectPlan(plan.id)}
                  disabled={isLoading}
                  className={cn("tl-btn w-full !h-11", featured || plan.id === "business" ? "tl-btn-primary" : "tl-btn-secondary")}
                >
                  {isLoading && <Loader2 size={15} className="animate-spin" />}
                  {CTA[plan.id]}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
