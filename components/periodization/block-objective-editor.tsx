"use client";

/**
 * block-objective-editor.tsx — paso "Objetivos de los bloques" (G7 Fase 1,
 * docs/specs/intencion-mesociclo/plan.md). Renderiza UNA tarjeta por mesociclo
 * en orden cronológico y, en cada una, REUTILIZA <MesocycleModeEditor> (el
 * mismo editor de modo/limitador/preview de coach-dials-panel) con el flag
 * `withObjective` activado — así el coach fija, por bloque, el MODO
 * (base/calidad/descarga/afinamiento) + una FRASE de objetivo libre, y todo se
 * persiste en un único "Aplicar cambios" (saveMesocycleBlockMode con
 * objectiveText).
 *
 * No añade lógica de guardado propia: el guardado + el recompute + el re-render
 * de la foto viven en la server action extendida (misma que el editor de modo).
 * Tras guardar, `router.refresh()` re-lee el Server Component padre para que los
 * valores mostrados (modo actual, objetivo) reflejen lo persistido.
 *
 * Fase 2 (NO ahora): el copiloto conductor propondrá modo+objetivo por bloque;
 * este editor manual seguirá siendo el camino directo.
 */

import * as React from "react";
import { useRouter } from "next/navigation";

import { MesocycleModeEditor } from "@/components/periodization/mesocycle-mode-panel";
import type { MesocycleModeOption } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";

const MODE_LABELS: Record<string, string> = {
  base: "Base",
  calidad: "Calidad",
  descarga: "Descarga",
  afinamiento: "Afinamiento",
};

function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

interface BlockObjectiveEditorProps {
  periodizationId: string;
  /** Mesociclos del plan en orden cronológico (order_index), con modo/limitador/objetivo. */
  mesocycles: MesocycleModeOption[];
  /**
   * Periodización inversa activa (fetchPeriodizationInverse): igual que en el
   * panel de diales, con la inversa encendida NO se puede fijar el modo de un
   * bloque (saveMesocycleBlockMode lo bloquea). El editor hereda ese guard y lo
   * avisa arriba.
   */
  inverseActive: boolean;
}

export function BlockObjectiveEditor({
  periodizationId,
  mesocycles,
  inverseActive,
}: BlockObjectiveEditorProps) {
  const router = useRouter();

  if (mesocycles.length === 0) {
    return (
      <p className="rounded-md border border-border bg-card px-3 py-4 text-sm text-muted-foreground">
        Este plan aún no tiene mesociclos. Genera la estructura (macro/meso) desde
        el calendario antes de fijar objetivos por bloque.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {inverseActive ? (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
          Periodización inversa activa: desactívala (en la Foto) para poder fijar
          el modo de un bloque. Puedes escribir el objetivo, pero no se aplicará
          hasta desactivar la inversa.
        </p>
      ) : null}

      {mesocycles.map((m, idx) => (
        <section
          key={m.id}
          aria-label={`Bloque ${idx + 1}: ${m.phase_name}`}
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                Bloque {idx + 1}
              </span>
              <span
                className="inline-block size-2 shrink-0 rounded-full"
                style={{ backgroundColor: m.phase_color_hex }}
                aria-hidden="true"
              />
              <span className="truncate text-sm font-semibold text-foreground">
                {m.phase_name}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatShort(m.start_date)}–{formatShort(m.end_date)}
              </span>
            </div>
            {m.coach_block_mode ? (
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                {MODE_LABELS[m.coach_block_mode] ?? m.coach_block_mode}
              </span>
            ) : (
              <span className="text-[10px] text-muted-foreground">Sin modo</span>
            )}
          </header>

          <MesocycleModeEditor
            // Cada tarjeta es su propio mesociclo: el borrador arranca desde
            // `m` sin efecto de reset (mismo patrón key={id} que MesocycleModePanel).
            key={m.id}
            periodizationId={periodizationId}
            mesocycle={m}
            inverseActive={inverseActive}
            withObjective
            onSaved={() => router.refresh()}
          />
        </section>
      ))}
    </div>
  );
}
