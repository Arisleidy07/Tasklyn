"use client";

import React, { useEffect } from "react";
import { TaskList } from "@/types";
import { ArrowLeft, Edit2, Share2, Users, Trash2 } from "lucide-react";
import { useUIStore } from "@/stores/uiStore";
import RowMenu, { type RowMenuItem } from "@/components/ui/RowMenu";

interface ListHeaderProps {
  list: TaskList;
  totalTasks: number;
  canEdit: boolean;
  canShare: boolean;
  isOwner: boolean;
  onEdit: () => void;
  onShare: () => void;
  onMembers: () => void;
  onDelete: () => void;
  onBack: () => void;
}

export default function ListHeader({
  list,
  totalTasks,
  canEdit,
  canShare,
  isOwner,
  onEdit,
  onShare,
  onMembers,
  onDelete,
  onBack,
}: ListHeaderProps) {
  useUIStore();

  const btnBase: React.CSSProperties = {
    backgroundColor: "rgba(255,255,255,0.18)",
    backdropFilter: "blur(10px)",
    color: "white",
    border: "1px solid rgba(255,255,255,0.25)",
  };

  return (
    <>
      <MobileListHero
        list={list}
        totalTasks={totalTasks}
        canEdit={canEdit}
        canShare={canShare}
        isOwner={isOwner}
        onEdit={onEdit}
        onShare={onShare}
        onMembers={onMembers}
        onDelete={onDelete}
        onBack={onBack}
      />
    {/* Desktop / tablet header (unchanged) */}
    <div className="relative w-full px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 hidden md:block">
      {/* ── Top bar: back left, actions right ── */}
      <div className="flex items-center justify-between gap-2">
        {/* Back */}
        <button
          onClick={onBack}
          className="p-2 rounded-xl transition-colors cursor-pointer flex items-center justify-center flex-shrink-0 active:scale-90"
          style={btnBase}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.28)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.18)";
          }}
          aria-label="Volver"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>

        {/* Action buttons */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            onClick={onMembers}
            className="p-2 rounded-xl transition-colors active:scale-90"
            style={btnBase}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.28)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "rgba(255,255,255,0.18)";
            }}
            title="Miembros"
          >
            <Users size={18} />
          </button>
          {canShare && (
            <button
              onClick={onShare}
              className="p-2 rounded-xl transition-colors active:scale-90"
              style={btnBase}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor =
                  "rgba(255,255,255,0.28)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor =
                  "rgba(255,255,255,0.18)";
              }}
              title="Compartir"
            >
              <Share2 size={18} />
            </button>
          )}
          {canEdit && (
            <button
              onClick={onEdit}
              className="p-2 rounded-xl transition-colors active:scale-90"
              style={btnBase}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor =
                  "rgba(255,255,255,0.28)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor =
                  "rgba(255,255,255,0.18)";
              }}
              title="Editar lista"
            >
              <Edit2 size={18} />
            </button>
          )}
          {isOwner && (
            <button
              onClick={onDelete}
              className="p-2 rounded-xl transition-colors active:scale-90"
              style={{
                ...btnBase,
                backgroundColor: "rgba(239,68,68,0.25)",
                borderColor: "rgba(239,68,68,0.4)",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(239,68,68,0.38)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "rgba(239,68,68,0.25)";
              }}
              title="Eliminar lista"
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>

      {/* ── Title row: emoji + name + count ── */}
      <div className="flex items-center gap-3 mt-5">
        {list.icon && (
          <span className="text-3xl sm:text-4xl leading-none flex-shrink-0">
            {list.icon}
          </span>
        )}
        <div className="min-w-0">
          <h1
            className="text-xl sm:text-2xl md:text-3xl font-bold leading-tight truncate"
            style={{ color: "white" }}
          >
            {list.name}
          </h1>
          <p
            className="text-sm mt-0.5"
            style={{ color: "rgba(255,255,255,0.8)" }}
          >
            {totalTasks} tarea{totalTasks !== 1 ? "s" : ""}
          </p>
        </div>
      </div>
    </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────
// Phones: transparent header over the list's full-screen background,
// 44px touch targets, secondary actions in a ⋯ menu.
// ─────────────────────────────────────────────────────────────
function MobileListHero({
  list,
  totalTasks,
  canEdit,
  canShare,
  isOwner,
  onEdit,
  onShare,
  onMembers,
  onDelete,
  onBack,
}: ListHeaderProps) {
  // Translucent status-bar strip while this header is on screen
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("tl-hero-page");
    return () => html.classList.remove("tl-hero-page");
  }, []);

  const menuItems: RowMenuItem[] = [
    ...(canEdit
      ? [{ label: "Editar lista", icon: <Edit2 size={16} />, onSelect: onEdit }]
      : []),
    ...(isOwner
      ? [
          {
            label: "Eliminar lista",
            icon: <Trash2 size={16} />,
            danger: true,
            onSelect: onDelete,
          },
        ]
      : []),
  ];
  const memberCount = list.members?.length ?? 0;

  return (
    // Transparent: the list's full-screen background shows through.
    <header className="tl-list-hero md:hidden relative w-full">
      <div className="tl-list-hero-inner relative flex flex-col justify-between px-4 pb-5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="tl-hero-btn"
            aria-label="Volver"
          >
            <ArrowLeft size={20} strokeWidth={2.2} />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onMembers}
              className="tl-hero-btn tl-hero-pill"
              aria-label={`Miembros (${memberCount})`}
            >
              <Users size={18} />
              <span className="text-[13px] font-semibold tabular-nums">
                {memberCount}
              </span>
            </button>
            {canShare && (
              <button
                type="button"
                onClick={onShare}
                className="tl-hero-btn"
                aria-label="Compartir"
              >
                <Share2 size={18} />
              </button>
            )}
            {menuItems.length > 0 && (
              <RowMenu
                items={menuItems}
                label="Más acciones de la lista"
                className="tl-hero-btn"
              />
            )}
          </div>
        </div>

        {/* Title */}
        <div className="flex items-center gap-3 min-w-0">
          {list.icon && (
            <span
              className="tl-hero-icon flex-shrink-0 text-[26px] leading-none"
              aria-hidden="true"
            >
              {list.icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h1
              className="text-[22px] font-bold leading-[1.15] tracking-tight line-clamp-2 break-words"
              style={{ color: "#fff", textShadow: "0 1px 12px rgba(0,0,0,0.35)" }}
            >
              {list.name}
            </h1>
            <p
              className="mt-1 text-[13px] font-medium"
              style={{ color: "rgba(255,255,255,0.82)" }}
            >
              {totalTasks} tarea{totalTasks !== 1 ? "s" : ""}
              {list.type === "shared" && " · Compartida"}
              {list.teamId && " · Equipo"}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
