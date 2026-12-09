"use client";

// ============================================
// TASKLYN — "Ver más / Ver menos" for the lists section of the sidebars
// Pure client state: expanding never queries Firebase, it only shows lists
// that are already loaded in the list store.
// ============================================

import React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { TaskList } from "@/types";

export const SIDEBAR_LIST_PREVIEW = 5;

const byOrder = (a: TaskList, b: TaskList) =>
  (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "es");

/**
 * Lists to show: all when expanded; otherwise the first five plus the list
 * currently open (so it is never hidden while you are in it).
 */
export function visibleSidebarLists(
  lists: TaskList[],
  expanded: boolean,
  activeListId: string | null,
) {
  const sorted = [...lists].sort(byOrder);
  if (expanded || sorted.length <= SIDEBAR_LIST_PREVIEW) {
    return { sorted, visible: sorted, hiddenCount: 0 };
  }
  const visible = sorted.slice(0, SIDEBAR_LIST_PREVIEW);
  const active = activeListId && sorted.find((l) => l.id === activeListId);
  if (active && !visible.includes(active)) visible.push(active);
  return { sorted, visible, hiddenCount: sorted.length - visible.length };
}

export function activeListIdFrom(pathname: string | null | undefined): string | null {
  const m = pathname?.match(/^\/lists\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export default function SidebarListsToggle({
  expanded,
  hiddenCount,
  total,
  onToggle,
}: {
  expanded: boolean;
  hiddenCount: number;
  total: number;
  onToggle: () => void;
}) {
  if (total <= SIDEBAR_LIST_PREVIEW) return null;
  if (!expanded && hiddenCount === 0) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="sidebar-item w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] font-medium transition-colors"
      style={{ color: "var(--text-link)" }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = "var(--bg-sidebar-hover)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      {expanded ? "Ver menos" : `Ver más (${hiddenCount})`}
    </button>
  );
}
