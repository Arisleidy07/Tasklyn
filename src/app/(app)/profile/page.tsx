"use client";

import { useShallow } from "zustand/react/shallow";
import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import { useListStore } from "@/stores/listStore";
import { useTaskStore } from "@/stores/taskStore";
import { useUIStore } from "@/stores/uiStore";
import { updateUser as updateUserInFirestore } from "@/lib/firestore";
import {
  uploadProfilePhoto,
  prepareImageFile,
  deleteProfilePhoto,
} from "@/lib/storage";
import { auth } from "@/lib/firebase";
import { updateProfile } from "firebase/auth";
import ProfileHeader from "./header";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Input from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import PhotoCropperModal from "@/components/profile/PhotoCropperModal";
import InvoiceHistory from "@/components/profile/InvoiceHistory";
import SubscriptionManager from "@/components/profile/SubscriptionManager";
import {
  Mail,
  Calendar,
  LogOut,
  Crown,
  Shield,
  CheckCircle2,
  FolderOpen,
  Users,
  Clock,
  TrendingUp,
  Settings,
  ChevronRight,
  Edit2,
  Upload,
  Check,
  Camera,
  Trash2,
  User,
  Sparkles,
  Sun,
  Moon,
  Receipt,
} from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PLAN_FEATURES, type Plan } from "@/types";

export default function ProfilePage() {
  const router = useRouter();
  const { user, logout, updateUser } = useAuthStore(
    useShallow((s) => ({ user: s.user, logout: s.logout, updateUser: s.updateUser })),
  );
  const { lists } = useListStore(
    useShallow((s) => ({ lists: s.lists })),
  );
  const tasks = useTaskStore((s) => s.tasks);
  const { theme, toggleTheme } = useUIStore(
    useShallow((s) => ({ theme: s.theme, toggleTheme: s.toggleTheme })),
  );
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPhotoURL, setEditPhotoURL] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!user) return null;

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  const handleOpenEdit = () => {
    setEditName(user.name);
    setEditPhotoURL(user.photoURL || "");
    setShowEditProfile(true);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleImageSelect(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (file) handleImageSelect(file);
  };

  const handleImageSelect = async (file: File) => {
    try {
      await prepareImageFile(file);
      const reader = new FileReader();
      reader.onload = () => {
        setCropImageSrc(reader.result as string);
      };
      reader.readAsDataURL(file);
    } catch (error) {
      alert(
        error instanceof Error ? error.message : "Error al procesar la imagen",
      );
    }
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    setIsUploadingPhoto(true);
    try {
      const downloadURL = await uploadProfilePhoto(
        user.id,
        croppedBlob,
        `avatar-${Date.now()}.jpg`,
      );
      setEditPhotoURL(downloadURL);
      setCropImageSrc(null);

      // Auto-save to Firestore and Auth immediately after crop
      await handleSavePhoto(downloadURL);
    } catch (error) {
      console.error("Error uploading cropped photo:", error);
      alert("Error al subir la foto");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSavePhoto = async (photoURL: string) => {
    try {
      // Update Firestore
      await updateUserInFirestore(user.id, { photoURL });

      // Update Firebase Auth profile
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { photoURL });
      }

      // Update local state
      updateUser({ photoURL });
    } catch (error) {
      console.error("Error saving photo:", error);
    }
  };

  const handleDeletePhoto = async () => {
    try {
      await deleteProfilePhoto(user.id);
    } catch (e) {
      console.error("Error deleting profile photo:", e);
    }
    setEditPhotoURL("");
    const updates = { photoURL: "" };
    await updateUserInFirestore(user.id, updates);
    updateUser(updates);
  };

  const handleSaveProfile = async () => {
    if (!editName.trim()) return;
    setIsSavingProfile(true);
    try {
      const updates: { name: string; photoURL?: string } = {
        name: editName.trim(),
      };

      // Only include photoURL if it changed
      if (editPhotoURL !== user.photoURL) {
        updates.photoURL = editPhotoURL;
      }

      // Update Firestore
      await updateUserInFirestore(user.id, updates);

      // Update Firebase Auth profile
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, {
          displayName: updates.name,
          ...(updates.photoURL && { photoURL: updates.photoURL }),
        });
      }

      // Update local state
      updateUser(updates);
      setShowEditProfile(false);
    } catch (error) {
      console.error("Error updating profile:", error);
      alert("Error al guardar el perfil");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const joinDate = new Date(user.createdAt).toLocaleDateString("es-ES", {
    year: "numeric",
    month: "long",
  });

  const createdLists = lists.filter((l) => l.owner === user.id);
  const sharedLists = lists.filter(
    (l) => l.owner !== user.id && l.members.some((m) => m.userId === user.id),
  );
  const userTasks = tasks.filter((t) => lists.some((l) => l.id === t.listId));
  const completedTasks = userTasks.filter((t) => t.status === "completed");
  const pendingTasks = userTasks.filter((t) => t.status === "pending");
  const completionRate =
    userTasks.length > 0
      ? Math.round((completedTasks.length / userTasks.length) * 100)
      : 0;

  const stats = [
    {
      label: "Listas creadas",
      value: createdLists.length,
      icon: FolderOpen,
      color: "text-blue-600",
      bgStyle: {
        backgroundColor: "rgba(37,99,235,0.08)",
      } as React.CSSProperties,
    },
    {
      label: "Listas compartidas",
      value: sharedLists.length,
      icon: Users,
      color: "",
      bgStyle: {
        backgroundColor: "var(--bg-secondary)",
      } as React.CSSProperties,
    },
    {
      label: "Tareas completadas",
      value: completedTasks.length,
      icon: CheckCircle2,
      color: "text-blue-600",
      bgStyle: {
        backgroundColor: "rgba(37,99,235,0.08)",
      } as React.CSSProperties,
    },
    {
      label: "Tareas pendientes",
      value: pendingTasks.length,
      icon: Clock,
      color: "",
      bgStyle: {
        backgroundColor: "var(--bg-secondary)",
      } as React.CSSProperties,
    },
  ];

  return (
    <>
      <ProfileHeader />
      <div
        className="min-h-screen"
        style={{ backgroundColor: "var(--bg-secondary)" }}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 md:px-8 pt-4 sm:pt-6 md:pt-8 pb-6 md:pb-12">
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="tl-card overflow-hidden mb-6"
          >
            {/* Subtle brand band */}
            <div
              className="h-20 sm:h-24"
              style={{
                background:
                  "linear-gradient(120deg, var(--accent-soft-strong), var(--accent-soft) 55%, transparent)",
                borderBottom: "1px solid var(--border-color)",
              }}
              aria-hidden
            />
            <div className="px-4 sm:px-6 md:px-8 pb-5 sm:pb-6">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 -mt-10 sm:-mt-12">
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full flex-shrink-0 group self-start"
                  style={{ boxShadow: "0 0 0 4px var(--bg-card), var(--shadow-panel)" }}
                  aria-label="Cambiar foto de perfil"
                  title="Cambiar foto de perfil"
                >
                  <Avatar
                    name={user.name}
                    photoURL={user.photoURL}
                    size="xl"
                    className="!w-full !h-full text-2xl"
                  />
                  <span className="absolute inset-0 rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center">
                    <Camera size={20} />
                  </span>
                </button>
                <div className="flex-1 min-w-0 sm:pb-1">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <h1
                      className="text-xl sm:text-2xl font-semibold tracking-tight truncate max-w-full"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {user.name}
                    </h1>
                    <Badge
                      variant={
                        user.plan === "pro" || user.plan === "business"
                          ? "blue"
                          : "default"
                      }
                    >
                      {user.plan === "business"
                        ? "Business"
                        : user.plan === "pro"
                          ? "Pro"
                          : "Gratis"}
                    </Badge>
                  </div>
                  <div
                    className="flex items-center gap-x-4 gap-y-1 mt-1.5 text-[13px] flex-wrap min-w-0"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Mail size={13} className="flex-shrink-0" />
                      <span className="truncate">{user.email}</span>
                    </span>
                    <span
                      className="flex items-center gap-1.5"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      <Calendar size={13} className="flex-shrink-0" />
                      Miembro desde {joinDate}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <button type="button" onClick={handleOpenEdit} className="tl-btn tl-btn-secondary flex-1 sm:flex-none">
                    <Edit2 size={14} /> Editar perfil
                  </button>
                  <button type="button" onClick={() => router.push("/pricing")} className="tl-btn tl-btn-secondary flex-1 sm:flex-none">
                    <Crown size={14} /> Planes
                  </button>
                </div>
              </div>

              {/* Personal statistics */}
              <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
                {stats.map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border p-3.5 sm:p-4 flex items-center gap-3 min-w-0"
                    style={{
                      backgroundColor: "var(--bg-primary)",
                      borderColor: "var(--border-color)",
                    }}
                  >
                    <span
                      className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      <s.icon size={17} />
                    </span>
                    <div className="min-w-0">
                      <p
                        className="text-xl font-semibold leading-none tabular-nums"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {s.value}
                      </p>
                      <p
                        className="text-[12px] mt-1 leading-tight"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {s.label}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {userTasks.length > 0 && (
                <div className="mt-5">
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="text-[12px] font-medium flex items-center gap-1.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <TrendingUp size={13} />
                      Progreso general de tareas
                    </span>
                    <span
                      className="text-[12px] font-semibold tabular-nums"
                      style={{ color: "var(--accent)" }}
                    >
                      {completionRate}%
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--bg-tertiary)" }}
                    role="progressbar"
                    aria-valuenow={completionRate}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Progreso general de tareas"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${completionRate}%`, backgroundColor: "var(--accent)" }}
                    />
                  </div>
                </div>
              )}
            </div>
          </motion.section>

          {/* Secciones inferiores */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            {/* Mis listas */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="tl-card p-4 sm:p-6"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between mb-4">
                <h2
                  className="text-sm font-semibold flex items-center gap-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  <FolderOpen size={16} className="text-blue-600" />
                  Mis listas recientes
                </h2>
                <Link
                  href="/dashboard?section=lists"
                  className="text-xs text-blue-600 hover:underline flex items-center gap-0.5"
                >
                  Ver todas <ChevronRight size={12} />
                </Link>
              </div>
              {createdLists.length === 0 ? (
                <p
                  className="text-sm text-center py-4"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Sin listas todavía
                </p>
              ) : (
                <div className="space-y-2">
                  {createdLists.slice(0, 4).map((list) => (
                    <Link
                      key={list.id}
                      href={`/lists/${list.id}`}
                      className="flex items-center gap-3 p-3 rounded-xl transition-colors group"
                      style={{
                        color: "var(--text-secondary)",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor =
                          "var(--bg-hover)";
                        e.currentTarget.style.color = "var(--text-primary)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "transparent";
                        e.currentTarget.style.color = "var(--text-secondary)";
                      }}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ backgroundColor: "var(--bg-info)" }}
                      >
                        <FolderOpen size={14} style={{ color: "#2563eb" }} />
                      </div>
                      <span className="text-sm font-medium truncate flex-1">
                        {list.name}
                      </span>
                      <span className="text-xs flex-shrink-0" style={{ color: "var(--text-tertiary)" }}>
                        {list.members.length} miembro
                        {list.members.length !== 1 ? "s" : ""}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </motion.div>

            {/* Cuenta y plan */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="tl-card p-4 sm:p-6"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-color)",
              }}
            >
              <h2
                className="text-sm font-semibold flex items-center gap-2 mb-4"
                style={{ color: "var(--text-primary)" }}
              >
                <Shield size={16} className="text-blue-600" />
                Cuenta
              </h2>
              <div className="space-y-3">
                <div
                  className="flex items-center justify-between p-3 rounded-xl"
                  style={{ backgroundColor: "var(--bg-secondary)" }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: "rgba(37,99,235,0.08)" }}
                    >
                      <Mail size={14} className="text-blue-600" />
                    </div>
                    <div>
                      <p
                        className="text-xs font-medium"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Correo electrónico
                      </p>
                      <p
                        className="text-xs truncate"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {user.email}
                      </p>
                    </div>
                  </div>
                  <CheckCircle2
                    size={14}
                    className="text-blue-500 flex-shrink-0"
                  />
                </div>

                <div
                  className="flex items-center justify-between p-3 rounded-xl"
                  style={{ backgroundColor: "var(--bg-secondary)" }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: "rgba(37,99,235,0.08)" }}
                    >
                      <Crown size={14} className="text-blue-600" />
                    </div>
                    <div>
                      <p
                        className="text-xs font-medium"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Plan actual
                      </p>
                      <p
                        className="text-xs"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {user.plan === "business"
                          ? "Plan empresarial completo"
                          : (() => {
                              const f = PLAN_FEATURES[(user.plan || "free") as Plan] || PLAN_FEATURES.free;
                              const lim = (n: number, one: string, many: string) =>
                                Number.isFinite(n) ? `${n} ${n === 1 ? one : many}` : `${many.charAt(0).toUpperCase() + many.slice(1)} ilimitadas`;
                              return `${lim(f.maxLists, "lista", "listas")} · ${lim(f.maxTasksPerList, "tarea por lista", "tareas por lista")}`;
                            })()}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      user.plan === "pro" || user.plan === "business"
                        ? "blue"
                        : "default"
                    }
                    className="text-[10px]"
                  >
                    {user.plan === "business"
                      ? "BUSINESS"
                      : user.plan === "pro"
                        ? "PRO"
                        : "Gratis"}
                  </Badge>
                </div>

                {user && <SubscriptionManager userId={user.id} />}

                {/* Toggle de tema rápido en el perfil */}
                <div
                  className="flex items-center justify-between p-3 rounded-xl"
                  style={{ backgroundColor: "var(--bg-secondary)" }}
                >
                  <div className="flex flex-col gap-0.5">
                    <p
                      className="text-xs font-medium"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Tema de Tasklyn
                    </p>
                    <p
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      Alterna entre modo claro y oscuro desde tu perfil.
                    </p>
                  </div>
                  {/* Linear-style Segment Control Theme Selector */}
                  <div
                    className="flex items-center p-1 rounded-lg border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                    }}
                  >
                    <button
                      onClick={() => theme === "dark" && toggleTheme()}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-300"
                      style={{
                        backgroundColor:
                          theme === "light" ? "var(--bg-card)" : "transparent",
                        color:
                          theme === "light"
                            ? "#2563eb"
                            : "var(--text-secondary)",
                        boxShadow:
                          theme === "light"
                            ? "0 1px 3px rgba(0,0,0,0.1)"
                            : "none",
                      }}
                    >
                      <Sun size={14} />
                      Claro
                    </button>
                    <button
                      onClick={() => theme === "light" && toggleTheme()}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-300"
                      style={{
                        backgroundColor:
                          theme === "dark" ? "var(--bg-card)" : "transparent",
                        color:
                          theme === "dark"
                            ? "#2563eb"
                            : "var(--text-secondary)",
                        boxShadow:
                          theme === "dark"
                            ? "0 1px 3px rgba(0,0,0,0.1)"
                            : "none",
                      }}
                    >
                      <Moon size={14} />
                      Oscuro
                    </button>
                  </div>
                </div>

                <Link
                  href="/settings"
                  className="flex items-center justify-between p-3 rounded-xl transition-colors"
                  style={{ backgroundColor: "var(--bg-secondary)" }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--bg-hover)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor =
                      "var(--bg-secondary)";
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: "var(--bg-tertiary)" }}
                    >
                      <Settings
                        size={14}
                        style={{ color: "var(--text-secondary)" }}
                      />
                    </div>
                    <p
                      className="text-xs font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Configuración
                    </p>
                  </div>
                  <ChevronRight
                    size={14}
                    style={{ color: "var(--text-tertiary)" }}
                  />
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="tl-btn tl-btn-ghost w-full !justify-start !text-[var(--text-error)] hover:!bg-[var(--bg-error)]"
                >
                  <LogOut size={14} /> Cerrar sesión
                </button>
              </div>
            </motion.div>

            {/* Historial de facturas */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 }}
              className="tl-card p-4 sm:p-6 lg:col-span-2"
            >
              <h2
                className="text-sm font-semibold flex items-center gap-2 mb-4"
                style={{ color: "var(--text-primary)" }}
              >
                <Receipt size={16} className="text-blue-600" />
                Historial de pagos
              </h2>
              <InvoiceHistory />
            </motion.div>
          </div>
        </div>
      </div>
      {/* Photo Cropper Modal - Z-INDEX 100000 POR ENCIMA DE TODO */}
      <PhotoCropperModal
        imageSrc={cropImageSrc || ""}
        isOpen={!!cropImageSrc}
        onClose={() => setCropImageSrc(null)}
        onCropComplete={handleCropComplete}
        onDelete={editPhotoURL ? handleDeletePhoto : undefined}
        currentPhotoURL={editPhotoURL}
      />

      {/* Edit Profile Modal */}
      <Modal
        isOpen={showEditProfile && !cropImageSrc}
        onClose={() => setShowEditProfile(false)}
        title="Editar perfil"
        size="md"
        footer={
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => setShowEditProfile(false)}
              disabled={isSavingProfile}
              className="flex-1 h-10"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSaveProfile}
              disabled={!editName.trim() || isSavingProfile}
              isLoading={isSavingProfile}
              className="flex-1 h-10"
            >
              Guardar cambios
            </Button>
          </div>
        }
      >
        <div className="px-5 sm:px-6 py-5 space-y-6">
          {/* Photo Section */}
          <div className="flex flex-col items-center">
            <div className="relative group">
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center overflow-hidden transition-all"
                style={{ backgroundColor: "var(--bg-secondary)" }}
              >
                {editPhotoURL ? (
                  <img
                    src={editPhotoURL}
                    alt="Profile"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User size={36} style={{ color: "var(--border-color)" }} />
                )}
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all hover:scale-105 active:scale-95"
                style={{
                  backgroundColor: "#2563eb",
                  color: "#ffffff",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "#1d4ed8";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "#2563eb";
                }}
              >
                <Camera size={14} />
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />
            <p
              className="text-xs mt-3 font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              {editPhotoURL
                ? "Cambiar foto de perfil"
                : "Agregar foto de perfil"}
            </p>

            {editPhotoURL && (
              <button
                onClick={handleDeletePhoto}
                className="mt-2 text-xs text-red-500 hover:text-red-600 font-medium transition-colors flex items-center gap-1"
              >
                <Trash2 size={12} />
                Eliminar foto
              </button>
            )}
          </div>

          <div
            className="h-px"
            style={{ backgroundColor: "var(--border-color)" }}
          />

          {/* Name Input */}
          <div className="space-y-2">
            <label
              className="text-sm font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              Nombre completo
            </label>
            <Input
              placeholder="Tu nombre"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSaveProfile()}
              autoFocus
              className="h-11 transition-colors"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--border-input)",
              }}
            />
          </div>

          {/* Email (read only) */}
          <div className="space-y-2">
            <label
              className="text-sm font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              Correo electrónico
            </label>
            <div
              className="h-11 px-3 flex items-center rounded-lg text-sm border border-transparent"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-tertiary)",
              }}
            >
              {user.email}
            </div>
            <p
              className="text-[11px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              El correo no se puede cambiar
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}
