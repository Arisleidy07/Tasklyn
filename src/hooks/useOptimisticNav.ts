"use client";

import { useCallback, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Instant nav feedback: remembers the href the user just tapped so the
 * navbar/sidebar can highlight it on the very next frame, before the route
 * transition finishes. Cleared automatically once the URL actually changes.
 */
export function useOptimisticNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const location = `${pathname}?${searchParams.toString()}`;
  const [pending, setPending] = useState<{ href: string; from: string } | null>(
    null,
  );

  // Derived: a pending tap only counts while we're still on the URL it was
  // made from (no effect/extra render needed to clear it).
  const pendingHref = pending && pending.from === location ? pending.href : null;

  const onNavigate = useCallback(
    (href: string) => setPending({ href, from: location }),
    [location],
  );

  /** Resolve the URL to evaluate active state against. */
  const resolve = useCallback(() => {
    if (!pendingHref) return { pathname, searchParams };
    const url = new URL(pendingHref, "http://x");
    return { pathname: url.pathname, searchParams: url.searchParams };
  }, [pendingHref, pathname, searchParams]);

  return { pendingHref, onNavigate, resolve };
}
