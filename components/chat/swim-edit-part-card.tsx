"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  HelpCircle,
  Lock,
  Ruler,
  Scissors,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ZoneBadge, type ZoneCode } from "@/components/domain/zone-badge";

/* -------------------------------------------------------------------------- */
/* Types (shape devuelto por edit_swim_part)                                   */
/* -------------------------------------------------------------------------- */

/** Una parte, como la ve el coach en el diff (posiciones ya en 1-based). */
export interface EditPartView {
  position: number;
  role: string;
  text: string;
  note: string | null;
  volumeM: number;
  zone: string | null;
  equipment: string[];
}

/** Un invariante I1-I5 medido en código (no prometido por el prompt). */
export interface EditPartInvariant {
  id: string;
  ok: boolean;
  /** El coach pidió cambiar esto → invariante relajado a propósito. */
  relaxed: boolean;
  detail: string;
}

/** Una parte que el cambio ha dejado descolgada. Se avisa, NO se toca. */
export interface EditPartStale {
  position: number;
  role: string;
  reason: string;
  suggestion: string;
}

export interface SwimEditPartCardData {
  status: "ok" | "faltan_metros" | "parte_no_encontrada";
  action: "regenerate" | "transform" | "remove";
  /** Solo si faltan metros / parte no encontrada: qué preguntar. */
  question: string | null;
  /** Posiciones candidatas (1-based) cuando el rol es ambiguo. */
  candidates: number[] | null;
  totalVolumeM: number | null;
  /** La parte antes / después (el diff). `part_after` es null si se quitó. */
  partBefore: EditPartView | null;
  partAfter: EditPartView | null;
  /** Las partes que NO se han tocado, con su sello de intacto/verbatim. */
  untouched: EditPartView[];
  invariants: EditPartInvariant[];
  /** Partes descolgadas: se avisa "quizá regenerar esta también". */
  staleParts: EditPartStale[];
  achieved: boolean;
  unmet: string[];
  rationale: string | null;
  warnings: string[];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function asZoneCode(code: string | null | undefined): ZoneCode | null {
  if (!code) return null;
  return /^Z[1-8]$/.test(code) ? (code as ZoneCode) : null;
}

const ROLE_LABEL: Record<string, string> = {
  warmup: "Calentamiento",
  drill: "Técnica",
  preset: "Pre-serie",
  main: "Serie principal",
  pull: "Brazada",
  kick: "Patada",
  cooldown: "Vuelta a la calma",
};

const ACTION_LABEL: Record<SwimEditPartCardData["action"], string> = {
  regenerate: "Regenerar parte",
  transform: "Cambiar parte",
  remove: "Quitar parte",
};

/** Etiqueta legible de un invariante (I1-I5). */
const INVARIANT_LABEL: Record<string, string> = {
  I1_verbatim: "I1 · el resto, verbatim",
  I2_metros_parte: "I2 · metros de la parte",
  I3_volumen_sesion: "I3 · volumen de sesión",
  I4_coherencia_zonas: "I4 · coherencia entre partes",
  I5_guardas: "I5 · guardas heredadas",
};

function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? role;
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}

/** Una parte en formato compacto (rol + zona + metros + notación). */
function PartRow({
  part,
  tone = "default",
}: {
  part: EditPartView;
  tone?: "default" | "before" | "after";
}) {
  const zone = asZoneCode(part.zone);
  const border =
    tone === "after"
      ? "border-emerald-500/40 bg-emerald-500/5"
      : tone === "before"
        ? "border-border/60 bg-muted/40"
        : "border-border/60 bg-muted/40";
  return (
    <div className={`flex flex-col gap-1 rounded border px-2 py-1.5 ${border}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {roleLabel(part.role)}
        </span>
        {zone ? <ZoneBadge code={zone} size="sm" /> : null}
        <span className="ml-auto font-mono text-[10px] tabular-nums text-muted-foreground">
          {part.volumeM} m
        </span>
      </div>
      <p className="whitespace-pre-wrap break-words font-mono text-[12px] leading-snug text-foreground">
        {part.text}
      </p>
      {part.note ? (
        <span className="text-[10px] italic text-muted-foreground">{part.note}</span>
      ) : null}
      {part.equipment.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {part.equipment.map((e) => (
            <Chip key={e}>{e}</Chip>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function SwimEditPartCard({ data }: { data: SwimEditPartCardData }) {
  // ── No se pudo tocar nada: pregunta + sesión intacta (corte de seguridad) ──
  if (data.status === "faltan_metros" || data.status === "parte_no_encontrada") {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <Scissors aria-hidden className="size-3.5" />
          {ACTION_LABEL[data.action]}
        </span>
        <p className="inline-flex items-start gap-2 rounded border border-border/60 bg-muted/40 px-2.5 py-2 text-sm text-foreground">
          <HelpCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>{data.question ?? "No he podido tocar esa parte."}</span>
        </p>
        {data.candidates && data.candidates.length > 0 ? (
          <p className="text-[10px] text-muted-foreground">
            Posiciones posibles: {data.candidates.map((c) => `#${c}`).join(", ")}.
          </p>
        ) : null}
        <p className="text-[10px] text-muted-foreground">
          La sesión se queda como estaba: no he cambiado nada.
        </p>
      </div>
    );
  }

  const isRemove = data.action === "remove";

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <Scissors aria-hidden className="size-3.5" />
          {ACTION_LABEL[data.action]}
        </span>
        {data.totalVolumeM ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-foreground">
            <Ruler aria-hidden className="size-3 text-muted-foreground" />
            {data.totalVolumeM} m
          </span>
        ) : null}
      </div>

      {/* Diff: antes → después (o solo el "antes" si se quitó) */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {isRemove ? "Parte quitada" : "El cambio"}
        </span>
        {data.partBefore ? <PartRow part={data.partBefore} tone="before" /> : null}
        {!isRemove && data.partAfter ? (
          <>
            <div className="flex items-center justify-center text-muted-foreground">
              <ArrowRight aria-hidden className="size-4 rotate-90" />
            </div>
            <PartRow part={data.partAfter} tone="after" />
          </>
        ) : null}
      </div>

      {/* Estado del contrato: HONESTO (achieved:false = no cubierto del todo) */}
      {data.achieved ? (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 aria-hidden className="size-3.5 shrink-0" />
          Cambio conseguido — el resto sale intacto.
        </p>
      ) : (
        <div className="flex flex-col gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
            <XCircle aria-hidden className="size-3.5 shrink-0" />
            No conseguido del todo:
          </p>
          {data.unmet.map((u, i) => (
            <p key={i} className="pl-5 text-[11px] text-amber-700 dark:text-amber-400">
              {u}
            </p>
          ))}
        </div>
      )}

      {/* Partes INTACTAS: el sello de "deja lo demás" verificado (I1). */}
      {data.untouched.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            <Lock aria-hidden className="size-3" />
            Intacto · verbatim ({data.untouched.length})
          </span>
          {data.untouched.map((p) => (
            <div
              key={p.position}
              className="flex items-center gap-2 rounded border border-border/60 bg-muted/20 px-2 py-1"
            >
              <Lock aria-hidden className="size-3 shrink-0 text-muted-foreground" />
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {roleLabel(p.role)}
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground">
                {p.text}
              </span>
              <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                {p.volumeM} m
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Partes DESCOLGADAS: se avisa, no se toca — "quizá regenerar esta". */}
      {data.staleParts.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <AlertTriangle aria-hidden className="size-3" />
            Quizá regenerar también ({data.staleParts.length}) — no las he tocado
          </span>
          {data.staleParts.map((s) => (
            <div key={s.position} className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {roleLabel(s.role)} (#{s.position})
              </span>
              <p className="text-[11px] text-amber-700/90 dark:text-amber-400/90">
                {s.reason}
              </p>
              <p className="text-[11px] italic text-muted-foreground">
                Propuesta: {s.suggestion}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {/* Invariantes I1-I5: el "deja lo demás" medido, no prometido. */}
      {data.invariants.length > 0 ? (
        <details className="group/inv rounded border border-border/60 bg-muted/40 text-xs">
          <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-muted-foreground hover:text-foreground">
            <ChevronDown
              aria-hidden
              className="size-3 transition-transform group-open/inv:rotate-180"
            />
            <ShieldCheck aria-hidden className="size-3.5" />
            Invariantes ({data.invariants.filter((i) => i.ok).length}/{data.invariants.length})
          </summary>
          <ul className="flex flex-col gap-1 px-2.5 pb-2 pt-0">
            {data.invariants.map((inv) => (
              <li key={inv.id} className="flex items-start gap-1.5">
                {inv.ok ? (
                  <CheckCircle2
                    aria-hidden
                    className="mt-0.5 size-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                  />
                ) : (
                  <XCircle
                    aria-hidden
                    className="mt-0.5 size-3 shrink-0 text-amber-600 dark:text-amber-400"
                  />
                )}
                <span className="text-[11px] text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {INVARIANT_LABEL[inv.id] ?? inv.id}
                  </span>
                  {inv.relaxed ? (
                    <span className="ml-1 rounded bg-muted px-1 text-[9px] uppercase tracking-wider">
                      relajado
                    </span>
                  ) : null}{" "}
                  — {inv.detail}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* Rationale */}
      {data.rationale ? (
        <details className="group/why rounded border border-border/60 bg-muted/40 text-xs">
          <summary className="flex cursor-pointer items-center gap-1 px-2.5 py-1.5 text-muted-foreground hover:text-foreground">
            <ChevronDown
              aria-hidden
              className="size-3 transition-transform group-open/why:rotate-180"
            />
            Por qué
          </summary>
          <p className="px-2.5 pb-2 pt-0 italic text-muted-foreground">{data.rationale}</p>
        </details>
      ) : null}

      {/* Warnings */}
      {data.warnings.length > 0 ? (
        <div className="flex flex-col gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5">
          {data.warnings.map((w, i) => (
            <p
              key={i}
              className="inline-flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400"
            >
              <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
              {w}
            </p>
          ))}
        </div>
      ) : null}

      {/* Acciones — Copiar la parte nueva al portapapeles.
          TODO: cuando exista una server action para aplicar el cambio sobre un
          entreno guardado (p.ej. `applySwimPartEdit(workoutId, partBefore, partAfter)`),
          añadir aquí un botón "Aplicar" que llame a esa action y actualice el
          entreno en la BD. La card necesitaría recibir `workoutId` del output de
          la tool (`vary_swim_session` → `target_workout_id`). */}
      {!isRemove && data.partAfter ? (
        <CopyPartButton text={data.partAfter.text} />
      ) : isRemove && data.partBefore ? (
        <div className="border-t border-border/60 pt-2">
          <p className="text-[10px] text-muted-foreground">
            La parte ha sido marcada para quitar. Confirma el cambio regenerando la sesión con{" "}
            <span className="font-mono">edit_swim_part</span>.
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Botón de copiar la notación de la parte nueva al portapapeles. */
function CopyPartButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Parte copiada al portapapeles.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar. Copia manualmente el texto de arriba.");
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
      <p className="text-[10px] text-muted-foreground">
        Propuesta — revísala y cópiala donde necesites.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
        {copied ? (
          <Check aria-hidden className="size-3.5" />
        ) : (
          <Clipboard aria-hidden className="size-3.5" />
        )}
        {copied ? "Copiado" : "Copiar parte"}
      </Button>
    </div>
  );
}
