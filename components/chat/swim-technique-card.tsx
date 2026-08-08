"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Ruler,
  Wrench,
  XCircle,
} from "lucide-react";

/* -------------------------------------------------------------------------- */
/* Types (shape devuelto por generate_swim_technique_block)                    */
/* -------------------------------------------------------------------------- */

/** Un ejercicio del repertorio, con su foco y sus cues — el valor del bloque. */
export interface SwimDrillData {
  id: string;
  name: string;
  focus: string;
  cues: string[];
  equipment: string[];
  why: string;
}

export interface SwimTechniqueCardData {
  status: "ok" | "faltan_metros";
  /** Solo si faltan metros: la pregunta que el agente le hace al coach. */
  question: string | null;
  carencia: string | null;
  carenciaLabel: string | null;
  /** Carencias que el sistema SÍ sabe atacar (para el caso "no reconocida"). */
  carenciasConocidas: string | null;
  metersM: number | null;
  poolLengthM: number | null;
  name: string | null;
  drills: SwimDrillData[];
  /** Notación legible del bloque resultante (lo que se ejecuta en el agua). */
  text: string | null;
  totalVolumeM: number | null;
  rationale: string | null;
  /** `false` si algún invariante quedó sin cumplir: se pinta HONESTO. */
  achieved: boolean;
  /** Invariantes NO conseguidos (lo que NO se cubrió). */
  unmet: string[];
  warnings: string[];
}

const EQUIP_LABEL: Record<string, string> = {
  palas: "palas",
  pull_buoy: "pull-buoy",
  aletas: "aletas",
  tabla: "tabla",
  banda: "banda",
  snorkel: "snorkel",
  paracaidas: "paracaídas",
};

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

export function SwimTechniqueCard({ data }: { data: SwimTechniqueCardData }) {
  // ── Faltan metros: no hay bloque, solo la pregunta (regla dura de metros) ──
  if (data.status === "faltan_metros") {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <Wrench aria-hidden className="size-3.5" />
          Bloque de técnica
        </span>
        {data.carenciaLabel ? (
          <p className="text-[11px] text-muted-foreground">
            Carencia: <span className="font-medium text-foreground">{data.carenciaLabel}</span>
          </p>
        ) : null}
        <p className="inline-flex items-start gap-2 rounded border border-border/60 bg-muted/40 px-2.5 py-2 text-sm text-foreground">
          <HelpCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            {data.question ?? "¿De cuántos metros quieres el bloque de técnica?"}
          </span>
        </p>
        <p className="text-[10px] text-muted-foreground">
          No propongo metros por mi cuenta: dime los que quieres (o los minutos) y
          los respeto.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <Wrench aria-hidden className="size-3.5" />
          Bloque de técnica
        </span>
        <div className="flex items-center gap-2">
          {data.poolLengthM ? (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {data.poolLengthM} m
            </span>
          ) : null}
          {data.totalVolumeM ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-foreground">
              <Ruler aria-hidden className="size-3 text-muted-foreground" />
              {data.totalVolumeM} m
            </span>
          ) : null}
        </div>
      </div>

      {/* Carencia atacada */}
      {data.carencia ? (
        <p className="rounded bg-accent/10 px-2 py-1 text-[11px] text-accent-foreground">
          Carencia:{" "}
          <span className="font-medium">{data.carenciaLabel ?? data.carencia}</span>
          {data.carenciaLabel && data.carencia !== data.carenciaLabel ? (
            <span className="text-muted-foreground"> — “{data.carencia}”</span>
          ) : null}
        </p>
      ) : null}

      {/* Estado del contrato: HONESTO. achieved:false = "no cubierto", no logro. */}
      {data.achieved ? (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 aria-hidden className="size-3.5 shrink-0" />
          Bloque conseguido: ejercicios del repertorio, en Z1-Z2 y con los metros
          pedidos.
        </p>
      ) : (
        <div className="flex flex-col gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
            <XCircle aria-hidden className="size-3.5 shrink-0" />
            No cubierto del todo — no lo vendas como conseguido:
          </p>
          {data.unmet.map((u, i) => (
            <p key={i} className="pl-5 text-[11px] text-amber-700 dark:text-amber-400">
              {u}
            </p>
          ))}
        </div>
      )}

      {/* Ejercicios NOMBRADOS: nombre + foco + cues + material. El valor. */}
      {data.drills.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2">
          {data.drills.map((d) => (
            <div
              key={d.id}
              className="flex flex-col gap-1 rounded border border-border/60 bg-muted/40 px-2 py-1.5"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-medium text-foreground">{d.name}</span>
                {d.equipment.map((e) => (
                  <Chip key={e}>{EQUIP_LABEL[e] ?? e}</Chip>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground">Foco:</span> {d.focus}
              </p>
              {d.cues.length > 0 ? (
                <ul className="flex flex-col gap-0.5">
                  {d.cues.map((c, i) => (
                    <li
                      key={i}
                      className="border-l-2 border-border pl-2 text-[11px] italic leading-snug text-muted-foreground"
                    >
                      {c}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {/* La notación/estructura resultante (lo que se nada). */}
      {data.text ? (
        <div className="flex flex-col gap-1 border-t border-border/60 pt-2">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            El bloque
          </span>
          <p className="whitespace-pre-wrap break-words font-mono text-[12px] leading-snug text-foreground">
            {data.text}
          </p>
        </div>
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
    </div>
  );
}
