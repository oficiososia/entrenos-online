"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  XCircle,
  Lightbulb,
  AlertTriangle,
  Activity,
  BarChart2,
  Info,
  Pencil,
  X,
  Save,
  Loader2,
  Plus,
  Trash2,
  FileText,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PHASE_TOKENS } from "@/components/domain/zone-tokens";
import { formatNumber } from "@/lib/format";

import type {
  MethodologyWithRules,
  PhaseGuidance,
  ZoneTemplate,
  KnowledgeRef,
} from "./methodology-rules-actions";
import {
  updateMethodologyAction,
  updatePhaseGuidanceAction,
  updateZoneTemplatesAction,
} from "./methodology-update-actions";

// ─── Constants ─────────────────────────────────────────────────────────────────

/**
 * La etiqueta EN CASTELLANO de una fase. Esta pantalla cruza DOS vocabularios:
 *   - `training_phases.code` (base · especifico · pico · descarga · transicion
 *     · mantenimiento), que es lo que trae `phase_code`.
 *   - las CUATRO fases del motor (base · build · peak · race), en las que está
 *     escrita `methodology_zone_templates.phase_code` — ver
 *     `lib/periodization/phase-map.ts`.
 *
 * Las palabras NO se reescriben aquí: salen de `PHASE_TOKENS`
 * (components/domain/zone-tokens.ts), que es donde vive la etiqueta castellana
 * de cada fase canónica. Antes este mapa devolvía «Build», «Peak» y «Race»
 * —el identificador en inglés con la inicial en mayúscula— que no traducía
 * nada. La única entrada literal es `race`: la fase de COMPETICIÓN del
 * vocabulario de cuatro, que `PlanPhase` no tiene (su `taper` colapsa ahí).
 */
const PHASE_LABELS: Record<string, string> = {
  base: PHASE_TOKENS.base.label,
  especifico: PHASE_TOKENS.build.label,
  pico: PHASE_TOKENS.peak.label,
  descarga: PHASE_TOKENS.taper.label,
  transicion: PHASE_TOKENS.transition.label,
  mantenimiento: PHASE_TOKENS.maintenance.label,
  build: PHASE_TOKENS.build.label,
  peak: PHASE_TOKENS.peak.label,
  race: "Competición",
};

/**
 * `methodology_phase_guidance.taper_strategy` guarda uno de TRES códigos (ver
 * `20260620200000_methodology_phase_directives.sql`) y la pantalla los pintaba
 * crudos: «ESTRATEGIA DE TAPER: volume_down_intensity_hold». Se dicen con
 * palabras, que además es lo que el coach necesita leer para decidir.
 */
const TAPER_STRATEGY_LABELS: Record<string, string> = {
  volume_down_intensity_hold: "Baja el volumen y mantiene la intensidad",
  volume_and_intensity_down: "Bajan el volumen y la intensidad",
  intensity_first: "Recorta antes la intensidad que el volumen",
};

const PHASE_COLORS: Record<string, string> = {
  base: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  especifico: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  pico: "bg-red-500/10 text-red-600 border-red-500/20",
  descarga: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  transicion: "bg-slate-500/10 text-slate-600 border-slate-500/20",
  mantenimiento: "bg-purple-500/10 text-purple-600 border-purple-500/20",
};

/**
 * Mapa de color por zona — gradiente de intensidad fisiológica.
 * Z1/Z2 frío (recuperación/aeróbico), Z3 verde (umbral bajo),
 * Z4/Z5 ámbar/naranja (umbral/VO2), Z6+ rojo (anaeróbico/neuromuscular).
 * `fill` se usa en la barra apilada; `dot` en la leyenda.
 */
const ZONE_COLORS: Record<string, { fill: string; dot: string }> = {
  Z1: { fill: "bg-sky-300", dot: "bg-sky-300" },
  Z2: { fill: "bg-cyan-500", dot: "bg-cyan-500" },
  Z3: { fill: "bg-emerald-500", dot: "bg-emerald-500" },
  Z4: { fill: "bg-amber-400", dot: "bg-amber-400" },
  Z5: { fill: "bg-orange-500", dot: "bg-orange-500" },
  Z6: { fill: "bg-red-500", dot: "bg-red-500" },
  Z7: { fill: "bg-red-600", dot: "bg-red-600" },
  Z8: { fill: "bg-rose-700", dot: "bg-rose-700" },
};

const ZONE_FALLBACK = { fill: "bg-primary/60", dot: "bg-primary/60" };

/** Normaliza claves de zona ("z1", "Z1 ", "1") → "Z1" para casar con ZONE_COLORS. */
function normalizeZoneCode(code: string): string {
  const trimmed = code.trim().toUpperCase();
  if (/^\d+$/.test(trimmed)) return `Z${trimmed}`;
  return trimmed;
}

function zoneColors(code: string) {
  return ZONE_COLORS[normalizeZoneCode(code)] ?? ZONE_FALLBACK;
}

const DAY_ORDER = ["L", "M", "X", "J", "V", "S", "D"] as const;
const DAY_LABELS: Record<string, string> = {
  L: "Lun",
  M: "Mar",
  X: "Mié",
  J: "Jue",
  V: "Vie",
  S: "Sáb",
  D: "Dom",
};

interface DayChip {
  day: string;
  label: string;
  content: string;
  rest: boolean;
}

/**
 * Intenta parsear un patrón semanal tipo "L:off | M:Z4 3×10min | X:...".
 * Devuelve los chips si TODOS los segmentos casan el formato `Día:contenido`;
 * si no, devuelve null y el caller cae a texto legible.
 */
function parseWeeklyPattern(pattern: string): DayChip[] | null {
  const segments = pattern
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length < 2) return null;

  const chips: DayChip[] = [];
  for (const seg of segments) {
    const m = seg.match(/^([LMXJVSD])\s*:\s*(.*)$/i);
    if (!m) return null; // un solo segmento no encaja → no es este formato
    const day = m[1].toUpperCase();
    const content = m[2].trim();
    const rest = /^(off|descanso|rest|libre|-)$/i.test(content) || content === "";
    chips.push({ day, label: DAY_LABELS[day] ?? day, content, rest });
  }
  // ordena por día de la semana
  const dayIndex = (day: string) =>
    (DAY_ORDER as readonly string[]).indexOf(day);
  chips.sort((a, b) => dayIndex(a.day) - dayIndex(b.day));
  return chips;
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

/**
 * LA CONTINUIDAD NO ES UN PORCENTAJE, Y POR ESO NO SE PINTA COMO UNO.
 *
 * `methodology_phase_guidance.continuity_target_by_zone` guarda, por zona, UNA
 * de tres palabras: `fragmentado` · `mixto` · `continuo`. Dice **cómo se parte**
 * el trabajo de esa zona en esta fase (series cortas, mezcla, o un bloque
 * seguido), no **cuánto** de él se hace — el cuánto es `zones`/`target_pct`,
 * que es lo único que suma 100.
 *
 * Hasta hoy esto se pasaba a `ZoneDistribution`, que espera porcentajes:
 * imprimía `mixto%` en la leyenda y calculaba anchuras con
 * `Math.max("mixto", 0)` → `NaN`, así que la barra salía VACÍA y el
 * `aria-label` de su `role="img"` llegaba en blanco. Medido: **60 fases de 7
 * metodologías × 6 zonas = 360 chips**, todos rotos.
 *
 * ── POR QUÉ SE QUEDA AQUÍ Y NO SE QUITA ─────────────────────────────────────
 * Porque el sitio era el correcto y lo que fallaba era la FORMA. La tarjeta de
 * fase es exactamente donde vive la doctrina de (metodología × fase), y la
 * continuidad es doctrina de (metodología × fase × zona): justo debajo de la
 * distribución de intensidad, que responde la otra mitad de la misma pregunta.
 * Enseña `Z4 · fragmentado` a un palmo de `Z4 · 3%` y se lee entero: cuánto
 * trabajo y de qué forma.
 *
 * ── LO QUE DIBUJA ───────────────────────────────────────────────────────────
 * La escala es ORDINAL (fragmentado → mixto → continuo), no cardinal: no hay
 * distancia entre los peldaños, así que no hay nada que medir con una barra.
 * Cada zona lleva su palabra y una pista de la MISMA anchura para todas —
 * cuatro trozos, dos, uno— que es un dibujo de la palabra, no una cantidad.
 * Igual de ancha siempre, precisamente para que no se lea como un reparto.
 */
const CONTINUIDAD_TROZOS: Record<string, { trozos: number; ayuda: string }> = {
  fragmentado: {
    trozos: 4,
    ayuda: "el trabajo va en series cortas y repetidas",
  },
  mixto: { trozos: 2, ayuda: "trozos largos, pero partidos" },
  continuo: { trozos: 1, ayuda: "un bloque seguido, sin cortar" },
};

function ContinuidadPorZona({
  entradas,
}: {
  /** `[zona, palabra]`, ya filtrado a las tres que el motor entiende. */
  entradas: [string, string][];
}) {
  if (entradas.length === 0) return null;

  // Orden por número de zona, no el del JSONB: la fila tiene que leerse en el
  // mismo sentido que la barra de intensidad que va justo encima.
  const filas = [...entradas].sort((a, b) =>
    normalizeZoneCode(a[0]).localeCompare(normalizeZoneCode(b[0]), "es", {
      numeric: true,
    }),
  );

  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2">
      {filas.map(([zona, palabra]) => {
        const forma = CONTINUIDAD_TROZOS[palabra];
        const codigo = normalizeZoneCode(zona);
        return (
          <li
            key={zona}
            className="inline-flex items-center gap-2 text-xs"
            title={forma ? `${codigo}: ${forma.ayuda}` : undefined}
          >
            {/* Pista visual de ANCHURA FIJA — dibuja la palabra, no una cantidad.
                Decorativa: el texto de al lado lleva el dato. */}
            <span
              className="inline-flex h-2 w-10 shrink-0 gap-px overflow-hidden rounded-full"
              aria-hidden="true"
            >
              {Array.from({ length: forma?.trozos ?? 1 }).map((_, i) => (
                <span
                  key={i}
                  className={`h-full flex-1 ${zoneColors(zona).fill}`}
                />
              ))}
            </span>
            <span className="font-mono font-medium text-foreground">
              {codigo}
            </span>
            <span className="text-muted-foreground">{palabra}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Distribución de intensidad como UNA barra apilada con color por zona,
 * más una leyenda compacta con porcentajes. Sustituye las 8 barras grises.
 */
function ZoneDistribution({ zones }: { zones: ZoneTemplate[] }) {
  const total = zones.reduce((s, z) => s + Math.max(z.target_pct, 0), 0);
  if (total <= 0) return null;

  // Texto alternativo para lectores de pantalla: la barra es decorativa,
  // este resumen lleva el dato real (zona + %), no solo color.
  const summary = zones
    .filter((z) => z.target_pct > 0)
    .map((z) => `${z.zone_code} ${formatNumber(z.target_pct, "auto")}%`)
    .join(", ");

  return (
    <div className="space-y-2">
      <div
        role="img"
        aria-label={`Distribución por zona: ${summary}`}
        className="flex h-4 w-full overflow-hidden rounded-full border border-border/60 bg-muted/40"
      >
        {zones.map((z) => {
          const width = (Math.max(z.target_pct, 0) / total) * 100;
          if (width <= 0) return null;
          return (
            <div
              key={z.zone_code}
              className={`flex h-full items-center justify-center ${zoneColors(z.zone_code).fill}`}
              style={{ width: `${width}%` }}
            >
              {/* Código de zona dentro del segmento si hay sitio — no solo color */}
              {width >= 9 && (
                <span className="px-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums text-black/75">
                  {normalizeZoneCode(z.zone_code)}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {zones.map((z) => (
          <li key={z.zone_code} className="inline-flex items-center gap-1.5 text-xs">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${zoneColors(z.zone_code).dot}`}
              aria-hidden="true"
            />
            <span className="font-mono font-medium text-foreground">{z.zone_code}</span>
            <span className="tabular-nums text-muted-foreground">
              {formatNumber(z.target_pct, "auto")}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * De dónde salen estas zonas. `methodology_zone_templates` sigue en el
 * vocabulario de 4 fases del motor (base/build/peak/race) y varias fases reales
 * caen en la misma plantilla. Decirlo evita dos malentendidos: creer que
 * "Específico" tiene plantilla propia, y editar "Mantenimiento" sin saber que
 * también cambia "Base".
 */
function ZoneTemplateSource({ phase }: { phase: PhaseGuidance }) {
  const shared = phase.zone_shared_with
    .map((code) => PHASE_LABELS[code] ?? code)
    .join(", ");
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      Plantilla de{" "}
      <span className="font-medium text-foreground">
        {PHASE_LABELS[phase.zone_template_phase] ?? phase.zone_template_phase}
      </span>{" "}
      {/* `zone_distance_band` vale SIEMPRE "all" (methodology-rules-actions.ts):
          imprimirlo entre paréntesis era enseñar un identificador constante que
          además ya dice «genérica» la palabra de al lado. */}
      · banda genérica, para todas las distancias
      {shared && <> · compartida con {shared}</>}
    </p>
  );
}

/** Chips por día para el patrón semanal cuando encaja el formato Día:contenido. */
function WeeklyPatternChips({ chips }: { chips: DayChip[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <div
          key={chip.day}
          className={`flex min-w-[3.5rem] max-w-[14rem] flex-col gap-0.5 rounded-md border px-2.5 py-1.5 ${
            chip.rest
              ? "border-border/50 bg-muted/20"
              : "border-border/70 bg-card"
          }`}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {chip.label}
          </span>
          <span
            className={`text-xs font-medium break-words ${
              chip.rest ? "text-muted-foreground/70 italic" : "text-foreground"
            }`}
          >
            {chip.rest ? "Descanso" : chip.content}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Etiqueta de sección pequeña, gris, uppercase — solo scaffolding, nunca contenido. */
function SectionLabel({
  icon: Icon,
  children,
  className,
}: {
  icon?: React.ElementType;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${
        className ?? ""
      }`}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      {children}
    </p>
  );
}

/** Tile de estadística: número grande en foreground, label pequeño gris. */
function StatTile({
  label,
  value,
  suffix,
}: {
  label: string;
  value: React.ReactNode;
  suffix?: string;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-mono text-xl font-semibold tabular-nums leading-none text-foreground">
        {value}
        {suffix && <span className="ml-0.5 text-sm font-normal text-muted-foreground">{suffix}</span>}
      </p>
    </div>
  );
}

function StringList({
  items,
  icon: Icon,
  iconClassName,
  className,
}: {
  items: string[];
  icon: React.ElementType;
  iconClassName?: string;
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <ul className={`space-y-1.5 ${className ?? ""}`}>
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-sm leading-relaxed text-foreground">
          <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${iconClassName ?? "text-muted-foreground/70"}`} />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

// ─── Editable string list ───────────────────────────────────────────────────────

function EditableStringList({
  label,
  value,
  onChange,
  disabled,
  placeholder,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  disabled: boolean;
  placeholder?: string;
}) {
  const update = (idx: number, val: string) => {
    const next = [...value];
    next[idx] = val;
    onChange(next);
  };
  const remove = (idx: number) => onChange(value.filter((_, i) => i !== idx));
  const add = () => onChange([...value, ""]);

  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-foreground">{label}</Label>
      <div className="space-y-1.5">
        {value.map((item, idx) => (
          <div key={idx} className="flex gap-1.5">
            <Input
              className="h-8 text-sm flex-1 pointer-coarse:h-11"
              value={item}
              onChange={(e) => update(idx, e.target.value)}
              disabled={disabled}
              placeholder={placeholder}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 pointer-coarse:size-11 text-muted-foreground hover:text-destructive"
              onClick={() => remove(idx)}
              disabled={disabled}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 text-xs gap-1 text-muted-foreground"
          onClick={add}
          disabled={disabled}
        >
          <Plus className="h-3 w-3" />
          Agregar
        </Button>
      </div>
    </div>
  );
}

// ─── Zones editor ──────────────────────────────────────────────────────────────

function ZonesEditor({
  zones,
  onChange,
  disabled,
}: {
  zones: ZoneTemplate[];
  onChange: (v: ZoneTemplate[]) => void;
  disabled: boolean;
}) {
  const total = zones.reduce((s, z) => s + (z.target_pct || 0), 0);
  const sumOk = Math.abs(total - 100) <= 1;

  const update = (idx: number, val: number) => {
    const next = [...zones];
    next[idx] = { ...next[idx], target_pct: val };
    onChange(next);
  };

  if (zones.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold text-foreground">Distribución de zonas (TID) %</Label>
        <span
          className={`text-xs tabular-nums font-mono px-1.5 py-0.5 rounded ${
            sumOk
              ? "text-emerald-600 bg-emerald-500/10"
              : "text-amber-600 bg-amber-500/10"
          }`}
        >
          Suma: {formatNumber(total, "auto")}%{!sumOk && " — debería ser ~100%"}
        </span>
      </div>
      <div className="space-y-2">
        {zones.map((z, idx) => (
          <div key={z.zone_code} className="flex items-center gap-2">
            <span className="w-8 shrink-0 font-mono text-xs text-muted-foreground">{z.zone_code}</span>
            <Input
              type="number"
              min={0}
              max={100}
              step={1}
              className="h-8 text-sm w-24 font-mono pointer-coarse:h-11"
              value={z.target_pct}
              onChange={(e) => update(idx, Number(e.target.value))}
              disabled={disabled}
            />
            <div className="flex-1 h-2 rounded-full bg-border/60 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${zoneColors(z.zone_code).fill}`}
                style={{ width: `${Math.min(z.target_pct, 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Phase card (read mode) ────────────────────────────────────────────────────

function PhaseCard({ phase }: { phase: PhaseGuidance }) {
  const colorClass =
    PHASE_COLORS[phase.phase_code] ?? "bg-slate-500/10 text-slate-600 border-slate-500/20";
  const label = PHASE_LABELS[phase.phase_code] ?? phase.phase_code;

  const dayChips = phase.weekly_pattern ? parseWeeklyPattern(phase.weekly_pattern) : null;
  const hasStats =
    phase.tss_weekly_min !== null ||
    phase.tss_weekly_max !== null ||
    phase.quality_sessions_per_week !== null ||
    phase.deload_volume_reduction_pct !== null;
  const continuityEntries = phase.continuity_target_by_zone
    ? Object.entries(phase.continuity_target_by_zone)
    : [];

  return (
    <Card className="border border-border/80 bg-card/30">
      {/* Encabezado de fase: badge + foco legible (titular de la fase) */}
      <CardHeader className="pb-3 border-b border-border/50">
        <div className="flex items-baseline gap-2.5">
          <Badge variant="outline" className={`${colorClass} shrink-0`}>
            {label}
          </Badge>
          {phase.phase_focus && (
            <h4 className="text-base font-semibold leading-tight text-foreground">
              {phase.phase_focus}
            </h4>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-5">
        {phase.weekly_pattern && (
          <div className="space-y-2">
            <SectionLabel>Patrón semanal</SectionLabel>
            {dayChips ? (
              <WeeklyPatternChips chips={dayChips} />
            ) : (
              <p className="text-sm leading-relaxed text-foreground">{phase.weekly_pattern}</p>
            )}
          </div>
        )}

        {hasStats && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {(phase.tss_weekly_min !== null || phase.tss_weekly_max !== null) && (
              <StatTile
                label="TSS semanal"
                value={`${phase.tss_weekly_min ?? "?"}–${phase.tss_weekly_max ?? "?"}`}
              />
            )}
            {phase.quality_sessions_per_week !== null && (
              <StatTile label="Sesiones calidad / sem" value={phase.quality_sessions_per_week} />
            )}
            {phase.deload_volume_reduction_pct !== null && (
              <StatTile
                label="Reducción en descarga"
                value={phase.deload_volume_reduction_pct}
                suffix="%"
              />
            )}
          </div>
        )}

        {phase.taper_strategy && (
          <div className="space-y-1.5">
            <SectionLabel>Estrategia de descarga</SectionLabel>
            <p className="text-sm leading-relaxed text-foreground">
              {TAPER_STRATEGY_LABELS[phase.taper_strategy] ?? phase.taper_strategy}
            </p>
          </div>
        )}

        {phase.zones.length > 0 && (
          <div className="space-y-2">
            <SectionLabel>Distribución de intensidad (TID)</SectionLabel>
            <ZoneTemplateSource phase={phase} />
            <ZoneDistribution zones={phase.zones} />
          </div>
        )}

        {continuityEntries.length > 0 && (
          <div className="space-y-2">
            <SectionLabel>Continuidad objetivo por zona</SectionLabel>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Cómo se parte el trabajo de cada zona en esta fase — no cuánto
              hay de ella, que es la distribución de arriba.
            </p>
            <ContinuidadPorZona entradas={continuityEntries} />
          </div>
        )}

        {phase.warnings.length > 0 && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-3 space-y-1.5">
            <SectionLabel icon={AlertTriangle} className="text-amber-600">
              Advertencias
            </SectionLabel>
            <ul className="space-y-1">
              {phase.warnings.map((w, i) => (
                <li key={i} className="text-sm leading-relaxed text-amber-800 dark:text-amber-200">
                  {w}
                </li>
              ))}
            </ul>
          </div>
        )}

        {phase.ai_guidance && (
          <details className="group rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5">
            <summary className="flex cursor-pointer select-none list-none items-center gap-1.5 rounded pointer-coarse:min-h-11 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Guidance para la IA
              <ChevronRight
                className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
                aria-hidden="true"
              />
            </summary>
            <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {phase.ai_guidance}
            </p>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Phase edit card ───────────────────────────────────────────────────────────

interface PhaseEditState {
  phase_focus: string;
  ai_guidance: string;
  weekly_pattern: string;
  warnings: string[];
  tss_weekly_min: string;
  tss_weekly_max: string;
  quality_sessions_per_week: string;
  deload_volume_reduction_pct: string;
  taper_strategy: string;
  zones: ZoneTemplate[];
}

function phaseToEditState(phase: PhaseGuidance): PhaseEditState {
  return {
    phase_focus: phase.phase_focus,
    ai_guidance: phase.ai_guidance,
    weekly_pattern: phase.weekly_pattern,
    warnings: phase.warnings.length > 0 ? phase.warnings : [""],
    tss_weekly_min: phase.tss_weekly_min !== null ? String(phase.tss_weekly_min) : "",
    tss_weekly_max: phase.tss_weekly_max !== null ? String(phase.tss_weekly_max) : "",
    quality_sessions_per_week:
      phase.quality_sessions_per_week !== null ? String(phase.quality_sessions_per_week) : "",
    deload_volume_reduction_pct:
      phase.deload_volume_reduction_pct !== null
        ? String(phase.deload_volume_reduction_pct)
        : "",
    taper_strategy: phase.taper_strategy,
    zones: phase.zones.map((z) => ({ ...z })),
  };
}

function PhaseEditCard({
  methodologyId,
  phase,
  onSaved,
  onCancel,
}: {
  methodologyId: string;
  phase: PhaseGuidance;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const colorClass =
    PHASE_COLORS[phase.phase_code] ?? "bg-slate-500/10 text-slate-600 border-slate-500/20";
  const label = PHASE_LABELS[phase.phase_code] ?? phase.phase_code;

  const [form, setForm] = useState<PhaseEditState>(() => phaseToEditState(phase));
  const [isPending, startTransition] = useTransition();

  const set = <K extends keyof PhaseEditState>(k: K, v: PhaseEditState[K]) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  const handleSave = () => {
    startTransition(async () => {
      const tssMin = form.tss_weekly_min === "" ? null : Number(form.tss_weekly_min);
      const tssMax = form.tss_weekly_max === "" ? null : Number(form.tss_weekly_max);
      const qualSess =
        form.quality_sessions_per_week === "" ? null : Number(form.quality_sessions_per_week);
      const deload =
        form.deload_volume_reduction_pct === ""
          ? null
          : Number(form.deload_volume_reduction_pct);

      // Guidance
      const guidanceRes = await updatePhaseGuidanceAction({
        methodology_id: methodologyId,
        phase_code: phase.phase_code,
        phase_focus: form.phase_focus,
        ai_guidance: form.ai_guidance,
        weekly_pattern: form.weekly_pattern,
        warnings: form.warnings,
        tss_weekly_min: tssMin,
        tss_weekly_max: tssMax,
        quality_sessions_per_week: qualSess,
        deload_volume_reduction_pct: deload,
        taper_strategy: form.taper_strategy,
      });

      if (!guidanceRes.ok) {
        toast.error(guidanceRes.error);
        return;
      }

      // Zones (solo si hay zonas). OJO: la plantilla de zona va con
      // `zone_template_phase` (base/build/peak/race), no con `phase_code`
      // (base/especifico/pico/…): son dos vocabularios y la tabla solo acepta
      // el primero.
      if (form.zones.length > 0) {
        const zonesRes = await updateZoneTemplatesAction({
          methodology_id: methodologyId,
          phase_code: phase.zone_template_phase,
          zones: form.zones,
        });
        if (!zonesRes.ok) {
          toast.error(zonesRes.error);
          return;
        }
      }

      toast.success(`Fase ${label} guardada.`);
      onSaved();
    });
  };

  return (
    <Card className="border border-border/80 bg-card/30">
      <CardHeader className="pb-3 border-b border-border/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className={colorClass}>
              {label}
            </Badge>
            <span className="text-xs text-muted-foreground italic">modo edición</span>
          </div>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                setForm(phaseToEditState(phase));
                onCancel();
              }}
              disabled={isPending}
            >
              <X className="h-3 w-3" />
              Cancelar
            </Button>
            <Button
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={handleSave}
              disabled={isPending}
            >
              {isPending ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Save className="h-3 w-3" />
              )}
              Guardar fase
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4 text-sm">
        {/* Foco de la fase */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">Foco de la fase</Label>
          <Input
            className="h-8 text-sm pointer-coarse:h-11"
            value={form.phase_focus}
            onChange={(e) => set("phase_focus", e.target.value)}
            disabled={isPending}
            placeholder="Ej. Aerobic base development"
          />
        </div>

        {/* Patrón semanal */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">Patrón semanal</Label>
          <Textarea
            className="text-sm min-h-[60px] resize-none"
            value={form.weekly_pattern}
            onChange={(e) => set("weekly_pattern", e.target.value)}
            disabled={isPending}
            placeholder="Ej. 1 sesión larga Z2, 1 fuerza, resto Z1"
          />
        </div>

        {/* Métricas numéricas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">TSS mín/sem</Label>
            <Input
              type="number"
              className="h-8 text-sm font-mono pointer-coarse:h-11"
              value={form.tss_weekly_min}
              onChange={(e) => set("tss_weekly_min", e.target.value)}
              disabled={isPending}
              placeholder="—"
              min={0}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">TSS máx/sem</Label>
            <Input
              type="number"
              className="h-8 text-sm font-mono pointer-coarse:h-11"
              value={form.tss_weekly_max}
              onChange={(e) => set("tss_weekly_max", e.target.value)}
              disabled={isPending}
              placeholder="—"
              min={0}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Ses. calidad/sem</Label>
            <Input
              type="number"
              className="h-8 text-sm font-mono pointer-coarse:h-11"
              value={form.quality_sessions_per_week}
              onChange={(e) => set("quality_sessions_per_week", e.target.value)}
              disabled={isPending}
              placeholder="—"
              min={0}
              max={14}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Descarga %vol</Label>
            <Input
              type="number"
              className="h-8 text-sm font-mono pointer-coarse:h-11"
              value={form.deload_volume_reduction_pct}
              onChange={(e) => set("deload_volume_reduction_pct", e.target.value)}
              disabled={isPending}
              placeholder="—"
              min={0}
              max={100}
            />
          </div>
        </div>

        {/* Taper strategy */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">Estrategia de taper</Label>
          <Textarea
            className="text-sm min-h-[60px] resize-none"
            value={form.taper_strategy}
            onChange={(e) => set("taper_strategy", e.target.value)}
            disabled={isPending}
            placeholder="Ej. Mini-taper 2d antes, reducir Z4+"
          />
        </div>

        {/* TID zones */}
        {form.zones.length > 0 && (
          <div className="space-y-1.5">
            <ZonesEditor
              zones={form.zones}
              onChange={(v) => set("zones", v)}
              disabled={isPending}
            />
            <ZoneTemplateSource phase={phase} />
            {phase.zone_shared_with.length > 0 && (
              <p className="flex items-start gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/5 px-2.5 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Estas zonas son la plantilla de{" "}
                  <span className="font-medium">
                    {PHASE_LABELS[phase.zone_template_phase] ??
                      phase.zone_template_phase}
                  </span>
                  : al
                  guardarlas cambian también en{" "}
                  {phase.zone_shared_with
                    .map((code) => PHASE_LABELS[code] ?? code)
                    .join(", ")}
                  .
                </span>
              </p>
            )}
          </div>
        )}

        {/* Warnings */}
        <EditableStringList
          label="Advertencias"
          value={form.warnings}
          onChange={(v) => set("warnings", v)}
          disabled={isPending}
          placeholder="Ej. No aplicar en semana de competición"
        />

        {/* Guidance IA */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">Guidance IA</Label>
          <Textarea
            className="text-sm min-h-[100px] font-mono resize-y"
            value={form.ai_guidance}
            onChange={(e) => set("ai_guidance", e.target.value)}
            disabled={isPending}
            placeholder="Instrucciones internas que el motor usa al generar planes en esta fase"
          />
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Knowledge RAG refs (read) ────────────────────────────────────────────────

const KNOWLEDGE_CATEGORY: Record<string, { label: string; className: string }> = {
  material_tecnico: {
    label: "Material técnico",
    className: "bg-blue-500/10 text-blue-600 border-blue-500/20 dark:text-blue-400",
  },
  zonas: {
    label: "Zonas",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400",
  },
  periodizacion: {
    label: "Periodización",
    className: "bg-purple-500/10 text-purple-600 border-purple-500/20 dark:text-purple-400",
  },
  general: {
    label: "General",
    className: "bg-slate-500/10 text-slate-600 border-slate-500/20 dark:text-slate-300",
  },
};

const SPORT_LABELS: Record<string, string> = {
  triathlon: "Triatlón",
  running: "Carrera",
  cycling: "Ciclismo",
  swimming: "Natación",
  duathlon: "Duatlón",
};

/**
 * Lista los documentos del RAG vinculados a esta metodología — SOLO metadatos.
 * Cada item enlaza al editor del documento; nunca se duplica el contenido.
 */
function KnowledgeRefs({ refs }: { refs: KnowledgeRef[] }) {
  return (
    <Card className="border border-border/80 bg-card/30">
      <CardHeader className="pb-3 border-b border-border/50">
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-heading text-base font-semibold leading-snug text-foreground">
            <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            Conocimiento RAG vinculado
            {refs.length > 0 && (
              <span className="font-mono text-sm font-normal text-muted-foreground">
                ({refs.length})
              </span>
            )}
          </h3>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 text-xs text-muted-foreground"
            render={<Link href="/knowledge" />}
          >
            Ver en Base de Conocimiento
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {refs.length === 0 ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Sin documentos RAG específicos de esta metodología — el agente usa el conocimiento
            transversal.
          </p>
        ) : (
          <ul className="divide-y divide-border/50">
            {refs.map((ref) => {
              const cat = KNOWLEDGE_CATEGORY[ref.category] ?? KNOWLEDGE_CATEGORY.general;
              const sport = ref.sport_code ? SPORT_LABELS[ref.sport_code] ?? ref.sport_code : null;
              return (
                <li key={ref.id}>
                  <Link
                    href={`/knowledge/${ref.id}/edit`}
                    className="group -mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <FileText
                      className="h-4 w-4 shrink-0 text-muted-foreground/70"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground group-hover:underline">
                        {ref.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={cat.className}>
                          {cat.label}
                        </Badge>
                        {sport && (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/10 text-amber-600 border-amber-500/20"
                          >
                            {sport}
                          </Badge>
                        )}
                        <span className="font-mono text-xs text-muted-foreground">
                          {ref.chunkCount} {ref.chunkCount === 1 ? "fragmento" : "fragmentos"}
                        </span>
                      </div>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ─── MethodologyDetail (read) ─────────────────────────────────────────────────

function MethodologyDetail({ methodology }: { methodology: MethodologyWithRules }) {
  return (
    <div className="space-y-8">
      {/* ── Identidad de la metodología ── */}
      <section className="space-y-5">
        <div className="flex items-baseline gap-3">
          {/* Aquí iba un badge con `methodology.code` (`polarized_80_20`): el
              identificador de BD, junto al nombre que ya lo dice en castellano.
              El propio prompt del copiloto lo tiene PROHIBIDO en pantalla
              (app/(app)/periodization/conversational-actions.ts). Fuera. */}
          <h2 className="text-2xl font-bold tracking-tight text-foreground">{methodology.name}</h2>
        </div>

        <Card className="border border-border/80 bg-card/30">
          <CardContent className="pt-5 space-y-5">
            <p className="text-base leading-relaxed text-foreground">
              {methodology.description_short}
            </p>

            {methodology.description_long &&
              methodology.description_long !== methodology.description_short && (
                <p className="text-sm leading-relaxed text-foreground/80">
                  {methodology.description_long}
                </p>
              )}

            {(methodology.when_to_use.length > 0 || methodology.when_not_to_use.length > 0) && (
              <div className="grid grid-cols-1 gap-5 pt-1 md:grid-cols-2">
                {methodology.when_to_use.length > 0 && (
                  <div className="space-y-2">
                    <SectionLabel icon={CheckCircle2} className="text-emerald-600">
                      Cuándo aplicar
                    </SectionLabel>
                    <StringList
                      items={methodology.when_to_use}
                      icon={CheckCircle2}
                      iconClassName="text-emerald-500"
                    />
                  </div>
                )}
                {methodology.when_not_to_use.length > 0 && (
                  <div className="space-y-2">
                    <SectionLabel icon={XCircle} className="text-red-600">
                      Cuándo NO aplicar
                    </SectionLabel>
                    <StringList
                      items={methodology.when_not_to_use}
                      icon={XCircle}
                      iconClassName="text-red-500"
                    />
                  </div>
                )}
              </div>
            )}

            {methodology.coach_tips.length > 0 && (
              <div className="space-y-2">
                <SectionLabel icon={Lightbulb} className="text-amber-600">
                  Consejos para el entrenador
                </SectionLabel>
                <StringList
                  items={methodology.coach_tips}
                  icon={Lightbulb}
                  iconClassName="text-amber-500"
                />
              </div>
            )}

            {methodology.evidence_summary && (
              <details className="group rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5">
                <summary className="flex cursor-pointer select-none list-none items-center gap-1.5 rounded pointer-coarse:min-h-11 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                  <BarChart2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Resumen de evidencia
                  <ChevronRight
                    className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2.5 text-sm leading-relaxed text-foreground">
                  {methodology.evidence_summary}
                </p>
              </details>
            )}
          </CardContent>
        </Card>
      </section>

      {/* ── Ejecución por fase ── */}
      {methodology.phases.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 border-b border-border/50 pb-2">
            <Activity className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <h3 className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Ejecución por fase
            </h3>
            <span className="font-mono text-xs text-muted-foreground">
              {methodology.phases.length} fases
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {methodology.phases.map((phase) => (
              <PhaseCard key={phase.phase_code} phase={phase} />
            ))}
          </div>
        </section>
      )}

      {/* ── Conocimiento RAG vinculado ── */}
      <section>
        <KnowledgeRefs refs={methodology.knowledgeRefs} />
      </section>
    </div>
  );
}

// ─── MethodologyEditDetail ────────────────────────────────────────────────────

interface MethodologyEditFormState {
  name: string;
  description_short: string;
  description_long: string;
  when_to_use: string[];
  when_not_to_use: string[];
  coach_tips: string[];
  athlete_explanation: string;
  evidence_summary: string;
  ai_system_instructions: string;
}

function methodologyToEditState(m: MethodologyWithRules): MethodologyEditFormState {
  return {
    name: m.name,
    description_short: m.description_short,
    description_long: m.description_long,
    when_to_use: m.when_to_use.length > 0 ? m.when_to_use : [""],
    when_not_to_use: m.when_not_to_use.length > 0 ? m.when_not_to_use : [""],
    coach_tips: m.coach_tips.length > 0 ? m.coach_tips : [""],
    athlete_explanation: m.athlete_explanation,
    evidence_summary: m.evidence_summary,
    ai_system_instructions: m.ai_system_instructions,
  };
}

function MethodologyEditDetail({
  methodology,
  onSaved,
  onCancel,
}: {
  methodology: MethodologyWithRules;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<MethodologyEditFormState>(() =>
    methodologyToEditState(methodology),
  );
  const [editingPhase, setEditingPhase] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const set = <K extends keyof MethodologyEditFormState>(
    k: K,
    v: MethodologyEditFormState[K],
  ) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleSaveIdentity = () => {
    startTransition(async () => {
      const res = await updateMethodologyAction({
        id: methodology.id,
        name: form.name,
        description_short: form.description_short,
        description_long: form.description_long,
        when_to_use: form.when_to_use,
        when_not_to_use: form.when_not_to_use,
        coach_tips: form.coach_tips,
        athlete_explanation: form.athlete_explanation,
        evidence_summary: form.evidence_summary,
        ai_system_instructions: form.ai_system_instructions,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Metodología guardada.");
      onSaved();
    });
  };

  return (
    <div className="space-y-6">
      {/* Identity card */}
      <Card className="border border-border/80 bg-card/30">
        <CardHeader className="pb-3 border-b border-border/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CardTitle className="text-lg font-semibold text-foreground">
                Identidad de la metodología
              </CardTitle>
              <Badge variant="outline" className="text-xs bg-muted/30">
                {methodology.name}
              </Badge>
            </div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs"
                onClick={onCancel}
                disabled={isPending}
              >
                <X className="h-3 w-3" />
                Cancelar
              </Button>
              <Button
                size="sm"
                className="h-7 gap-1 text-xs"
                onClick={handleSaveIdentity}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Save className="h-3 w-3" />
                )}
                Guardar
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Nombre</Label>
            <Input
              className="h-9 text-sm pointer-coarse:h-11"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              disabled={isPending}
            />
          </div>

          {/* Descriptions */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Descripción corta</Label>
            <Textarea
              className="text-sm min-h-[60px] resize-none"
              value={form.description_short}
              onChange={(e) => set("description_short", e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Descripción larga</Label>
            <Textarea
              className="text-sm min-h-[80px] resize-y"
              value={form.description_long}
              onChange={(e) => set("description_long", e.target.value)}
              disabled={isPending}
            />
          </div>

          {/* Arrays */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <EditableStringList
              label="Cuándo aplicar"
              value={form.when_to_use}
              onChange={(v) => set("when_to_use", v)}
              disabled={isPending}
              placeholder="Ej. Atleta con base sólida"
            />
            <EditableStringList
              label="Cuándo NO aplicar"
              value={form.when_not_to_use}
              onChange={(v) => set("when_not_to_use", v)}
              disabled={isPending}
              placeholder="Ej. Principiante sin base"
            />
          </div>

          <EditableStringList
            label="Consejos para el entrenador"
            value={form.coach_tips}
            onChange={(v) => set("coach_tips", v)}
            disabled={isPending}
            placeholder="Ej. Monitorizar HRV semanal"
          />

          {/* Athlete explanation */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Explicación para el atleta
            </Label>
            <Textarea
              className="text-sm min-h-[60px] resize-y"
              value={form.athlete_explanation}
              onChange={(e) => set("athlete_explanation", e.target.value)}
              disabled={isPending}
            />
          </div>

          {/* Evidence summary */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">Resumen de evidencia</Label>
            <Textarea
              className="text-sm min-h-[80px] resize-y"
              value={form.evidence_summary}
              onChange={(e) => set("evidence_summary", e.target.value)}
              disabled={isPending}
            />
          </div>

          {/* AI system instructions */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">
              Instrucciones de sistema IA
            </Label>
            <p className="text-[10px] text-muted-foreground leading-normal">
              Texto que el motor inyecta en el contexto de la IA al planificar con esta metodología.
            </p>
            <Textarea
              className="text-sm min-h-[120px] font-mono resize-y"
              value={form.ai_system_instructions}
              onChange={(e) => set("ai_system_instructions", e.target.value)}
              disabled={isPending}
            />
          </div>
        </CardContent>
      </Card>

      {/* Phase cards: each has its own edit toggle */}
      {methodology.phases.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1">
            <Activity className="h-3.5 w-3.5" />
            Guidance por fase ({methodology.phases.length} fases) — haz clic en Editar fase para
            modificar
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {methodology.phases.map((phase) =>
              editingPhase === phase.phase_code ? (
                <PhaseEditCard
                  key={phase.phase_code}
                  methodologyId={methodology.id}
                  phase={phase}
                  onSaved={() => {
                    setEditingPhase(null);
                    onSaved();
                  }}
                  onCancel={() => setEditingPhase(null)}
                />
              ) : (
                <div key={phase.phase_code} className="relative group">
                  <PhaseCard phase={phase} />
                  <div className="absolute top-3 right-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs opacity-0 transition-opacity pointer-coarse:h-11 pointer-coarse:opacity-100 group-hover:opacity-100 focus-visible:opacity-100"
                      onClick={() => setEditingPhase(phase.phase_code)}
                      aria-label={`Editar fase ${PHASE_LABELS[phase.phase_code] ?? phase.phase_code}`}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      Editar fase
                    </Button>
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main client component ─────────────────────────────────────────────────────

interface MethodologyRulesClientProps {
  methodologies: MethodologyWithRules[];
}

export function MethodologyRulesClient({ methodologies }: MethodologyRulesClientProps) {
  const router = useRouter();
  const [selectedCode, setSelectedCode] = useState<string>(methodologies[0]?.code ?? "");
  const [editingCode, setEditingCode] = useState<string | null>(null);

  const selected = methodologies.find((m) => m.code === selectedCode) ?? methodologies[0];
  const isEditing = editingCode === selectedCode;

  if (methodologies.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed rounded-xl bg-card/20 px-4">
        <BookOpen className="h-10 w-10 text-muted-foreground/60 mb-3" aria-hidden="true" />
        <h3 className="text-base font-semibold text-foreground">No hay metodologías activas</h3>
        <p className="text-sm text-muted-foreground mt-1 max-w-xs">
          No se encontraron metodologías activas en la base de datos.
        </p>
      </div>
    );
  }

  const handleSelectMethodology = (code: string) => {
    setSelectedCode(code);
    setEditingCode(null);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-5">
      {/* Selector + botón editar */}
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <div
          className="flex flex-wrap gap-1.5 flex-1"
          role="tablist"
          aria-label="Metodologías disponibles"
        >
          {methodologies.map((m) => {
            const active = selectedCode === m.code;
            return (
              <Button
                key={m.code}
                role="tab"
                aria-selected={active}
                variant={active ? "secondary" : "ghost"}
                size="sm"
                onClick={() => handleSelectMethodology(m.code)}
                className="text-sm pointer-coarse:h-11"
              >
                {m.name}
              </Button>
            );
          })}
        </div>

        {selected && !isEditing && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs shrink-0"
            onClick={() => setEditingCode(selectedCode)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Editar metodología
          </Button>
        )}
        {selected && isEditing && (
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5 text-xs shrink-0 text-muted-foreground"
            onClick={() => setEditingCode(null)}
          >
            <X className="h-3.5 w-3.5" />
            Cancelar edición
          </Button>
        )}
      </div>

      {/* Detalle */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-6">
        {selected && !isEditing && <MethodologyDetail methodology={selected} />}
        {selected && isEditing && (
          <MethodologyEditDetail
            methodology={selected}
            onSaved={() => {
              setEditingCode(null);
              router.refresh(); // P0-4: refrescar server data tras guardar (antes mostraba valores viejos)
            }}
            onCancel={() => setEditingCode(null)}
          />
        )}
      </div>
    </div>
  );
}
