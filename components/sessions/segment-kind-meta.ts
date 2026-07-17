/**
 * Metadata por tipo de segmento (icono, etiqueta, acento, descripción).
 *
 * Extraído de `session-segment-row.tsx` para poder reusarlo sin arrastrar
 * las dependencias pesadas de ese módulo (dnd-kit, Select, SaveBlockDialog,
 * parser...) en sitios que solo necesitan el mapa de metadata — p.ej. el
 * resumen compacto de bloques en la celda de periodización
 * (`session-blocks-summary.tsx`).
 *
 * Módulo puro: sin `"use client"` ni `"server-only"`, importable desde
 * cualquier componente cliente o servidor.
 */

import {
  Flame,
  Shuffle,
  Snowflake,
  Target,
  Text,
  type LucideIcon,
} from "lucide-react"

import type { SegmentKind } from "@/components/sessions/session-builder-types"

export const SEGMENT_KIND_META: Record<
  SegmentKind,
  { label: string; icon: LucideIcon; accent: string; description: string }
> = {
  warmup: {
    label: "Calentamiento",
    icon: Flame,
    accent: "text-amber-600",
    description: "Activación previa al bloque principal.",
  },
  main: {
    label: "Principal",
    icon: Target,
    accent: "text-foreground",
    description: "El bloque clave de la sesión.",
  },
  cooldown: {
    label: "Vuelta a la calma",
    icon: Snowflake,
    accent: "text-sky-600",
    description: "Recuperación al final de la sesión.",
  },
  transition: {
    label: "Transición",
    icon: Shuffle,
    accent: "text-violet-600",
    description: "Cambio de disciplina (triatlón, multi-sport).",
  },
  free: {
    label: "Libre",
    icon: Text,
    accent: "text-muted-foreground",
    description: "Bloque sin tipo específico.",
  },
}
