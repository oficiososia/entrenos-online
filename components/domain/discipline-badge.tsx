import * as React from "react";
import { Bike, Dumbbell, Footprints, Waves, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export type DisciplineCode = "natacion" | "ciclismo" | "carrera";

interface DisciplineBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  code: DisciplineCode;
  size?: "sm" | "md";
  showLabel?: boolean;
  /** Texto en lugar del nombre de la disciplina (p. ej. «Trail» o «Bici indoor»). */
  label?: string;
}

const DISCIPLINE_META: Record<
  DisciplineCode,
  { label: string; icon: LucideIcon; bg: string; text: string }
> = {
  natacion: {
    label: "Natación",
    icon: Waves,
    bg: "bg-discipline-natacion/10",
    text: "text-discipline-natacion-ink",
  },
  ciclismo: {
    label: "Ciclismo",
    icon: Bike,
    bg: "bg-discipline-ciclismo/10",
    text: "text-discipline-ciclismo-ink",
  },
  carrera: {
    label: "Carrera",
    icon: Footprints,
    bg: "bg-discipline-carrera/10",
    text: "text-discipline-carrera-ink",
  },
};

export function DisciplineBadge({
  code,
  size = "md",
  showLabel = true,
  label,
  className,
  ...props
}: DisciplineBadgeProps) {
  const meta = DISCIPLINE_META[code];
  const Icon = meta.icon;
  const isSm = size === "sm";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-medium",
        meta.bg,
        meta.text,
        isSm ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs",
        className,
      )}
      {...props}
    >
      <Icon className={isSm ? "size-3" : "size-3.5"} aria-hidden="true" />
      {showLabel ? (label ?? meta.label) : <span className="sr-only">{label ?? meta.label}</span>}
    </span>
  );
}

/**
 * El chip del GIMNASIO, con la misma forma que el de las tres disciplinas y en
 * gris (no tiene color de disciplina propio). Lo usa la tabla «Por disciplina»
 * de la ficha, donde el gimnasio salía como texto suelto (pulido 21-dic-2026).
 */
export function ChipDeGimnasio({
  size = "md",
  label = "Gimnasio",
  className,
  ...props
}: Omit<DisciplineBadgeProps, "code" | "showLabel">) {
  const isSm = size === "sm";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-secondary font-medium text-foreground/80",
        isSm ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs",
        className,
      )}
      {...props}
    >
      <Dumbbell className={isSm ? "size-3" : "size-3.5"} aria-hidden="true" />
      {label}
    </span>
  );
}
