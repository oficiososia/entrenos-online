"use client";

import * as React from "react";
import { History } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  fetchFieldHistory,
  type FieldHistoryEntry,
} from "@/lib/athletes/field-actions";
import type { AthleteEditableField } from "@/lib/athletes/editable-fields";
import { formatRelative } from "@/components/athletes/field-origin-badge";
import { WEEKDAY_LABELS, formatNumber } from "@/lib/format";

/* -------------------------------------------------------------------------- */
/* Props                                                                       */
/* -------------------------------------------------------------------------- */

export interface FieldHistoryModalProps {
  athleteId: string;
  /** Nombre del campo (debe estar en ATHLETE_EDITABLE_FIELDS). */
  field: string;
  /** Etiqueta humana en español para el título del modal. */
  fieldLabelEs: string;
  /** Override del trigger por defecto (botón con icono History). */
  trigger?: React.ReactNode;
  /**
   * Override del cargador — útil para tests. Si no se proporciona, se usa
   * `fetchFieldHistory` del server.
   */
  loadHistory?: (input: {
    athleteId: string;
    field: string;
    limit: number;
  }) => Promise<FieldHistoryEntry[]>;
  /** Override del "now" — útil para tests deterministas. */
  now?: Date;
}

/* -------------------------------------------------------------------------- */
/* Componente principal                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Modal "Ver historial" de un campo concreto del atleta.
 *
 * - Lazy: NO fetcha hasta que el usuario abre el modal por primera vez.
 * - Muestra las últimas 20 entradas en orden cronológico inverso.
 * - Cada entrada muestra rol (badge), nombre, fecha relativa, y old → new.
 *
 * Accesibilidad: el `DialogTrigger` envuelve el trigger (con `asChild`), así
 * que tanto un Button como cualquier elemento clicable funciona.
 */
export function FieldHistoryModal({
  athleteId,
  field,
  fieldLabelEs,
  trigger,
  loadHistory,
  now,
}: FieldHistoryModalProps) {
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<FieldHistoryEntry[] | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  const fetcher = loadHistory ?? fetchFieldHistory;

  React.useEffect(() => {
    if (!open || items !== null) return;

    let cancelled = false;
    setIsPending(true);
    fetcher({
      athleteId,
      field: field as AthleteEditableField,
      limit: 20,
    })
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch((err) => {
        // Ante cualquier fallo: empty state, sin crash.
        console.error("[FieldHistoryModal]", err);
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setIsPending(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, items, athleteId, field, fetcher]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          (trigger as React.ReactElement | undefined) ?? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              aria-label={`Ver historial de cambios de ${fieldLabelEs}`}
              data-testid="field-history-trigger"
            >
              <History className="mr-1 h-3 w-3" />
              Historial
            </Button>
          )
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Historial: {fieldLabelEs}</DialogTitle>
        </DialogHeader>

        {isPending && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="field-history-loading"
          >
            Cargando…
          </p>
        )}

        {!isPending && items !== null && items.length === 0 && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="field-history-empty"
          >
            Este campo aún no tiene historial de cambios.
          </p>
        )}

        {!isPending && items !== null && items.length > 0 && (
          <ol
            className="max-h-96 space-y-3 overflow-y-auto pr-1"
            data-testid="field-history-list"
          >
            {items.map((item) => (
              <HistoryItem
                key={item.id}
                item={item}
                field={field}
                now={now}
              />
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* HistoryItem                                                                 */
/* -------------------------------------------------------------------------- */

interface HistoryItemProps {
  item: FieldHistoryEntry;
  field: string;
  now?: Date;
}

function HistoryItem({ item, field, now }: HistoryItemProps) {
  const isCoach = item.updated_by_role === "coach";
  const absoluteIso = item.updated_at;
  return (
    <li
      className="space-y-1 border-l-2 border-border pl-3"
      data-testid="field-history-item"
      data-role={item.updated_by_role}
    >
      <div className="flex items-center gap-2 text-sm">
        <Badge
          variant={isCoach ? "secondary" : "default"}
          className="text-[10px] font-normal"
        >
          {isCoach ? "Coach" : "Atleta"}
        </Badge>
        <span className="text-muted-foreground">
          {item.updated_by_name?.trim() || "Usuario"}
        </span>
        <time
          className="ml-auto text-xs text-muted-foreground"
          dateTime={absoluteIso}
          title={absoluteIso}
        >
          {formatRelative(absoluteIso, now)}
        </time>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className="text-muted-foreground line-through"
          data-testid="field-history-old"
        >
          {formatValue(item.old_value, field)}
        </span>
        <span aria-hidden="true">→</span>
        <span className="font-medium" data-testid="field-history-new">
          {formatValue(item.new_value, field)}
        </span>
      </div>
    </li>
  );
}

/* -------------------------------------------------------------------------- */
/* formatValue                                                                 */
/* -------------------------------------------------------------------------- */

const MODALITY_LABELS_ES: Record<string, string> = {
  triathlon: "Triatleta",
  running_only: "Solo running",
  cycling_only: "Solo ciclismo",
  swimming_only: "Solo natación",
};

const FITNESS_LEVEL_LABELS_ES: Record<string, string> = {
  weak: "Sin base",
  strong: "Con base sólida",
};

/**
 * Formatea un valor crudo del historial a una cadena legible en español según
 * el campo. Exportada para reutilización en tests.
 */
export function formatValue(value: unknown, field: string): string {
  if (value === null || value === undefined || value === "") {
    return "Sin definir";
  }

  switch (field) {
    case "modality": {
      const key = String(value);
      return MODALITY_LABELS_ES[key] ?? key;
    }

    case "includes_gym": {
      return value === true || value === "true" ? "Sí" : "No";
    }

    case "available_days": {
      if (!Array.isArray(value)) return String(value);
      const days = value
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
        .sort((a, b) => a - b);
      if (days.length === 0) return "Sin definir";
      return days.map((d) => WEEKDAY_LABEL_FULL[d - 1]).join(", ");
    }

    case "birthdate": {
      const s = String(value);
      // Esperamos ISO `YYYY-MM-DD` o ISO completo.
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[3]}/${m[2]}/${m[1]}`;
      return s;
    }

    case "current_fitness_level": {
      const key = String(value);
      return FITNESS_LEVEL_LABELS_ES[key] ?? key;
    }

    case "recovery_cycle_weeks": {
      const n = Number(value);
      if (!Number.isFinite(n)) return String(value);
      return n === 1 ? "1 semana" : `${n} semanas`;
    }

    case "weekly_hours_target":
    case "min_weekly_hours":
    case "max_weekly_hours": {
      const n = Number(value);
      if (!Number.isFinite(n)) return String(value);
      // Con 1 decimal solo si no es entero — y con COMA: esto escribía
      // `.toFixed(1)`, o sea «9.5 h» en el historial de un campo cuya ficha lo
      // enseña como «9,5 h». `formatNumber` es la fuente única.
      const rounded = Math.round(n * 10) / 10;
      return `${formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1)} h`;
    }

    // `athletes.body_weight_kg` es `numeric(5,2)`: un 72,5 caía al `default`,
    // salía por `String(value)` y se escribía «72.5» — punto inglés en el
    // historial de un campo cuya ficha (`athlete-thresholds-card`) dice
    // «con 72,5 kg». El botón de historial de este campo existe en
    // `athlete-form.tsx`, así que el modal se abre aunque hoy no haya filas.
    case "body_weight_kg": {
      const n = Number(value);
      if (!Number.isFinite(n)) return String(value);
      return `${formatNumber(n, "auto")} kg`;
    }

    default: {
      if (typeof value === "object") {
        try {
          return JSON.stringify(value);
        } catch {
          return String(value);
        }
      }
      return String(value);
    }
  }
}

/** Etiquetas de días completas para mostrar en historial (no compactas). */
const WEEKDAY_LABEL_FULL = [
  "Lun",
  "Mar",
  "Mié",
  "Jue",
  "Vie",
  "Sáb",
  "Dom",
] as const;

// Referencia para callers que quieran sus propias etiquetas compactas.
export { WEEKDAY_LABELS };
