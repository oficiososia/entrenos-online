"use client";

import * as React from "react";

import { Badge } from "@/components/ui/badge";

/**
 * Información mínima del último cambio de un campo, tal y como la devuelve
 * `fetchAthleteWithFieldOrigins` en `lib/athletes/field-actions.ts`.
 */
export interface FieldOriginInfo {
  updated_by_role: "coach" | "athlete";
  updated_at: string;
  updated_by_name: string | null;
}

interface FieldOriginBadgeProps {
  origin?: FieldOriginInfo | null;
  /** Override del "now" — útil para tests deterministas. */
  now?: Date;
  /**
   * Versión corta para la ficha densa («Por ti · hace 2 meses»): dice lo
   * mismo con menos ancho; la frase entera queda en el `title`.
   */
  compact?: boolean;
}

/**
 * Badge que indica quién rellenó por última vez un campo del atleta y cuándo.
 * Se renderiza junto a cada campo editable del form (BD.4).
 *
 * - Si `origin` es `null`/`undefined` → no renderiza nada.
 * - Color: `secondary` cuando el coach lo rellenó; `default` cuando lo hizo el
 *   atleta (más visible — el coach debe saber qué tocó el atleta).
 */
export function FieldOriginBadge({
  origin,
  now,
  compact = false,
}: FieldOriginBadgeProps) {
  if (!origin) return null;

  const isCoach = origin.updated_by_role === "coach";
  const who = isCoach ? "ti" : (origin.updated_by_name?.trim() || "el atleta");
  const when = formatRelative(origin.updated_at, now);
  const label = isCoach
    ? `Rellenado por ti · ${when}`
    : `Rellenado por ${who} · ${when}`;
  const shortLabel = `Por ${who} · ${when}`;

  return (
    <Badge
      variant={isCoach ? "secondary" : "default"}
      className={compact ? "h-4 px-1.5 text-[10px] font-normal" : "text-[10px] font-normal"}
      data-testid="field-origin-badge"
      data-role={origin.updated_by_role}
      title={compact ? label : undefined}
    >
      {compact ? shortLabel : label}
    </Badge>
  );
}

/**
 * Convierte un ISO timestamp en "hace N (minutos|horas|días|meses|años)" en
 * español. Usa `Intl.RelativeTimeFormat` cuando está disponible y un fallback
 * simple en caso contrario (entornos antiguos / SSR sin Intl).
 */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "hace un momento";

  const diffSec = Math.round((then.getTime() - now.getTime()) / 1000);
  const absSec = Math.abs(diffSec);

  // Umbral por unidad. Como queremos pasado, usamos diffSec negativo a Intl.
  const UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; sec: number }> = [
    { unit: "year", sec: 60 * 60 * 24 * 365 },
    { unit: "month", sec: 60 * 60 * 24 * 30 },
    { unit: "day", sec: 60 * 60 * 24 },
    { unit: "hour", sec: 60 * 60 },
    { unit: "minute", sec: 60 },
  ];

  for (const { unit, sec } of UNITS) {
    if (absSec >= sec) {
      const value = Math.round(diffSec / sec);
      try {
        return new Intl.RelativeTimeFormat("es", { numeric: "auto" }).format(
          value,
          unit,
        );
      } catch {
        // Fallback básico en castellano.
        return `hace ${Math.abs(value)} ${unitNameEs(unit, Math.abs(value))}`;
      }
    }
  }
  return "hace un momento";
}

function unitNameEs(unit: Intl.RelativeTimeFormatUnit, n: number): string {
  switch (unit) {
    case "year":
      return n === 1 ? "año" : "años";
    case "month":
      return n === 1 ? "mes" : "meses";
    case "day":
      return n === 1 ? "día" : "días";
    case "hour":
      return n === 1 ? "hora" : "horas";
    case "minute":
      return n === 1 ? "minuto" : "minutos";
    default:
      return "";
  }
}
