"use client";

import React, { useState, useRef } from "react";
import Button from "@/components/ui/Button";
import AutoResizeTextarea from "@/components/ui/AutoResizeTextarea";
import { useTaskStore } from "@/stores/taskStore";
import { useAuthStore } from "@/stores/authStore";
import type { Task } from "@/types";
import {
  normalizeMapsUrl,
  isMapsUrl,
  isInvalidMapsInput,
} from "@/lib/location";
import {
  Plus,
  X,
  Phone,
  MapPin,
  Tag,
  Flag,
  AlertCircle,
  Paperclip,
  Link as LinkIcon,
  Upload,
  Image as ImageIcon,
  Video,
  FileText,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface CreateTaskFormProps {
  listId: string;
  onCreated?: () => void;
}

export default function CreateTaskForm({
  listId,
  onCreated,
}: CreateTaskFormProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [locationUrl, setLocationUrl] = useState("");
  const [phoneNumbers, setPhoneNumbers] = useState<string[]>([""]);
  const [priority, setPriority] = useState<
    "low" | "normal" | "medium" | "high" | "urgent" | undefined
  >(undefined);
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>(
    {},
  );
  const imageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const user = useAuthStore((s) => s.user);
  const createTask = useTaskStore((s) => s.createTask);

  const reset = () => {
    setTitle("");
    setDescription("");
    setLocation("");
    setLocationUrl("");
    setPhoneNumbers([""]);
    setPriority(undefined);
    setTags([]);
    setTagInput("");
    setError(null);
    setSelectedFiles([]);
    setUploadProgress({});
    if (imageInputRef.current) imageInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (videoInputRef.current) videoInputRef.current.value = "";
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleAddPhone = () => setPhoneNumbers((p) => [...p, ""]);
  const handleRemovePhone = (index: number) =>
    setPhoneNumbers((p) => p.filter((_, i) => i !== index));
  const handlePhoneChange = (index: number, value: string) => {
    const next = [...phoneNumbers];
    next[index] = value;
    setPhoneNumbers(next);
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleCameraSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !user) return;

    const validPhones = phoneNumbers.filter((p) => p.trim());
    try {
      const attachments = selectedFiles.map((file) => ({
        file,
        uploadedBy: user.id,
        uploadedByName: user.name,
      }));

      await createTask({
        listId,
        title: title.trim(),
        description: description.trim(),
        createdBy: user.id,
        location: location.trim() || undefined,
        locationUrl:
          locationUrl.trim() && isMapsUrl(locationUrl)
            ? normalizeMapsUrl(locationUrl)
            : undefined,
        phoneNumbers: validPhones.length > 0 ? validPhones : undefined,
        priority: priority || undefined,
        tags: tags.length > 0 ? tags : undefined,
        attachments,
      });
      reset();
      setIsOpen(false);
      onCreated?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo crear la tarea",
      );
    }
  };

  // Helper to format file size
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const removeTag = (t: string) =>
    setTags((prev) => prev.filter((x) => x !== t));

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full min-h-10 flex items-center gap-2.5 px-4 py-3 rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer group"
        style={{
          borderColor: "var(--border-color)",
          color: "var(--text-tertiary)",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = "var(--border-input-focus)";
          e.currentTarget.style.color = "var(--text-link)";
          e.currentTarget.style.backgroundColor = "var(--bg-info)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = "var(--border-color)";
          e.currentTarget.style.color = "var(--text-tertiary)";
          e.currentTarget.style.backgroundColor = "transparent";
        }}
      >
        <div
          className="w-6 h-6 rounded-full flex items-center justify-center transition-colors"
          style={{ backgroundColor: "var(--bg-info)" }}
        >
          <Plus size={14} style={{ color: "var(--text-link)" }} />
        </div>
        <span className="text-sm font-medium">Agregar tarea</span>
      </button>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-2xl p-4 sm:p-5"
      style={{
        border: "1px solid var(--border-color)",
        backgroundColor: "var(--bg-card)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Title */}
        <div>
          <label
            className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
            style={{ color: "var(--text-tertiary)" }}
          >
            Título
          </label>
          <AutoResizeTextarea
            id="create-task-title"
            value={title}
            onChange={setTitle}
            placeholder="¿Qué hay que hacer?"
            autoFocus
            className="w-full px-4 py-3 rounded-xl text-base font-medium leading-snug focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
            style={{
              border: "1px solid var(--border-input)",
              backgroundColor: "var(--bg-input)",
              color: "var(--text-primary)",
            }}
            minRows={1}
            maxRows={4}
          />
        </div>

        {/* Description */}
        <div>
          <label
            className="block text-[11px] font-semibold uppercase tracking-wide mb-1.5"
            style={{ color: "var(--text-tertiary)" }}
          >
            Descripción{" "}
            <span className="font-normal normal-case tracking-normal opacity-80">
              (opcional)
            </span>
          </label>
          <AutoResizeTextarea
            id="create-task-description"
            value={description}
            onChange={setDescription}
            placeholder="Detalles, contexto o pasos..."
            className="w-full px-4 py-2.5 rounded-xl text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
            style={{
              border: "1px solid var(--border-input)",
              backgroundColor: "var(--bg-input)",
              color: "var(--text-primary)",
            }}
            minRows={2}
            maxRows={6}
          />
        </div>

        {/* File Attachments - MOVED HERE */}
        <div>
          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide mb-2"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Paperclip size={12} />
            Archivos adjuntos
          </label>

          {/* Hidden file inputs */}
          <input
            ref={imageInputRef}
            type="file"
            multiple
            accept="image/*"
            onChange={handleImageSelect}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleCameraSelect}
            className="hidden"
          />
          <input
            ref={videoInputRef}
            type="file"
            multiple
            accept="video/*"
            onChange={handleVideoSelect}
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.txt"
            onChange={handleFileSelect}
            className="hidden"
          />

          {/* Action buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 !important">
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="h-12 px-3 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] !important"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-color)",
              }}
            >
              <ImageIcon size={18} className="flex-shrink-0" />
              <span className="!block">Galería</span>
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="h-12 px-3 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] !important"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-color)",
              }}
            >
              <Upload size={18} className="flex-shrink-0" />
              <span className="!block">Cámara</span>
            </button>
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="h-12 px-3 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] !important"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-color)",
              }}
            >
              <Video size={18} className="flex-shrink-0" />
              <span className="!block">Videos</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-12 px-3 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] !important"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-color)",
              }}
            >
              <FileText size={18} className="flex-shrink-0" />
              <span className="!block">Archivos</span>
            </button>
          </div>

          {/* Selected files preview */}
          <AnimatePresence>
            {selectedFiles.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="flex flex-col gap-2 mt-3"
              >
                {selectedFiles.map((file, index) => {
                  const isImage = file.type.startsWith("image/");
                  const isVideo = file.type.startsWith("video/");

                  return (
                    <div
                      key={index}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        border: "1px solid var(--border-color)",
                      }}
                    >
                      {isImage ? (
                        <div className="w-10 h-10 rounded overflow-hidden flex-shrink-0 bg-gray-100">
                          <img
                            src={URL.createObjectURL(file)}
                            alt={file.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : isVideo ? (
                        <Video
                          size={20}
                          style={{ color: "var(--text-tertiary)" }}
                        />
                      ) : (
                        <FileText
                          size={20}
                          style={{ color: "var(--text-tertiary)" }}
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <p
                          className="text-sm truncate"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {file.name}
                        </p>
                        <p
                          className="text-xs"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {formatFileSize(file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(index)}
                        className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-error)" }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Location */}
        <div>
          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide mb-1.5"
            style={{ color: "var(--text-tertiary)" }}
          >
            <MapPin size={12} />
            Ubicación
          </label>
          <div className="space-y-2">
            <input
              id="create-task-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Dirección o nombre del lugar"
              className="w-full h-11 px-4 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
              style={{
                border: "1px solid var(--border-input)",
                backgroundColor: "var(--bg-input)",
                color: "var(--text-primary)",
              }}
            />
            <div className="relative">
              <LinkIcon
                size={14}
                className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--text-tertiary)" }}
              />
              <input
                id="create-task-location-url"
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={locationUrl}
                onChange={(e) => setLocationUrl(e.target.value)}
                placeholder="Enlace de Google Maps (opcional)"
                className="w-full h-11 pl-10 pr-4 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
                style={{
                  border: `1px solid ${
                    isInvalidMapsInput(locationUrl)
                      ? "var(--text-error)"
                      : "var(--border-input)"
                  }`,
                  backgroundColor: "var(--bg-input)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
            {isInvalidMapsInput(locationUrl) && (
              <p className="text-xs" style={{ color: "var(--text-error)" }}>
                Pega un enlace válido de Google Maps (maps.app.goo.gl, google.com/maps…)
              </p>
            )}
          </div>
        </div>

        {/* Phones */}
        <div>
          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide mb-1.5"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Phone size={12} />
            Teléfonos de contacto
          </label>
          <div className="space-y-2">
            {phoneNumbers.map((phone, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="tel"
                  inputMode="tel"
                  placeholder={`Teléfono ${index + 1}`}
                  value={phone}
                  onChange={(e) => handlePhoneChange(index, e.target.value)}
                  className="flex-1 min-w-0 h-11 px-4 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
                  style={{
                    border: "1px solid var(--border-input)",
                    backgroundColor: "var(--bg-input)",
                    color: "var(--text-primary)",
                  }}
                />
                {phoneNumbers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemovePhone(index)}
                    aria-label="Quitar teléfono"
                    className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: "var(--text-tertiary)" }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.color = "var(--text-error)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.color = "var(--text-tertiary)")
                    }
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={handleAddPhone}
              className="flex items-center gap-1.5 text-sm font-medium h-9 px-1 -ml-1 rounded-md hover:opacity-80 transition-colors"
              style={{ color: "var(--text-link)" }}
            >
              <Plus size={14} />
              Agregar otro teléfono
            </button>
          </div>
        </div>

        {/* Priority */}
        <div>
          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide mb-2"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Flag size={12} />
            Prioridad
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {(
              [
                { value: "low" as const, label: "Baja", color: "#16a34a" },
                { value: "normal" as const, label: "Normal", color: "#2563eb" },
                { value: "medium" as const, label: "Media", color: "#d97706" },
                { value: "high" as const, label: "Alta", color: "#ea580c" },
                {
                  value: "urgent" as const,
                  label: "Urgente",
                  color: "#dc2626",
                },
              ] as const
            ).map((p) => {
              const selected = priority === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPriority(selected ? undefined : p.value)}
                  className="h-10 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                  style={{
                    backgroundColor: selected
                      ? `${p.color}1a`
                      : "var(--bg-secondary)",
                    color: selected ? p.color : "var(--text-secondary)",
                    border: selected
                      ? `1px solid ${p.color}`
                      : "1px solid var(--border-color)",
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tags */}
        <div>
          <label
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide mb-1.5"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Tag size={12} />
            Etiquetas
          </label>
          <input
            id="create-task-tags"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                const t = tagInput.trim().replace(/^#/, "");
                if (t && !tags.includes(t)) setTags([...tags, t]);
                setTagInput("");
              }
            }}
            placeholder="#etiqueta + Enter"
            className="w-full h-11 px-4 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
            style={{
              border: "1px solid var(--border-input)",
              backgroundColor: "var(--bg-input)",
              color: "var(--text-primary)",
            }}
          />
          <AnimatePresence>
            {tags.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="flex gap-1.5 flex-wrap mt-2"
              >
                {tags.map((t) => (
                  <span
                    key={t}
                    className="flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium"
                    style={{
                      backgroundColor: "var(--bg-info)",
                      color: "var(--text-link)",
                    }}
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => removeTag(t)}
                      className="hover:opacity-70 transition-opacity"
                      style={{ color: "inherit" }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {error && (
          <div
            className="flex items-start gap-2 p-3 rounded-xl text-sm"
            role="alert"
            style={{
              backgroundColor: "var(--bg-error)",
              color: "var(--text-error)",
              border: "1px solid var(--border-color)",
            }}
          >
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Actions */}
        <div
          className="flex items-center justify-end gap-2 pt-3 border-t"
          style={{ borderColor: "var(--border-color)" }}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setIsOpen(false);
              reset();
            }}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={!title.trim()}
            icon={<Plus size={14} />}
          >
            Crear tarea
          </Button>
        </div>
      </form>
    </motion.div>
  );
}
