"use client";

/**
 * block-objective-editor.tsx — paso "Objetivos de los bloques"
 * (/periodization/[id]/objetivos).
 *
 * FASE 1 (G7, docs/specs/intencion-mesociclo/plan.md): una tarjeta por
 * mesociclo con <MesocycleModeEditor> (modo + limitador + frase del bloque).
 *
 * FASE 2a (docs/specs/intencion-mesociclo/fase2-disciplinas-y-fuerza.md §6):
 * cada tarjeta gana la INTENCIÓN POR DISCIPLINA — el coach activa 1, 2, 3 o las
 * 4 disciplinas (Natación · Bici · Carrera · **Fuerza**) y, en cada una activa,
 * escribe su frase de intención y su énfasis de calidad. La fuerza se elige
 * EXACTAMENTE igual que las otras tres: aquí es una disciplina más (§3.3).
 *
 * QUIÉN GUARDA, Y POR QUÉ CAMBIÓ (§5, "Coste O(N)"): en Fase 1 cada tarjeta
 * guardaba sola con `saveMesocycleBlockMode`, y CADA llamada hacía un recompute
 * completo del plan + un re-render completo de la foto. Con 4 disciplinas x N
 * bloques eso es inviable. Ahora este componente es el ÚNICO dueño del
 * borrador de todos los bloques y persiste todo con `saveBlockIntents`, que
 * hace UN SOLO recompute y UN SOLO fill al final. Los editores hijos van en
 * modo `deferApply` (no pintan su propio "Aplicar cambios") y reportan sus
 * cambios con `onDraftChange`.
 *
 * UN SOLO SITIO PARA ELEGIR DISCIPLINA (fix 2026-07-23): al llegar Fase 2a la
 * tarjeta acabó con DOS filas de píldoras con los mismos nombres —el limitador
 * ("Prioriza en este bloque": Natación · Bici · Carrera) justo encima de los
 * chips de intención— y el entrenador leyó "me pone dos veces elegir las
 * cosas". Son ejes distintos, así que no se fusionan; se DIFERENCIAN:
 *   1 · Todo el bloque   → modo, punto débil (limitador) y frase. El limitador
 *                          pasó a ser un <Select> de selección única
 *                          (mesocycle-mode-panel.tsx), no una fila de píldoras.
 *   2 · Cada disciplina  → los chips. Es la ÚNICA fila de píldoras de la
 *                          tarjeta, y la única que responde a "qué disciplinas
 *                          trabajan aquí".
 *
 * El vocabulario (códigos, etiquetas, normalización) vive en
 * `lib/periodization/discipline-intent.ts`, un módulo PLANO a propósito: lo
 * comparte la server action, y si viviera aquí dentro Next lo trataría como
 * client reference y la action crashearía en servidor (mismo P0 que
 * validation-queue.ts).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, NotebookPen } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { DisciplineBadge } from "@/components/domain/discipline-badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MesocycleModeEditor,
  MODE_META,
  LIMITER_LABELS,
  type MesocycleModeDraft,
} from "@/components/periodization/mesocycle-mode-panel";
import {
  INTENT_DISCIPLINES,
  INTENT_DISCIPLINE_META,
  INTENT_TEXT_MAX_LENGTH,
  NO_QUALITY_BAND,
  QUALITY_BAND_LABELS,
  QUALITY_BANDS,
  QUALITY_EMPHASIS_LABELS,
  emptyDisciplineIntent,
  isQualityBand,
  normalizeIntentText,
  sameDisciplineIntents,
  sortDisciplineIntents,
  type BlockDisciplineIntent,
  type IntentDisciplineCode,
  type QualityBand,
} from "@/lib/periodization/discipline-intent";
import {
  saveBlockIntents,
  type BlockIntentInput,
  type LimiterDisciplineOption,
  type MesocycleModeOption,
} from "@/app/(app)/periodization/[id]/mesocycle-mode-actions";
import type { BlockMode } from "@/lib/periodization/block-modes";

/** Escalón del énfasis: símbolo compacto + etiqueta legible (la larga va debajo). */
const EMPHASIS_STEPS: Array<{ value: number; symbol: string }> = [
  { value: -2, symbol: "−−" },
  { value: -1, symbol: "−" },
  { value: 0, symbol: "=" },
  { value: 1, symbol: "+" },
  { value: 2, symbol: "++" },
];

/** Forma corta de la banda para la línea-resumen de la tarjeta plegada. */
const QUALITY_BAND_SHORT: Record<QualityBand, string> = {
  mid: "umbral",
  high: "VO2",
};

/** Tag "esto mueve la foto" — reusado junto a Modo/Limitador y junto a los
 * controles de énfasis/banda por disciplina (mejora 3, jerarquía por
 * importancia). Tinte primary para diferenciarlo de ANNOTATION_TAG_CLASS. */
const MOVES_FOTO_TAG_CLASS =
  "rounded-full bg-primary/10 px-1.5 py-px text-[9px] font-medium normal-case tracking-normal text-primary/80";

/** Tag "esto NO mueve la foto, solo queda anotado" — junto a cada "+ Añadir
 * nota". Gris neutro a propósito, para no competir con MOVES_FOTO_TAG_CLASS. */
const ANNOTATION_TAG_CLASS =
  "rounded-full bg-muted px-1.5 py-px text-[9px] font-medium normal-case tracking-normal text-muted-foreground/70";

function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/** true si hay una frase de verdad ("" / solo espacios / null no cuentan). */
function hasNoteContent(value: string | null | undefined): boolean {
  return !!value && value.trim().length > 0;
}

/** Borrador COMPLETO de un bloque: lo del editor de modo + las disciplinas. */
interface BlockDraft {
  mode: BlockMode | null;
  limiterDiscipline: LimiterDisciplineOption | null;
  objectiveText: string | null;
  disciplines: BlockDisciplineIntent[];
}

type DraftMap = Record<string, BlockDraft>;

function buildDrafts(
  mesocycles: MesocycleModeOption[],
  intents: Record<string, BlockDisciplineIntent[]>,
): DraftMap {
  const out: DraftMap = {};
  for (const m of mesocycles) {
    out[m.id] = {
      mode: m.coach_block_mode,
      limiterDiscipline: m.coach_limiter_discipline,
      objectiveText: normalizeIntentText(m.coach_block_objective),
      disciplines: sortDisciplineIntents(intents[m.id] ?? []),
    };
  }
  return out;
}

function sameBlockDraft(a: BlockDraft, b: BlockDraft): boolean {
  return (
    a.mode === b.mode &&
    a.limiterDiscipline === b.limiterDiscipline &&
    normalizeIntentText(a.objectiveText) === normalizeIntentText(b.objectiveText) &&
    sameDisciplineIntents(a.disciplines, b.disciplines)
  );
}

/**
 * Banda de calidad DOMINANTE entre las disciplinas activas, para la
 * línea-resumen de la tarjeta plegada. `null` si ninguna disciplina activa
 * declaró banda; "calidad mixta" si difieren entre sí — nunca se inventa una
 * banda única cuando el bloque en realidad combina umbral y VO2.
 */
function dominantQualityBandLabel(disciplines: readonly BlockDisciplineIntent[]): string | null {
  const bands = disciplines
    .map((d) => d.qualityBand)
    .filter((b): b is QualityBand => b != null);
  if (bands.length === 0) return null;
  const [first, ...rest] = bands;
  return rest.every((b) => b === first) ? QUALITY_BAND_SHORT[first] : "calidad mixta";
}

/**
 * Línea-resumen de la tarjeta PLEGADA (mejora 1 de la auditoría de
 * usabilidad): p. ej. "Base · refuerza Natación · 4 disc · umbral". Compone
 * SOLO lo que MUEVE la foto (modo, limitador, nº de disciplinas activas,
 * banda dominante) — las frases son inertes (propose-block-objectives.ts) y
 * no aportan nada que valga la pena resumir aquí; viven bajo "+ Añadir nota"
 * dentro de la tarjeta expandida.
 *
 * PULIDO (modo redundante con la fase): la cabecera de la tarjeta YA muestra
 * la FASE ("Bloque 1 · <FASE> · <fechas>", ver el render de abajo) justo al
 * lado de esta línea-resumen. Cuando la etiqueta del MODO coincide (sin
 * distinguir mayúsculas/minúsculas) con la etiqueta de la fase — fase Base +
 * modo `base` → las dos dicen "Base" — el segmento de modo se OMITE aquí para
 * no repetir la misma palabra dos veces seguidas ("Base…Base"). El resto de
 * combinaciones (Específico·Calidad, Pico·Calidad, Descarga·Puesta a punto)
 * tienen etiquetas DISTINTAS entre fase y modo, así que se siguen mostrando
 * igual que antes — la comparación es genérica, no una lista de casos.
 */
function blockSummaryLine(draft: BlockDraft, phaseLabel: string): string {
  const modeLabel = draft.mode ? MODE_META[draft.mode].label : null;
  const modeRedundantWithPhase =
    modeLabel != null && modeLabel.trim().toLowerCase() === phaseLabel.trim().toLowerCase();

  const parts: string[] = [];
  if (!modeRedundantWithPhase) {
    parts.push(modeLabel ?? "Sin modo");
  }
  if (draft.limiterDiscipline) {
    parts.push(`refuerza ${LIMITER_LABELS[draft.limiterDiscipline]}`);
  }
  parts.push(draft.disciplines.length === 1 ? "1 disc" : `${draft.disciplines.length} disc`);
  const band = dominantQualityBandLabel(draft.disciplines);
  if (band) parts.push(band);
  return parts.join(" · ");
}

interface BlockObjectiveEditorProps {
  periodizationId: string;
  /** Mesociclos del plan en orden cronológico (order_index), con modo/limitador/objetivo. */
  mesocycles: MesocycleModeOption[];
  /**
   * Filas de `mesocycle_discipline_intent` por mesociclo
   * (fetchBlockDisciplineIntents). `{}` cuando la migración 20260722120000 aún
   * no está aplicada: la pantalla entonces se comporta como en Fase 1.
   */
  disciplineIntents?: Record<string, BlockDisciplineIntent[]>;
  /**
   * Periodización inversa activa (fetchPeriodizationInverse): igual que en el
   * panel de diales, con la inversa encendida NO se puede fijar el modo de un
   * bloque (saveBlockIntents lo bloquea igual que saveMesocycleBlockMode). El
   * editor hereda ese guard y lo avisa arriba.
   */
  inverseActive: boolean;
}

export function BlockObjectiveEditor({
  periodizationId,
  mesocycles,
  disciplineIntents,
  inverseActive,
}: BlockObjectiveEditorProps) {
  const router = useRouter();

  const initial = React.useMemo(
    () => buildDrafts(mesocycles, disciplineIntents ?? {}),
    [mesocycles, disciplineIntents],
  );

  // `baseline` = último estado PERSISTIDO conocido; `drafts` = lo que el coach
  // está editando. Tras guardar, el baseline pasa a ser el borrador guardado —
  // así no hace falta ni un efecto de sincronización ni remontar por `key`
  // cuando router.refresh() trae props nuevos (ver you-might-not-need-an-effect).
  const [baseline, setBaseline] = React.useState<DraftMap>(initial);
  const [drafts, setDrafts] = React.useState<DraftMap>(initial);
  const [saving, setSaving] = React.useState(false);
  /**
   * Se incrementa al "Descartar" para REMONTAR los editores de modo hijos: cada
   * uno guarda su propio borrador interno, y remontar es la forma limpia de
   * resetearlo sin un efecto de sincronización.
   */
  const [resetToken, setResetToken] = React.useState(0);

  const dirtyIds = React.useMemo(
    () =>
      mesocycles
        .map((m) => m.id)
        .filter((id) => {
          const a = drafts[id];
          const b = baseline[id];
          if (!a || !b) return false;
          return !sameBlockDraft(a, b);
        }),
    [mesocycles, drafts, baseline],
  );

  /**
   * Mejora 2 (chip de PROCEDENCIA), AHORA DURABLE. La señal final que pinta
   * cada tarjeta (ver `isTouched` en el render de abajo) es
   * `touchedIds.has(m.id) || m.coach_block_adjusted` — dos mitades:
   *
   * - `m.coach_block_adjusted` es la mitad PERSISTIDA (columna
   *   `mesocycles.coach_block_adjusted`, supabase/migrations/
   *   20260726090000_mesocycle_coach_block_adjusted.sql). `saveBlockIntents`
   *   la marca `true` para cada bloque que guarda, así que "Ajustado por ti"
   *   SOBREVIVE a recargar la pantalla o volver en una visita nueva — ya no
   *   hace falta distinguir "recién propuesto" de "el coach ya lo ajustó
   *   ayer" comparando snapshots de sesión.
   * - `touchedIds` (este memo) sigue siendo la mitad DE SESIÓN: compara el
   *   borrador vivo contra `initial` — el snapshot que llegó por props al
   *   MONTAR este componente —, no contra `baseline`. Por eso NO se vacía al
   *   guardar (a diferencia de `dirtyIds`). Sigue haciendo falta como
   *   feedback INMEDIATO: la PRIMERA edición de un bloque en esta visita
   *   (antes de pulsar "Guardar") debe encender el chip al instante, sin
   *   esperar un roundtrip a BD.
   *
   * TOLERANCIA (columna sin aplicar, migración deploy-gated):
   * `fetchMesocyclesForModePicker` degrada `coach_block_adjusted` a `false`
   * si la migración aún no está aplicada (mismo patrón defensivo 42703 que ya
   * usa para `coach_block_objective`) — el chip cae entero al comportamiento
   * de sesión de `touchedIds`, igual que antes de esta mejora.
   */
  const touchedIds = React.useMemo(
    () =>
      new Set(
        mesocycles
          .map((m) => m.id)
          .filter((id) => {
            const a = drafts[id];
            const b = initial[id];
            if (!a || !b) return false;
            return !sameBlockDraft(a, b);
          }),
      ),
    [mesocycles, drafts, initial],
  );

  /**
   * Mejora 1 (acordeón + fila-resumen): plegada por defecto. Cada tarjeta ya
   * trae SIEMPRE modo/limitador/disciplinas propuestos por el copiloto al
   * crear el plan (propose-block-objectives.ts), así que lo habitual es leer
   * la fila-resumen y abrir SOLO el bloque que necesita un ajuste — no
   * desplazarse por ~4 tarjetas altas idénticas. Nada la reabre/repliega sola:
   * una vez que el coach la pliega (la haya revisado o no), se queda plegada
   * hasta que él mismo vuelva a tocarla.
   */
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());

  const setExpanded = React.useCallback((mesocycleId: string, open: boolean) => {
    setExpandedIds((prev) => {
      if (prev.has(mesocycleId) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(mesocycleId);
      else next.delete(mesocycleId);
      return next;
    });
  }, []);

  const patchDraft = React.useCallback(
    (mesocycleId: string, patch: Partial<BlockDraft>) => {
      setDrafts((prev) => {
        // Si el mesociclo apareció DESPUÉS del montaje (props nuevos sin
        // remontar), se siembra desde lo persistido en vez de tragarse la
        // edición en silencio.
        const current = prev[mesocycleId] ?? initial[mesocycleId];
        if (!current) return prev;
        return { ...prev, [mesocycleId]: { ...current, ...patch } };
      });
    },
    [initial],
  );

  const onModeDraftChange = React.useCallback(
    (mesocycleId: string, draft: MesocycleModeDraft) => {
      patchDraft(mesocycleId, {
        mode: draft.mode,
        limiterDiscipline: draft.limiterDiscipline,
        objectiveText: draft.objectiveText,
      });
    },
    [patchDraft],
  );

  const onDisciplinesChange = React.useCallback(
    (mesocycleId: string, rows: BlockDisciplineIntent[]) => {
      patchDraft(mesocycleId, { disciplines: sortDisciplineIntents(rows) });
    },
    [patchDraft],
  );

  const onDiscardAll = React.useCallback(() => {
    setDrafts(baseline);
    // Los editores de modo hijos guardan su propio borrador: remontarlos es la
    // forma limpia de resetearlos (mismo patrón key={id} del panel de diales).
    setResetToken((t) => t + 1);
  }, [baseline]);

  // Persiste SOLO los bloques que cambiaron; resuelve a `true` si fue bien (o si
  // no había nada que guardar). Separo el guardado de la navegación para que
  // "Guardar y continuar" pueda ESPERAR el resultado antes de moverse: antes
  // "Continuar a la Foto" era un <Link> plano en la página padre que se llevaba
  // el borrador sucio por delante sin avisar (pérdida silenciosa de trabajo).
  const persistDirty = React.useCallback(async (): Promise<boolean> => {
    // Solo viajan los bloques que CAMBIARON: guardar el paso no debe reescribir
    // (ni tocar `updated_at` de) bloques que el coach no ha tocado.
    const payload: BlockIntentInput[] = dirtyIds.map((id) => ({
      mesocycleId: id,
      mode: drafts[id].mode,
      limiterDiscipline: drafts[id].limiterDiscipline,
      objectiveText: drafts[id].objectiveText,
      disciplines: drafts[id].disciplines,
    }));
    if (payload.length === 0) return true;

    setSaving(true);
    const result = await saveBlockIntents(periodizationId, payload);
    setSaving(false);
    if (result.ok) {
      toast.success(
        payload.length === 1
          ? "Bloque guardado. La foto se ha recalculado."
          : `${payload.length} bloques guardados. La foto se ha recalculado.`,
      );
      setBaseline(drafts);
      return true;
    }
    toast.error(result.error);
    return false;
  }, [dirtyIds, drafts, periodizationId]);

  // Guardar (si hay cambios) y SOLO entonces navegar a la Foto, para que la foto
  // de destino refleje lo editado. Sustituye al viejo <Link> "Continuar" que no
  // guardaba. Si el guardado falla, no se mueve: el borrador se conserva.
  const onSaveAndContinue = React.useCallback(() => {
    void persistDirty().then((ok) => {
      if (ok) router.push(`/periodization/${periodizationId}?tab=foto`);
    });
  }, [persistDirty, router, periodizationId]);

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
          el modo de un bloque. Puedes escribir los objetivos, pero no se
          aplicarán hasta desactivar la inversa.
        </p>
      ) : null}

      {mesocycles.map((m, idx) => {
        const draft = drafts[m.id] ?? initial[m.id];
        const isDirty = dirtyIds.includes(m.id);
        // Sesión (edición en curso, antes de guardar) OR durable (ya guardado
        // alguna vez, sobrevive a recargar) — ver el docblock de `touchedIds`.
        const isTouched = touchedIds.has(m.id) || m.coach_block_adjusted;
        const isExpanded = expandedIds.has(m.id);
        return (
          <Card
            key={m.id}
            role="region"
            aria-label={`Bloque ${idx + 1}: ${m.phase_name}`}
            className={cn("py-0", isDirty ? "ring-2 ring-primary/40" : undefined)}
          >
            {/* Mejora 1 — acordeón: plegada, la tarjeta es SOLO esta fila
                (chevron + bloque/fase/fechas + fila-resumen + chips de
                estado). El resto (grupo 1 + grupo 2) vive dentro de
                <details> y solo se pinta al expandir. */}
            <details
              className="group/block"
              open={isExpanded}
              onToggle={(e) => setExpanded(m.id, e.currentTarget.open)}
            >
              <summary
                className="flex w-full cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 rounded-t-xl px-4 py-3 outline-none [&::-webkit-details-marker]:hidden hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
              >
                <ChevronDown
                  className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open/block:rotate-180"
                  aria-hidden="true"
                />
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

                {/* Fila-resumen: lo único que hace falta leer para decidir si
                    este bloque necesita abrirse o no. */}
                <span className="min-w-0 truncate text-xs font-medium text-foreground/90">
                  {draft ? blockSummaryLine(draft, m.phase_name) : null}
                </span>

                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {isDirty ? (
                    <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                      Sin guardar
                    </span>
                  ) : null}
                  {/* Mejora 2 — chip de PROCEDENCIA (patrón visual del badge
                      "Sugerido por IA" de mesocycle-refine-card.tsx, adaptado
                      a un pill muted/sólido en vez de <Badge>, para no
                      desentonar con el resto de píldoras YA establecidas en
                      esta misma tarjeta, p.ej. "Sin guardar"). */}
                  {isTouched ? (
                    <span className="rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                      Ajustado por ti
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      <span aria-hidden="true">✦</span> Propuesta del plan
                    </span>
                  )}
                </div>
              </summary>

              <div className="flex flex-col gap-3 rounded-b-xl border-t border-border/60 px-4 pt-3 pb-4">
                {/* GRUPO 1 — el bloque ENTERO. Modo y punto débil describen el
                    bloque como un todo y MUEVEN la foto; ningún control de
                    aquí elige qué disciplinas se entrenan (eso es el grupo
                    2). La frase (inerte) vive plegada dentro del propio
                    editor, bajo "+ Añadir nota". */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        1 · Todo el bloque
                      </span>
                      <span className={MOVES_FOTO_TAG_CLASS}>mueve la foto</span>
                    </div>
                    <span className="text-[10px] leading-snug text-muted-foreground">
                      Su carácter y el punto débil que refuerza.
                    </span>
                  </div>

                  <MesocycleModeEditor
                    // Remonta el editor cuando cambia el mesociclo o cuando se
                    // descarta todo: el borrador arranca desde `m` sin efecto de reset.
                    key={`${m.id}:${resetToken}`}
                    periodizationId={periodizationId}
                    mesocycle={m}
                    inverseActive={inverseActive}
                    withObjective
                    // Fase 2a: guarda el PADRE, de una sola vez, para todos los bloques.
                    deferApply
                    onDraftChange={(d) => onModeDraftChange(m.id, d)}
                    // Nunca se llama en modo deferApply (el hijo no guarda), pero la
                    // prop es obligatoria en el editor.
                    onSaved={() => router.refresh()}
                  />
                </div>

                <DisciplineIntentFields
                  mesocycleId={m.id}
                  value={draft?.disciplines ?? []}
                  disabled={saving}
                  onChange={(rows) => onDisciplinesChange(m.id, rows)}
                />
              </div>
            </details>
          </Card>
        );
      })}

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
        <span className="text-xs text-muted-foreground">
          {dirtyIds.length === 0
            ? "Todo guardado."
            : `${dirtyIds.length} bloque(s) con cambios sin guardar. Al continuar se aplican todos juntos: la foto se recalcula UNA vez.`}
        </span>
        <div className="flex gap-2">
          {dirtyIds.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={onDiscardAll} disabled={saving}>
              Descartar
            </Button>
          ) : null}
          <Button size="sm" onClick={onSaveAndContinue} disabled={saving}>
            {saving
              ? "Guardando…"
              : dirtyIds.length > 0
                ? "Guardar y continuar a la Foto"
                : "Continuar a la Foto"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Intención por disciplina (Fase 2a)                                          */
/* -------------------------------------------------------------------------- */

interface DisciplineIntentFieldsProps {
  mesocycleId: string;
  value: BlockDisciplineIntent[];
  disabled?: boolean;
  onChange: (rows: BlockDisciplineIntent[]) => void;
}

/**
 * 4 chips (Natación · Bici · Carrera · Fuerza). Activar uno CREA su fila —
 * "esta disciplina participa en este bloque" (§3.1) —; desactivarlo la BORRA.
 *
 * REDISEÑO (2026-08-03, skill ui-ux-pro-max — estilo data-dense): las filas
 * activas eran 4 TARJETAS idénticas apiladas (segmented a ancho completo +
 * select a ancho completo + la misma ayuda larga repetida en cada una) y el
 * coach no distinguía el bosque. Ahora son una MATRIZ compacta:
 *
 *  - una FILA por disciplina: badge · énfasis segmentado pequeño · tipo de
 *    calidad como select compacto · nota como icono-popover · quitar;
 *  - las CABECERAS de columna se pintan UNA vez y llevan los tags "mueve la
 *    foto"/"solo anotación" (la semántica de siempre, sin repetirla por fila);
 *  - el microcopy largo vive UNA vez en un <details> "¿Qué mueve cada
 *    control?" bajo la matriz — ayuda opt-in, no prosa obligatoria;
 *  - la etiqueta legible del énfasis va en title/aria-label de cada escalón
 *    (accesible sin ocupar una línea por fila).
 *
 * La fuerza se pinta en la misma matriz que las otras tres, a propósito: en la
 * capa de intención es una disciplina más. Lo único que NO tiene es el
 * selector de BANDA de calidad (celda "—"), porque una sesión de fuerza no
 * vive en la rejilla de zonas (su dosis es series × reps × %1RM, §3.3/§4.1).
 */
function DisciplineIntentFields({
  mesocycleId,
  value,
  disabled = false,
  onChange,
}: DisciplineIntentFieldsProps) {
  const byCode = new Map(value.map((r) => [r.disciplineCode, r]));

  const toggle = (code: IntentDisciplineCode) => {
    if (byCode.has(code)) {
      onChange(value.filter((r) => r.disciplineCode !== code));
    } else {
      onChange([...value, emptyDisciplineIntent(code)]);
    }
  };

  const patch = (code: IntentDisciplineCode, next: Partial<BlockDisciplineIntent>) => {
    onChange(value.map((r) => (r.disciplineCode === code ? { ...r, ...next } : r)));
  };

  const rows = sortDisciplineIntents(value);

  return (
    <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
      {/* GRUPO 2 — CADA disciplina. Esta es la ÚNICA fila de la tarjeta donde se
          elige disciplina: el limitador del grupo 1 es un desplegable de
          selección única y responde a otra pregunta (ver la cabecera de
          mesocycle-mode-panel.tsx). */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          2 · Cada disciplina
        </span>
        <span className="text-[11px] font-medium text-foreground">
          ¿Qué disciplinas trabajan en este bloque?
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {INTENT_DISCIPLINES.map((code) => {
          const active = byCode.has(code);
          return (
            <button
              key={code}
              type="button"
              disabled={disabled}
              onClick={() => toggle(code)}
              aria-pressed={active}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/60 text-muted-foreground hover:bg-muted",
              )}
            >
              {INTENT_DISCIPLINE_META[code].label}
            </button>
          );
        })}
      </div>

      {rows.length > 0 ? (
        <div className="overflow-x-auto">
          {/* Matriz densa: columnas compartidas por cabecera y filas. La rejilla
              (no 4 tarjetas apiladas) hace comparables los énfasis entre
              disciplinas de un vistazo. */}
          <div
            role="group"
            aria-label="Intención por disciplina"
            className="grid min-w-[430px] grid-cols-[minmax(5.5rem,max-content)_max-content_minmax(8.5rem,13rem)_max-content_max-content] items-center gap-x-3 gap-y-1.5"
          >
            {/* Cabeceras de columna — UNA vez, con la semántica de siempre. */}
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Disciplina
            </span>
            <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Énfasis de calidad
              <span className={MOVES_FOTO_TAG_CLASS}>mueve la foto</span>
            </span>
            <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Tipo de calidad
              <span className={MOVES_FOTO_TAG_CLASS}>mueve la foto</span>
            </span>
            <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Nota
              <span className={ANNOTATION_TAG_CLASS}>solo anotación</span>
            </span>
            <span className="sr-only">Quitar disciplina</span>

            {rows.map((row) => {
              const meta = INTENT_DISCIPLINE_META[row.disciplineCode];
              const hasNote = hasNoteContent(row.intentText);
              return (
                <React.Fragment key={row.disciplineCode}>
                  {/* DisciplineBadge cubre natación/ciclismo/carrera (tokens
                      --discipline-*); la fuerza no tiene código ahí (§3.3:
                      gimnasio no vive en la rejilla de zonas) y cae al rótulo. */}
                  <span className="py-0.5">
                    {row.disciplineCode !== "gimnasio" ? (
                      <DisciplineBadge code={row.disciplineCode} size="sm" />
                    ) : (
                      <span className="text-[11px] font-semibold text-foreground">{meta.label}</span>
                    )}
                  </span>

                  {/* Énfasis: segmentado COMPACTO (la etiqueta legible viaja en
                      title/aria-label de cada escalón, y la ayuda completa vive
                      una sola vez en el <details> de abajo). */}
                  <div
                    role="group"
                    aria-label={`Énfasis de calidad — ${meta.label}`}
                    className="inline-flex overflow-hidden rounded-md border border-border/60"
                  >
                    {EMPHASIS_STEPS.map((step, i) => (
                      <button
                        key={step.value}
                        type="button"
                        disabled={disabled}
                        onClick={() => patch(row.disciplineCode, { qualityEmphasis: step.value })}
                        aria-pressed={row.qualityEmphasis === step.value}
                        aria-label={`${meta.label}: ${QUALITY_EMPHASIS_LABELS[step.value]}`}
                        title={QUALITY_EMPHASIS_LABELS[step.value]}
                        className={cn(
                          "h-6 w-8 cursor-pointer font-mono text-[11px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                          i > 0 && "border-l border-border/60",
                          row.qualityEmphasis === step.value
                            ? "bg-primary/10 font-semibold text-primary"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        {step.symbol}
                      </button>
                    ))}
                  </div>

                  {/* Tipo de calidad: select compacto (cabecera = rótulo visual;
                      el nombre accesible va en aria-label). Fuerza: "—". */}
                  {meta.isEndurance ? (
                    <Select
                      // @base-ui NO acepta value="": el estado "sin especificar"
                      // viaja como la sentinela NO_QUALITY_BAND.
                      value={row.qualityBand ?? NO_QUALITY_BAND}
                      onValueChange={(v) =>
                        patch(row.disciplineCode, {
                          qualityBand: isQualityBand(v as string) ? (v as QualityBand) : null,
                        })
                      }
                      disabled={disabled}
                    >
                      <SelectTrigger
                        id={`quality-band-${mesocycleId}-${row.disciplineCode}`}
                        aria-label={`Tipo de calidad (cuando la haya) — ${meta.label}`}
                        size="sm"
                        className="w-full min-w-0"
                      >
                        {/* Sin children explícitos, <SelectValue> pinta el `value`
                            CRUDO ("__none__", "mid") en el estado cerrado. Mismo
                            gotcha que el selector de Modo (commit 095bcf8). */}
                        <SelectValue placeholder="Sin especificar">
                          {row.qualityBand ? (
                            QUALITY_BAND_LABELS[row.qualityBand]
                          ) : (
                            <span className="text-muted-foreground">Sin especificar</span>
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_QUALITY_BAND}>Sin especificar</SelectItem>
                        {QUALITY_BANDS.map((band) => (
                          <SelectItem key={band} value={band}>
                            {QUALITY_BAND_LABELS[band]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span
                      className="text-center text-xs text-muted-foreground/60"
                      title="La fuerza no vive en la rejilla de zonas: su dosis son series × reps × %1RM."
                    >
                      —
                      <span className="sr-only">
                        No aplica: la fuerza no vive en la rejilla de zonas (series × reps × %1RM).
                      </span>
                    </span>
                  )}

                  {/* Nota — INERTE: icono-popover en vez de un bloque por
                      tarjeta. Con contenido, el icono se tiñe y gana un punto. */}
                  <Popover>
                    <PopoverTrigger
                      aria-label={`Nota de intención — ${meta.label}${hasNote ? " (con contenido)" : ""}`}
                      title={hasNote ? "Nota escrita (solo anotación)" : "Añadir nota (solo anotación)"}
                      className={cn(
                        "relative inline-flex size-7 cursor-pointer items-center justify-center rounded-md outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/50",
                        hasNote
                          ? "text-primary hover:bg-primary/10"
                          : "text-muted-foreground/60 hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <NotebookPen className="size-3.5" aria-hidden="true" />
                      {hasNote ? (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 top-1 size-1.5 rounded-full bg-primary"
                        />
                      ) : null}
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-72 p-2.5">
                      <div className="flex flex-col gap-1.5">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                          Nota de intención — {meta.label}
                          <span className={ANNOTATION_TAG_CLASS}>solo anotación</span>
                        </span>
                        <Textarea
                          id={`intent-${mesocycleId}-${row.disciplineCode}`}
                          value={row.intentText ?? ""}
                          onChange={(e) => patch(row.disciplineCode, { intentText: e.target.value })}
                          disabled={disabled}
                          maxLength={INTENT_TEXT_MAX_LENGTH}
                          rows={3}
                          placeholder={meta.placeholder}
                          aria-label={`Nota de intención — ${meta.label}`}
                          className="min-h-16 text-sm"
                        />
                        <span className="text-[10px] leading-snug text-muted-foreground">
                          No mueve la foto: queda anotada para ti y para el copiloto.
                        </span>
                      </div>
                    </PopoverContent>
                  </Popover>

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange(value.filter((r) => r.disciplineCode !== row.disciplineCode))
                    }
                    className="cursor-pointer rounded-sm text-[10px] text-muted-foreground outline-none underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Quitar
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Microcopy consolidado: UNA vez, plegado — antes se repetía entero en
          cada una de las 4 tarjetas. Aquí vive TODO lo que explicaba cada
          control (qué mueve el énfasis, qué responde la banda, por qué la
          fuerza no tiene banda). */}
      <details className="group/help">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[10px] font-medium text-muted-foreground outline-none transition-colors [&::-webkit-details-marker]:hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
          <ChevronDown
            className="size-3 transition-transform group-open/help:rotate-180"
            aria-hidden="true"
          />
          ¿Qué mueve cada control?
        </summary>
        <div className="mt-1.5 flex flex-col gap-1 rounded-md border border-border/50 bg-muted/30 px-2.5 py-2 text-[10px] leading-snug text-muted-foreground">
          <span>
            <strong className="font-medium text-foreground">Disciplinas</strong>: elige las que
            trabajan en este bloque (1, 2, 3 o las 4). La fuerza es una disciplina más: se
            elige igual que las otras tres.
          </span>
          <span>
            <strong className="font-medium text-foreground">Énfasis de calidad</strong> (−− a ++):
            mueve <strong className="font-medium text-foreground">cuántas</strong> sesiones de
            calidad reparte el motor para esa disciplina; el{" "}
            <strong className="font-medium text-foreground">modo del bloque</strong> (grupo 1)
            sigue gobernando el % de tiempo por zona. Con muchas sesiones a la semana,
            «mucha menos» baja la calidad sin dejarla en cero.
          </span>
          <span>
            <strong className="font-medium text-foreground">Tipo de calidad</strong>: responde a
            «cuando haya calidad, ¿de qué tipo?» (umbral o VO2), no a cuánta. Orientativo:
            con 1-2 sesiones duras por semana el motor apenas distingue umbral de VO2.
          </span>
          <span>
            <strong className="font-medium text-foreground">Fuerza sin tipo de calidad</strong>:
            no vive en la rejilla de zonas — su dosis son series × reps × %1RM.
          </span>
        </div>
      </details>
    </div>
  );
}
