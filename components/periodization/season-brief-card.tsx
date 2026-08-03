"use client";

/**
 * season-brief-card.tsx — la caja "Cuéntame la temporada", arriba del paso
 * /periodization/[id]/objetivos.
 *
 * FLUJO (propone-no-pisa estricto, misión autoría-directa-entrenador):
 *  1. El coach ESCRIBE o DICTA su temporada en lenguaje natural. El dictado
 *     reutiliza el idioma de voz existente (components/voice/voice-button.tsx
 *     en variante inline → useVoiceRecorder → /api/voice/transcribe), igual
 *     que el alta conversacional y el copiloto: aquí solo se añade el texto
 *     transcrito al relato, sin acoplarse a ninguna conversación.
 *  2. `interpretSeasonBrief` (season-brief-actions.ts) traduce el relato a un
 *     DIFF actual → propuesto sobre los bloques EXISTENTES (nunca crea/borra/
 *     reordena bloques; los avisos legibles vienen ya calculados del saneo).
 *  3. El coach revisa el diff por bloque y elige qué bloques se aplican
 *     (todos vienen seleccionados por defecto). Nada se escribe hasta aquí.
 *  4. Aplicar llama a `saveBlockIntents` — la MISMA action con la que guarda
 *     la pantalla de objetivos (un recompute + un re-render de la foto, con
 *     sus guards) — y refresca la ruta; la página remonta el editor de abajo
 *     con los valores recién guardados (ver el key en objetivos/page.tsx).
 *
 * El vocabulario visual (píldoras, tags "solo anotación", tamaños) copia el de
 * block-objective-editor.tsx para que la caja se lea como parte del paso, no
 * como un chat pegado encima.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { VoiceButton } from "@/components/voice/voice-button";
import {
  SEASON_BRIEF_MAX_LENGTH,
  acceptedBlocksToIntentInputs,
  describeDisciplineChanges,
  type SeasonBriefBlockDiff,
  type SeasonBriefLimiter,
  type SeasonBriefProposal,
} from "@/lib/ai/season-brief";
import { BLOCK_MODE_LABELS, type BlockMode } from "@/lib/periodization/block-modes";
import { LIMITER_LABELS } from "@/components/periodization/mesocycle-mode-panel";
import { interpretSeasonBrief } from "@/app/(app)/periodization/[id]/season-brief-actions";
import { saveBlockIntents } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";

/** Mismo tag gris "solo anotación" que usa la matriz del editor de bloques. */
const ANNOTATION_TAG_CLASS =
  "rounded-full bg-muted px-1.5 py-px text-[9px] font-medium normal-case tracking-normal text-muted-foreground/70";

function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function fmtMode(mode: BlockMode | null): string {
  return mode ? BLOCK_MODE_LABELS[mode] : "Sin modo";
}

function fmtLimiter(limiter: SeasonBriefLimiter | null): string {
  return limiter ? LIMITER_LABELS[limiter] : "Ninguno";
}

function fmtObjective(text: string | null): string {
  return text && text.trim().length > 0 ? `"${text.trim()}"` : "(sin frase)";
}

/** Una fila del diff: etiqueta + actual (tachado) → propuesto. */
function DiffRow({
  label,
  from,
  to,
  annotation = false,
}: {
  label: string;
  from: string;
  to: string;
  annotation?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
      <span className="flex w-28 shrink-0 items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
        {annotation ? <span className={ANNOTATION_TAG_CLASS}>solo anotación</span> : null}
      </span>
      <span className="text-muted-foreground line-through decoration-muted-foreground/40">
        {from}
      </span>
      <ArrowRight className="size-3 shrink-0 self-center text-muted-foreground/60" aria-hidden="true" />
      <span className="font-medium text-foreground">{to}</span>
    </div>
  );
}

/** Tarjeta-diff de UN bloque, con su toggle "se aplicará / omitido". */
function BlockDiffCard({
  block,
  included,
  disabled,
  onToggle,
}: {
  block: SeasonBriefBlockDiff;
  included: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const disciplineLines = block.disciplines.changed
    ? describeDisciplineChanges(block.disciplines.current, block.disciplines.proposed)
    : [];

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 rounded-md border px-3 py-2",
        block.hasChanges && included
          ? "border-primary/40 bg-primary/5"
          : "border-border/60 bg-muted/20",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
          Bloque {block.blockIndex}
        </span>
        <span className="text-xs font-semibold text-foreground">{block.phaseName}</span>
        <span className="text-[11px] text-muted-foreground">
          {formatShort(block.startDate)}–{formatShort(block.endDate)}
        </span>
        <div className="ml-auto">
          {block.hasChanges ? (
            <button
              type="button"
              disabled={disabled}
              onClick={onToggle}
              aria-pressed={included}
              className={cn(
                "cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                included
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border/60 text-muted-foreground hover:bg-muted",
              )}
            >
              {included ? "Se aplicará" : "Omitido"}
            </button>
          ) : (
            <span className="rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Sin cambios
            </span>
          )}
        </div>
      </div>

      {block.hasChanges ? (
        <div className="flex flex-col gap-1">
          {block.mode.changed ? (
            <DiffRow label="Modo" from={fmtMode(block.mode.current)} to={fmtMode(block.mode.proposed)} />
          ) : null}
          {block.limiterDiscipline.changed ? (
            <DiffRow
              label="Punto débil"
              from={fmtLimiter(block.limiterDiscipline.current)}
              to={fmtLimiter(block.limiterDiscipline.proposed)}
            />
          ) : null}
          {block.objectiveText.changed ? (
            <DiffRow
              label="Frase"
              annotation
              from={fmtObjective(block.objectiveText.current)}
              to={fmtObjective(block.objectiveText.proposed)}
            />
          ) : null}
          {disciplineLines.length > 0 ? (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
              <span className="w-28 shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Disciplinas
              </span>
              <ul className="flex min-w-0 flex-col gap-0.5">
                {disciplineLines.map((line) => (
                  <li key={line} className="text-foreground/90">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface SeasonBriefCardProps {
  periodizationId: string;
  /**
   * Con la periodización inversa activa, `saveBlockIntents` rechaza el guardado
   * (mismo guard que el editor de abajo): se avisa antes de gastar una llamada.
   */
  inverseActive: boolean;
}

export function SeasonBriefCard({ periodizationId, inverseActive }: SeasonBriefCardProps) {
  const router = useRouter();

  const [brief, setBrief] = React.useState("");
  const [interpreting, setInterpreting] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [proposal, setProposal] = React.useState<SeasonBriefProposal | null>(null);
  /** Bloques seleccionados para aplicar (por defecto, todos los que cambian). */
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());

  const busy = interpreting || applying;

  const onTranscript = React.useCallback((text: string) => {
    // El dictado AÑADE al relato (no lo sustituye): el coach puede dictar por
    // tandas o corregir a mano entre medias. Se respeta el tope del schema.
    setBrief((prev) =>
      `${prev.trimEnd()}${prev.trim().length > 0 ? " " : ""}${text}`.slice(0, SEASON_BRIEF_MAX_LENGTH),
    );
  }, []);

  const onInterpret = React.useCallback(async () => {
    setInterpreting(true);
    const result = await interpretSeasonBrief({ periodizationId, brief });
    setInterpreting(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setProposal(result.proposal);
    setSelectedIds(
      new Set(result.proposal.blocks.filter((b) => b.hasChanges).map((b) => b.mesocycleId)),
    );
  }, [brief, periodizationId]);

  const toggleBlock = React.useCallback((mesocycleId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(mesocycleId)) next.delete(mesocycleId);
      else next.add(mesocycleId);
      return next;
    });
  }, []);

  const onDiscard = React.useCallback(() => {
    setProposal(null);
    setSelectedIds(new Set());
  }, []);

  const onApply = React.useCallback(async () => {
    if (!proposal) return;
    // Solo viajan los bloques seleccionados Y con cambios reales — la MISMA
    // filosofía "solo lo que cambió" que persistDirty en el editor de abajo.
    const payload = acceptedBlocksToIntentInputs(proposal.blocks, selectedIds);
    if (payload.length === 0) return;

    setApplying(true);
    const result = await saveBlockIntents(periodizationId, payload);
    setApplying(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(
      payload.length === 1
        ? "1 bloque actualizado desde tu relato. La foto se ha recalculado."
        : `${payload.length} bloques actualizados desde tu relato. La foto se ha recalculado.`,
    );
    setProposal(null);
    setSelectedIds(new Set());
    setBrief("");
    // Trae los valores recién guardados: la página remonta el editor de abajo
    // (key por huella de datos en objetivos/page.tsx) para que se vean.
    router.refresh();
  }, [proposal, selectedIds, periodizationId, router]);

  const changedCount = proposal ? proposal.blocks.filter((b) => b.hasChanges).length : 0;
  const applyCount = proposal
    ? proposal.blocks.filter((b) => b.hasChanges && selectedIds.has(b.mesocycleId)).length
    : 0;

  return (
    <section
      aria-labelledby="season-brief-heading"
      className="flex flex-col gap-3 rounded-md border border-border bg-card p-4"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="season-brief-heading"
          className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
        >
          <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
          Cuéntame la temporada
        </h2>
        <p className="text-xs text-muted-foreground">
          Escribe (o dicta) cómo quieres que fluya la temporada y la IA la traduce a una{" "}
          <strong className="font-medium text-foreground">propuesta sobre los bloques de abajo</strong>
          : verás el antes → después por bloque y eliges qué se aplica. No crea, borra ni
          reordena bloques.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          disabled={busy}
          rows={3}
          maxLength={SEASON_BRIEF_MAX_LENGTH}
          placeholder="p. ej. Primer mesociclo base de carrera y bici; en el siguiente elevar el umbral de ambos; terminar con un bloque final de transiciones para llegar fino a la prueba."
          aria-label="Relato de la temporada"
          className="min-h-20 text-sm"
        />
        <div className="flex flex-wrap items-center gap-2">
          <VoiceButton variant="inline" onTranscript={onTranscript} disabled={busy} />
          <span className="text-[10px] text-muted-foreground">
            Dicta con el micro o escribe; puedes mezclar ambas cosas.
          </span>
          <div className="ml-auto">
            <Button
              size="sm"
              onClick={() => void onInterpret()}
              disabled={busy || brief.trim().length === 0}
            >
              {interpreting ? "Traduciendo…" : "Traducir a los bloques"}
            </Button>
          </div>
        </div>
      </div>

      {proposal ? (
        <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
          <p className="text-xs text-foreground/90">{proposal.summary}</p>

          {proposal.notes.length > 0 ? (
            <ul className="flex flex-col gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
              {proposal.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}

          {proposal.conceptMapping.length > 0 ? (
            <div className="flex flex-col gap-0.5 rounded-md border border-border/50 bg-muted/30 px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Dónde cae cada concepto
              </span>
              {proposal.conceptMapping.map((line) => (
                <span key={line} className="text-[11px] leading-snug text-muted-foreground">
                  {line}
                </span>
              ))}
            </div>
          ) : null}

          {proposal.unmapped.length > 0 ? (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
              <strong className="font-medium">Sin mapear</strong> (no hay campo donde
              recogerlo): {proposal.unmapped.join(" · ")}
            </p>
          ) : null}

          <div className="flex flex-col gap-1.5">
            {proposal.blocks.map((block) => (
              <BlockDiffCard
                key={block.mesocycleId}
                block={block}
                included={selectedIds.has(block.mesocycleId)}
                disabled={applying}
                onToggle={() => toggleBlock(block.mesocycleId)}
              />
            ))}
          </div>

          {changedCount === 0 ? (
            <p className="text-xs text-muted-foreground">
              La IA no ha propuesto ningún cambio sobre los bloques actuales. Prueba a
              contar la temporada con más detalle (qué disciplinas, qué tipo de trabajo,
              en qué orden).
            </p>
          ) : null}

          {inverseActive ? (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
              Periodización inversa activa: desactívala (en la Foto) para poder aplicar la
              propuesta — fijar modos de bloque está bloqueado mientras tanto.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              Nada se ha escrito todavía. Al aplicar se guardan los bloques seleccionados
              (la foto se recalcula una vez) y las tarjetas de abajo se recargan con los
              valores nuevos.
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={onDiscard} disabled={applying}>
                Descartar
              </Button>
              <Button
                size="sm"
                onClick={() => void onApply()}
                disabled={applying || applyCount === 0 || inverseActive}
              >
                {applying
                  ? "Aplicando…"
                  : applyCount === 1
                    ? "Aplicar 1 bloque"
                    : `Aplicar ${applyCount} bloques`}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
