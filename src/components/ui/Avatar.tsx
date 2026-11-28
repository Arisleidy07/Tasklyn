"use client";

import React, { useState } from "react";
import { cn, getInitials } from "@/lib/utils";

interface AvatarProps {
  name: string;
  photoURL?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const sizeMap = {
  sm: "h-7 w-7 text-[10px]",
  md: "h-8 w-8 text-xs",
  lg: "h-10 w-10 text-sm",
  xl: "h-16 w-16 text-xl",
};

const colors = [
  "bg-blue-500",
  "bg-sky-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-indigo-500",
  "bg-teal-500",
];

function getColorFromName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
}

export default function Avatar({
  name,
  photoURL,
  size = "md",
  className,
}: AvatarProps) {
  // Remember which URL failed so a new photoURL is retried automatically.
  const [failedURL, setFailedURL] = useState<string | null>(null);
  const error = !!photoURL && failedURL === photoURL;

  if (photoURL && !error) {
    return (
      <img
        src={photoURL}
        alt={name}
        onError={() => {
          console.warn("[Avatar] Failed to load photoURL:", photoURL);
          setFailedURL(photoURL);
        }}
        className={cn("rounded-full object-cover", sizeMap[size], className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full flex items-center justify-center font-semibold text-white",
        sizeMap[size],
        getColorFromName(name),
        className,
      )}
    >
      {getInitials(name)}
    </div>
  );
}
