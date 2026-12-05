"use client";

import { useShallow } from "zustand/react/shallow";
import React, { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import { useListStore } from "@/stores/listStore";
import { useTaskStore } from "@/stores/taskStore";
import { useUIStore } from "@/stores/uiStore";
import { useActivityStore } from "@/stores/activityStore";
import Header from "@/components/layout/Header";
import DashboardOverview from "@/components/dashboard/DashboardOverview";
import ListCard from "@/components/lists/ListCard";
import CreateListModal from "@/components/lists/CreateListModal";
import {
  SortableListContainer,
  SortableListItem,
} from "@/components/lists/SortableListContainer";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/Button";
import {
  Plus,
  ListTodo,
  FolderOpen,
  Users,
  ArrowRight,
  Layout,
} from "lucide-react";
import { motion } from "framer-motion";
import { PLAN_FEATURES, type Plan } from "@/types";


// ============================================
// MAIN DASHBOARD PAGE
// ============================================
export default function DashboardPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const view = searchParams.get("view") as
    | "todas"
    | "personal"
    | "shared"
    | null;
  const section = searchParams.get("section");
  const isListsSection = section === "lists" || view !== null;
  const activeTab: "todas" | "personal" | "shared" =
    view === "shared" ? "shared" : view === "personal" ? "personal" : "todas";

  const { user } = useAuthStore(
    useShallow((s) => ({ user: s.user })),
  );
  const {
    getListsWithoutTeam,
    getSharedLists,
    getUserLists,
    lists,
    isLoading: listsLoading,
  } = useListStore(
    useShallow((s) => ({ getListsWithoutTeam: s.getListsWithoutTeam, getSharedLists: s.getSharedLists, getUserLists: s.getUserLists, lists: s.lists, isLoading: s.isLoading })),
  );
  const tasks = useTaskStore((s) => s.tasks);
  const { theme } = useUIStore(
    useShallow((s) => ({ theme: s.theme })),
  );
  const {
    activities,
    subscribeToUserActivity,
    subscribeToListActivity,
    cleanup,
  } = useActivityStore(
    useShallow((s) => ({ activities: s.activities, subscribeToUserActivity: s.subscribeToUserActivity, subscribeToListActivity: s.subscribeToListActivity, cleanup: s.cleanup })),
  );

  const [showCreateModal, setShowCreateModal] = useState(false);

  // Subscribe to activity for user and all their lists
  useEffect(() => {
    if (!user) return;

    // Subscribe to user activity
    subscribeToUserActivity(user.id);

    // Subscribe to activity from all lists the user has access to
    const userLists = getUserLists(user.id);
    userLists.forEach((list) => {
      subscribeToListActivity(list.id);
    });

    // Listeners stay alive across page switches (the app layout tears them
    // down on sign-out), so returning here is instant instead of re-opening
    // one Firestore listener per list/team on every visit.
  }, [user?.id, lists.length]);

  // All data calculations BEFORE any conditional returns
  const { reorderLists } = useListStore(
    useShallow((s) => ({ reorderLists: s.reorderLists })),
  );
  const personalLists = user
    ? [...getListsWithoutTeam(user.id)].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0),
      )
    : [];
  const sharedLists = user
    ? [...getSharedLists(user.id)].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0),
      )
    : [];
  const allLists = user ? getUserLists(user.id) : [];
  const userPlan = (user?.plan || "free") as Plan;
  const limits = PLAN_FEATURES[userPlan] || PLAN_FEATURES["free"];
  const canCreate = allLists.length < limits.maxLists;

  const handleTabChange = (tab: "todas" | "personal" | "shared") => {
    router.replace(`/dashboard?section=lists&view=${tab}`);
  };

  if (!user) return null;

  if (listsLoading) {
    return (
      <>
        <Header
          title={isListsSection ? "Mis listas" : "Panel de control"}
          description="Cargando información actualizada..."
          showMenuButton={true}
        />
        <div
          className="min-h-[50dvh] flex items-center justify-center"
          role="status"
        >
          <div className="animate-spin h-8 w-8 border-2 border-blue-600 border-t-transparent rounded-full" />
          <span className="sr-only">Cargando listas y estadísticas</span>
        </div>
      </>
    );
  }

  return (
    <>
      <Header
        title={isListsSection ? "Mis listas" : "Panel de control"}
        description={
          isListsSection
            ? activeTab === "personal"
              ? `${personalLists.length} lista${personalLists.length !== 1 ? "s" : ""} personal${personalLists.length !== 1 ? "es" : ""}`
              : `${sharedLists.length} lista${sharedLists.length !== 1 ? "s" : ""} compartida${sharedLists.length !== 1 ? "s" : ""}`
            : "Resumen de tu trabajo"
        }
        showMenuButton={true}
        actions={
          isListsSection && <Button
            onClick={() => setShowCreateModal(true)}
            icon={<Plus size={16} />}
            disabled={!canCreate}
          >
            <span className="hidden sm:inline">Nueva lista</span>
          </Button>
        }
      />

      {isListsSection && (
        <div
          className="backdrop-blur-sm border-b"
          style={{
            backgroundColor: "var(--bg-card)",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="flex max-w-[1400px] mx-auto px-3 sm:px-4 md:px-8">
            {[
              {
                key: "todas" as const,
                label: "Todas",
                count: allLists.length,
                icon: <Layout size={14} />,
              },
              {
                key: "personal" as const,
                label: "Personales",
                count: personalLists.length,
                icon: <FolderOpen size={14} />,
              },
              {
                key: "shared" as const,
                label: "Compartidas",
                count: sharedLists.length,
                icon: <Users size={14} />,
              },
            ].map(({ key, label, count, icon }) => {
              const isTabActive = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => handleTabChange(key)}
                  className="relative flex items-center gap-2 py-3.5 px-4 sm:px-5 text-sm font-medium transition-all duration-200"
                  style={{
                    color: isTabActive ? "#2563eb" : "var(--text-secondary)",
                  }}
                  onMouseEnter={(e) => {
                    if (!isTabActive)
                      e.currentTarget.style.color = "var(--text-primary)";
                  }}
                  onMouseLeave={(e) => {
                    if (!isTabActive)
                      e.currentTarget.style.color = "var(--text-secondary)";
                  }}
                >
                  {icon}
                  <span>{label}</span>
                  <span
                    className="text-xs px-1.5 py-0.5 rounded-md font-semibold transition-colors"
                    style={{
                      backgroundColor: isTabActive
                        ? "var(--bg-info)"
                        : "var(--bg-secondary)",
                      color: isTabActive
                        ? "var(--text-link)"
                        : "var(--text-secondary)",
                    }}
                  >
                    {count}
                  </span>
                  {isTabActive && (
                    <motion.span
                      layoutId="tab-indicator"
                      className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                      style={{ backgroundColor: "#2563eb" }}
                      transition={{
                        type: "spring",
                        stiffness: 500,
                        damping: 35,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="p-3 sm:p-4 md:p-8 max-w-[1400px] mx-auto">
        {!isListsSection && allLists.length > 0 && (
          <DashboardOverview
            userName={user.name}
            lists={allLists}
            tasks={tasks}
            activities={activities}
            isDark={theme === "dark"}
            onCreateList={() => setShowCreateModal(true)}
            canCreateList={canCreate}
          />
        )}

        {/* Lists Section */}
        {isListsSection && (
          <div className="mt-6">
            {activeTab === "todas" && (
              <>
                {allLists.length === 0 ? (
                  <EmptyState
                    icon={<ListTodo size={24} />}
                    title="Aún no tienes listas"
                    description="Crea tu primera lista para empezar a organizar tus tareas."
                    action={
                      <Button
                        size="sm"
                        onClick={() => setShowCreateModal(true)}
                        icon={<Plus size={14} />}
                      >
                        Crear lista
                      </Button>
                    }
                  />
                ) : (
                  <SortableListContainer
                    lists={allLists.sort(
                      (a, b) => (a.order ?? 0) - (b.order ?? 0),
                    )}
                    wrapperClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
                    onReorder={(newOrder) =>
                      reorderLists(newOrder.map((l) => l.id))
                    }
                  >
                    {(list, index, total, moveUp, moveDown) => (
                      <SortableListItem
                        key={list.id}
                        list={list}
                        index={index}
                        total={total}
                        onMoveUp={moveUp}
                        onMoveDown={moveDown}
                        showMoveButtons
                      >
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.04, duration: 0.35 }}
                        >
                          <ListCard list={list} />
                        </motion.div>
                      </SortableListItem>
                    )}
                  </SortableListContainer>
                )}
              </>
            )}

            {activeTab === "personal" && (
              <>
                {personalLists.length === 0 ? (
                  <EmptyState
                    icon={<ListTodo size={24} />}
                    title="Aún no tienes listas personales"
                    description="Crea tu primera lista personal para empezar a organizar tus tareas."
                    action={
                      <Button
                        size="sm"
                        onClick={() => setShowCreateModal(true)}
                        icon={<Plus size={14} />}
                      >
                        Crear lista
                      </Button>
                    }
                  />
                ) : (
                  <SortableListContainer
                    lists={personalLists}
                    wrapperClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
                    onReorder={(newOrder) =>
                      reorderLists(newOrder.map((l) => l.id))
                    }
                  >
                    {(list, index, total, moveUp, moveDown) => (
                      <SortableListItem
                        key={list.id}
                        list={list}
                        index={index}
                        total={total}
                        onMoveUp={moveUp}
                        onMoveDown={moveDown}
                        showMoveButtons
                      >
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.04, duration: 0.35 }}
                        >
                          <ListCard list={list} />
                        </motion.div>
                      </SortableListItem>
                    )}
                  </SortableListContainer>
                )}
              </>
            )}

            {activeTab === "shared" && (
              <>
                {sharedLists.length === 0 ? (
                  <EmptyState
                    icon={<Users size={24} />}
                    title="Aún no tienes listas compartidas"
                    description="Crea una lista compartida o acepta una invitación para colaborar con otros."
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowCreateModal(true)}
                        icon={<Plus size={14} />}
                      >
                        Crear lista compartida
                      </Button>
                    }
                  />
                ) : (
                  <SortableListContainer
                    lists={sharedLists}
                    wrapperClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4"
                    onReorder={(newOrder) =>
                      reorderLists(newOrder.map((l) => l.id))
                    }
                  >
                    {(list, index, total, moveUp, moveDown) => (
                      <SortableListItem
                        key={list.id}
                        list={list}
                        index={index}
                        total={total}
                        onMoveUp={moveUp}
                        onMoveDown={moveDown}
                        showMoveButtons
                      >
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.04, duration: 0.35 }}
                        >
                          <ListCard list={list} />
                        </motion.div>
                      </SortableListItem>
                    )}
                  </SortableListContainer>
                )}
              </>
            )}
          </div>
        )}

        {/* Empty State - No lists */}
        {!isListsSection && allLists.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="mt-8 p-8 rounded-xl border-2 border-dashed text-center"
            style={{ borderColor: "var(--border-color)" }}
          >
            <div
              className="w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-4"
              style={{ backgroundColor: "rgba(37,99,235,0.1)" }}
            >
              <Plus size={24} style={{ color: "var(--text-link)" }} />
            </div>
            <h3
              className="text-lg font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              Crea tu primera lista
            </h3>
            <p
              className="text-sm mt-1.5 max-w-sm mx-auto"
              style={{ color: "var(--text-secondary)" }}
            >
              Empieza creando una lista personal o compartida para organizar tus
              tareas.
            </p>
            <div className="mt-6">
              <Button
                onClick={() => setShowCreateModal(true)}
                icon={<ArrowRight size={16} />}
              >
                Comenzar
              </Button>
            </div>
          </motion.div>
        )}

        {/* Plan limit warning */}
        {!isListsSection && !canCreate && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-8 p-5 rounded-xl border"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-color)",
            }}
          >
            <p
              className="text-sm font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              Has alcanzado el límite de {limits.maxLists} listas en el plan{" "}
              {userPlan}.
            </p>
            <p
              className="text-xs mt-1"
              style={{ color: "var(--text-secondary)" }}
            >
              Actualiza a PRO para listas ilimitadas, tareas y miembros del
              equipo.
            </p>
          </motion.div>
        )}
      </div>

      <CreateListModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
      />
    </>
  );
}
