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
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import {
  SEASON_BRIEF_MAX_LENGTH,
  acceptedBlocksToIntentInputs,
  type SeasonBriefBlockDiff,
  type SeasonBriefLimiter,
  type SeasonBriefProposal,
} from "@/lib/ai/season-brief";
import { BLOCK_MODE_LABELS, type BlockMode } from "@/lib/periodization/block-modes";
import { LIMITER_LABELS } from "@/components/periodization/mesocycle-mode-panel";
import {
  INTENT_DISCIPLINES,
  INTENT_DISCIPLINE_META,
  QUALITY_BAND_LABELS,
  QUALITY_EMPHASIS_LABELS,
  clampQualityEmphasis,
  type BlockDisciplineIntent,
  type IntentDisciplineCode,
} from "@/lib/periodization/discipline-intent";
import { interpretSeasonBrief } from "@/app/(app)/periodization/[id]/season-brief-actions";
import { saveBlockIntents } from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";

/** Mismo tag gris "solo anotación" que usa la matriz del editor de bloques. */
const ANNOTATION_TAG_CLASS =
  "rounded-full bg-muted px-1.5 py-px text-[9px] font-medium normal-case tracking-normal text-muted-foreground/70";

/** Disciplina que SE INCORPORA al bloque — mismo tinte primary que el pill
 * "Se aplicará" de la cabecera de bloque (ambos dicen "esto mueve la foto"). */
const DISCIPLINE_ADDED_TAG_CLASS =
  "rounded-full border border-primary/40 bg-primary/10 px-1.5 py-px text-[9px] font-medium text-primary";

/** Disciplina que SE RETIRA del bloque — mismo tinte neutro que el pill "Omitido". */
const DISCIPLINE_REMOVED_TAG_CLASS =
  "rounded-full border border-border/60 px-1.5 py-px text-[9px] font-medium text-muted-foreground";

/**
 * Marcador de "no participaba" en una fila de campo (énfasis/tipo) de una
 * disciplina NUEVA: mismo glifo "—" que ya usa la matriz del editor para "no
 * aplica" (block-objective-editor.tsx, celda de tipo de calidad de Fuerza).
 * Sin tachado en DiffRow: no había un valor previo que tachar, solo ausencia.
 */
const NOT_ACTIVE_PLACEHOLDER = "—";

/** Mismo literal que el <SelectItem>/placeholder de "sin banda" en el editor
 * (NO_QUALITY_BAND, block-objective-editor.tsx) — nunca el "sin tipo" ad hoc
 * que usaba la vieja describeDisciplineChanges. */
const NO_BAND_LABEL = "Sin especificar";

function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function fmtMode(mode: BlockMode | null): string {
  return mode ? BLOCK_MODE_LABELS[mode] : "Sin modo";
}

/**
 * `null` = sin límite propio para este bloque. El editor (mesocycle-mode-
 * panel.tsx, sentinela NO_LIMITER) lo llama "El del perfil del atleta" — el
 * mismo literal aquí, en vez del "Ninguno" ad hoc que no existe en ningún
 * otro sitio de la app (justo la inconsistencia que señaló el coach).
 */
function fmtLimiter(limiter: SeasonBriefLimiter | null): string {
  return limiter ? LIMITER_LABELS[limiter] : "El del perfil del atleta";
}

function qualityBandLabel(band: BlockDisciplineIntent["qualityBand"]): string {
  return band ? QUALITY_BAND_LABELS[band] : NO_BAND_LABEL;
}

/** Un campo (énfasis o tipo de calidad) que cambió para una disciplina, ya en
 * palabras del dominio — nunca un símbolo. */
interface DisciplineFieldChange {
  field: "emphasis" | "band";
  from: string;
  to: string;
}

/** Cambios de UNA disciplina dentro del bloque: se incorpora, se retira, o
 * sigue participando con algún campo distinto. */
interface DisciplineChangeGroup {
  code: IntentDisciplineCode;
  status: "added" | "removed" | "changed";
  fields: DisciplineFieldChange[];
}

/**
 * Deriva, disciplina a disciplina y en el orden fijo de INTENT_DISCIPLINES
 * (el mismo que pinta la matriz de block-objective-editor.tsx), qué cambió
 * entre el conjunto ACTUAL y el PROPUESTO. Sustituye a describeDisciplineChanges
 * (lib/ai/season-brief.ts) SOLO en esta pantalla: aquella función componía
 * símbolos (−−/−/=/+/++) y un separador "·" en una única cadena por
 * disciplina — justo los defectos que el coach señaló. Esta devuelve datos
 * estructurados para que la UI pinte UNA fila por campo, en palabras,
 * alineada en rejilla. Presentación pura: no toca el diff que manda la IA
 * (SeasonBriefBlockDiff), solo lo reformatea para pintarlo.
 */
function computeDisciplineChangeGroups(
  current: readonly BlockDisciplineIntent[],
  proposed: readonly BlockDisciplineIntent[],
): DisciplineChangeGroup[] {
  const currentByCode = new Map(current.map((r) => [r.disciplineCode, r]));
  const proposedByCode = new Map(proposed.map((r) => [r.disciplineCode, r]));
  const groups: DisciplineChangeGroup[] = [];

  for (const code of INTENT_DISCIPLINES) {
    const before = currentByCode.get(code);
    const after = proposedByCode.get(code);

    if (before && after) {
      // Sigue participando: solo los campos que de verdad cambiaron (misma
      // condición que la describeDisciplineChanges original).
      const fields: DisciplineFieldChange[] = [];
      const beforeEmphasis = clampQualityEmphasis(before.qualityEmphasis);
      const afterEmphasis = clampQualityEmphasis(after.qualityEmphasis);
      if (beforeEmphasis !== afterEmphasis) {
        fields.push({
          field: "emphasis",
          from: QUALITY_EMPHASIS_LABELS[beforeEmphasis],
          to: QUALITY_EMPHASIS_LABELS[afterEmphasis],
        });
      }
      if ((before.qualityBand ?? null) !== (after.qualityBand ?? null)) {
        fields.push({
          field: "band",
          from: qualityBandLabel(before.qualityBand),
          to: qualityBandLabel(after.qualityBand),
        });
      }
      if (fields.length > 0) groups.push({ code, status: "changed", fields });
      continue;
    }

    if (before && !after) {
      groups.push({ code, status: "removed", fields: [] });
      continue;
    }

    if (after && !before) {
      // Disciplina nueva: solo se listan los campos que se apartan de la
      // doctrina por defecto (énfasis 0 / sin banda) — mostrar "— → Calidad
      // normal del bloque" cuando ni siquiera hay matiz sería ruido.
      const fields: DisciplineFieldChange[] = [];
      const emphasis = clampQualityEmphasis(after.qualityEmphasis);
      if (emphasis !== 0) {
        fields.push({
          field: "emphasis",
          from: NOT_ACTIVE_PLACEHOLDER,
          to: QUALITY_EMPHASIS_LABELS[emphasis],
        });
      }
      if (after.qualityBand !== null) {
        fields.push({
          field: "band",
          from: NOT_ACTIVE_PLACEHOLDER,
          to: qualityBandLabel(after.qualityBand),
        });
      }
      groups.push({ code, status: "added", fields });
    }
  }

  return groups;
}

/**
 * Una fila del diff DENTRO de la rejilla compartida del bloque: etiqueta +
 * antes (tachado) + UNA flecha + después. Se pinta como fragmento (4 celdas
 * directas) para que TODAS las filas de un bloque — Modo, Punto débil y cada
 * campo de cada disciplina — compartan las mismas columnas: el ojo puede
 * barrer los "después" en vertical (nunca dos flechas por fila, nunca un "·"
 * separando dos campos en la misma celda).
 */
function DiffRow({
  label,
  from,
  to,
  indent = false,
}: {
  label: string;
  from: string;
  to: string;
  /** Campo de una disciplina (Énfasis/Tipo): la etiqueta se indenta un pelín
   * bajo su cabecera de disciplina, sin romper la alineación de columnas. */
  indent?: boolean;
}) {
  const isPlaceholder = from === NOT_ACTIVE_PLACEHOLDER;
  return (
    <>
      <span
        className={cn(
          "text-[10px] font-medium uppercase tracking-wide text-muted-foreground",
          indent && "pl-3",
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "min-w-0",
          isPlaceholder
            ? "text-muted-foreground/50"
            : "text-muted-foreground line-through decoration-muted-foreground/40",
        )}
      >
        {from}
      </span>
      <ArrowRight className="size-3 shrink-0 self-center text-muted-foreground/60" aria-hidden="true" />
      <span className="min-w-0 font-medium text-foreground">{to}</span>
    </>
  );
}

/**
 * Cabecera de UNA disciplina dentro de la rejilla del bloque (columna
 * completa, `col-span-4`): la disciplina como AGRUPADOR visible, nunca como
 * prefijo de una línea corrida. El pill "Nueva"/"Se retira" solo aparece
 * cuando la disciplina entra o sale del bloque; si sigue participando (solo
 * cambian sus campos) la cabecera no lleva pill — sus filas de abajo ya lo dicen.
 */
function DisciplineGroupHeader({
  code,
  status,
}: {
  code: IntentDisciplineCode;
  status: "added" | "removed" | "changed";
}) {
  const meta = INTENT_DISCIPLINE_META[code];
  return (
    <div className="col-span-4 mt-1.5 flex items-center gap-1.5">
      {code !== "gimnasio" ? (
        <DisciplineBadge code={code} size="sm" />
      ) : (
        <span className="text-[11px] font-semibold text-foreground">{meta.label}</span>
      )}
      {status === "added" ? <span className={DISCIPLINE_ADDED_TAG_CLASS}>Nueva</span> : null}
      {status === "removed" ? <span className={DISCIPLINE_REMOVED_TAG_CLASS}>Se retira</span> : null}
    </div>
  );
}

/**
 * Fila especial de la FRASE del bloque: es una ANOTACIÓN (no mueve la foto,
 * ver ANNOTATION_TAG_CLASS), así que vive fuera de la rejilla de valores
 * cortos, en último lugar y con menos peso (etiqueta más tenue, separador
 * arriba) — subordinada a los cambios que sí mueven la foto. Su flecha viaja
 * DENTRO del mismo párrafo que el texto propuesto: nunca queda "apuntando a
 * la nada" en una línea suelta (el defecto que señaló el coach).
 */
function ObjectiveDiffRow({
  from,
  to,
  withDivider,
}: {
  from: string | null;
  to: string | null;
  /** Falso cuando la frase es el ÚNICO cambio del bloque (sin rejilla arriba
   * de la que separarse): evita un borde superior colgando de la nada. */
  withDivider: boolean;
}) {
  const fromText = from && from.trim().length > 0 ? from.trim() : null;
  const toText = to && to.trim().length > 0 ? to.trim() : null;
  return (
    <div className={cn("flex flex-col gap-1", withDivider && "border-t border-border/50 pt-2.5")}>
      <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/80">
        Frase del bloque
        <span className={ANNOTATION_TAG_CLASS}>solo anotación</span>
      </span>
      <p className="text-xs leading-relaxed text-foreground/80">
        {fromText ? (
          <span className="text-muted-foreground line-through decoration-muted-foreground/40">
            “{fromText}”
          </span>
        ) : (
          <span className="text-muted-foreground/70">Sin frase</span>
        )}
        <span aria-hidden="true" className="mx-1.5 text-muted-foreground/50">
          →
        </span>
        {toText ? (
          <span className="font-medium text-foreground">“{toText}”</span>
        ) : (
          <span className="text-muted-foreground/70">Sin frase</span>
        )}
      </p>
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
  const disciplineGroups = block.disciplines.changed
    ? computeDisciplineChangeGroups(block.disciplines.current, block.disciplines.proposed)
    : [];
  // Modo/Punto débil/Disciplinas comparten UNA rejilla (para que los
  // "después" se alineen en vertical); la Frase vive fuera de ella siempre
  // (ver ObjectiveDiffRow) — este flag solo decide si lleva separador arriba.
  const hasFieldChanges =
    block.mode.changed || block.limiterDiscipline.changed || disciplineGroups.length > 0;

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-md border px-3 py-2.5",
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
        <div className="flex flex-col gap-2.5">
          {hasFieldChanges ? (
            <div
              role="group"
              aria-label={`Cambios propuestos — Bloque ${block.blockIndex}`}
              className="grid grid-cols-[minmax(6.5rem,max-content)_minmax(0,1fr)_max-content_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-xs"
            >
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
              {disciplineGroups.map((group) => (
                <React.Fragment key={group.code}>
                  <DisciplineGroupHeader code={group.code} status={group.status} />
                  {group.fields.map((f) => (
                    <DiffRow
                      key={`${group.code}-${f.field}`}
                      label={f.field === "emphasis" ? "Énfasis de calidad" : "Tipo de calidad"}
                      from={f.from}
                      to={f.to}
                      indent
                    />
                  ))}
                </React.Fragment>
              ))}
            </div>
          ) : null}

          {block.objectiveText.changed ? (
            <ObjectiveDiffRow
              from={block.objectiveText.current}
              to={block.objectiveText.proposed}
              withDivider={hasFieldChanges}
            />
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
