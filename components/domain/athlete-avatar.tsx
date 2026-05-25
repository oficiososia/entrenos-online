import * as React from "react";

import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface AthleteAvatarProps {
  firstName: string;
  lastName: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  /**
   * URL pública de la foto del atleta. Si está presente se renderiza la
   * imagen y el fallback con iniciales solo se muestra mientras carga o si
   * la carga falla.
   */
  photoUrl?: string | null;
}

// 10 paletas con buen contraste sobre el texto blanco. No usamos paletas
// reservadas para disciplinas/zonas (evita confusión semántica).
const PALETTES = [
  "bg-rose-500",
  "bg-pink-500",
  "bg-fuchsia-500",
  "bg-purple-500",
  "bg-violet-500",
  "bg-indigo-500",
  "bg-sky-500",
  "bg-teal-500",
  "bg-lime-600",
  "bg-yellow-600",
] as const;

function hashName(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getInitials(firstName: string, lastName: string): string {
  const a = firstName.trim().charAt(0).toUpperCase();
  const b = lastName.trim().charAt(0).toUpperCase();
  const result = `${a}${b}`;
  return result || "·";
}

export function AthleteAvatar({
  firstName,
  lastName,
  size = "md",
  className,
  photoUrl,
}: AthleteAvatarProps) {
  const initials = getInitials(firstName, lastName);
  const fullName = `${firstName} ${lastName}`.trim();
  const palette = PALETTES[hashName(fullName) % PALETTES.length];

  // base-ui Avatar usa size="sm" | "default" | "lg".
  const avatarSize = size === "md" ? "default" : size;

  return (
    <Avatar
      size={avatarSize}
      aria-label={fullName || "Atleta"}
      className={className}
    >
      {photoUrl ? (
        <AvatarImage src={photoUrl} alt={fullName || "Atleta"} />
      ) : null}
      <AvatarFallback
        className={cn(
          palette,
          "text-white font-semibold tracking-tight",
          size === "sm" && "text-[10px]",
          size === "md" && "text-xs",
          size === "lg" && "text-sm",
        )}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
