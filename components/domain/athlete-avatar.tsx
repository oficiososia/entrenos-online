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

// 10 paletas con texto blanco a ≥ 4,5:1 (WCAG AA; medido con los oklch de
// Tailwind 4: la más justa, yellow-700, da 4,92). Eran los tonos 500/600 y
// casi todos se quedaban entre 2,4 y 4,4 — el magenta, 3,54 (QA 14-dic #2):
// se conserva el tono y se baja a 600/700. No usamos paletas reservadas para
// disciplinas/zonas (evita confusión semántica).
const PALETTES = [
  "bg-rose-700",
  "bg-pink-700",
  "bg-fuchsia-700",
  "bg-purple-600",
  "bg-violet-600",
  "bg-indigo-600",
  "bg-sky-700",
  "bg-teal-700",
  "bg-lime-700",
  "bg-yellow-700",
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
          size === "sm" && "text-xs",
          size === "md" && "text-xs",
          size === "lg" && "text-sm",
        )}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
