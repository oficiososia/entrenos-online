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

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MesocycleModeEditor,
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

const MODE_LABELS: Record<string, string> = {
  base: "Base",
  calidad: "Calidad",
  descarga: "Descarga",
  afinamiento: "Afinamiento",
};

/** Escalón del énfasis: símbolo compacto + etiqueta legible (la larga va debajo). */
const EMPHASIS_STEPS: Array<{ value: number; symbol: string }> = [
  { value: -2, symbol: "−−" },
  { value: -1, symbol: "−" },
  { value: 0, symbol: "=" },
  { value: 1, symbol: "+" },
  { value: 2, symbol: "++" },
];

function formatShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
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
        return (
          <section
            key={m.id}
            aria-label={`Bloque ${idx + 1}: ${m.phase_name}`}
            className={cn(
              "flex flex-col gap-3 rounded-lg border bg-card p-4",
              isDirty ? "border-primary/50" : "border-border",
            )}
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
              <div className="flex items-center gap-2">
                {isDirty ? (
                  <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                    Sin guardar
                  </span>
                ) : null}
                {m.coach_block_mode ? (
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                    {MODE_LABELS[m.coach_block_mode] ?? m.coach_block_mode}
                  </span>
                ) : (
                  <span className="text-[10px] text-muted-foreground">Sin modo</span>
                )}
              </div>
            </header>

            {/* GRUPO 1 — el bloque ENTERO. Modo, punto débil y frase describen
                el bloque como un todo; ningún control de aquí elige qué
                disciplinas se entrenan (eso es el grupo 2). */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  1 · Todo el bloque
                </span>
                <span className="text-[10px] leading-snug text-muted-foreground">
                  Su carácter, su frase y el punto débil que refuerza.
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
          </section>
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
 * "esta disciplina participa en este bloque" (§3.1) — y despliega su frase de
 * intención + su énfasis de calidad. Desactivarlo la BORRA.
 *
 * La fuerza se pinta en la misma fila y con el mismo estilo que las otras tres,
 * a propósito: en la capa de intención es una disciplina más. Lo único que NO
 * tiene es el selector de BANDA de calidad, porque una sesión de fuerza no vive
 * en la rejilla de zonas (su dosis es series x reps x %1RM, §3.3/§4.1).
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

  return (
    <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
      {/* GRUPO 2 — CADA disciplina. Esta es la ÚNICA fila de la tarjeta donde se
          elige disciplina: el limitador del grupo 1 es un desplegable de
          selección única y responde a otra pregunta (ver la cabecera de
          mesocycle-mode-panel.tsx). */}
      <div className="flex flex-col gap-0.5">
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
                "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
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

      <span className="text-[10px] leading-snug text-muted-foreground">
        Elige las que trabajan en este bloque (1, 2, 3 o las 4).{" "}
        <strong className="font-medium text-foreground">La fuerza es una disciplina más</strong>:
        se elige igual que las otras tres.
      </span>

      {sortDisciplineIntents(value).map((row) => {
        const meta = INTENT_DISCIPLINE_META[row.disciplineCode];
        const textareaId = `intent-${mesocycleId}-${row.disciplineCode}`;
        return (
          <div
            key={row.disciplineCode}
            className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/30 p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={textareaId} className="text-[11px] font-semibold text-foreground">
                {meta.label}
              </label>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(value.filter((r) => r.disciplineCode !== row.disciplineCode))}
                className="text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                Quitar
              </button>
            </div>

            <Textarea
              id={textareaId}
              value={row.intentText ?? ""}
              onChange={(e) => patch(row.disciplineCode, { intentText: e.target.value })}
              disabled={disabled}
              maxLength={INTENT_TEXT_MAX_LENGTH}
              rows={2}
              placeholder={meta.placeholder}
              className="min-h-14 text-sm"
            />

            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-medium text-foreground">Énfasis de calidad</span>
              <div className="flex gap-1">
                {EMPHASIS_STEPS.map((step) => (
                  <button
                    key={step.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => patch(row.disciplineCode, { qualityEmphasis: step.value })}
                    aria-pressed={row.qualityEmphasis === step.value}
                    aria-label={`Énfasis: ${QUALITY_EMPHASIS_LABELS[step.value]}`}
                    title={QUALITY_EMPHASIS_LABELS[step.value]}
                    className={cn(
                      "flex-1 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      row.qualityEmphasis === step.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {step.symbol}
                  </button>
                ))}
              </div>
              {/* Fase 2c: este eje YA mueve el motor (fillFotoGridCore paso 5b →
                  disciplineQualityFreq). La ayuda dice exactamente eso y ni un
                  gramo más: mueve CUÁNTAS sesiones de calidad, no el % de tiempo
                  por zona (eso sigue siendo `coach_block_mode`, grupo 1 — dos
                  niveles, dos tablas, sin doble conteo), y el −2 NO deja el
                  bloque sin calidad cuando hay muchas sesiones a la semana
                  (§2.4). Ver el docblock de QUALITY_EMPHASIS_LABELS en
                  discipline-intent.ts. */}
              <span className="text-[10px] leading-snug text-muted-foreground">
                {QUALITY_EMPHASIS_LABELS[row.qualityEmphasis] ?? "Calidad normal del bloque"}.
                Mueve <strong className="font-medium text-foreground">cuántas</strong>{" "}
                sesiones de calidad reparte el motor para esta disciplina en el bloque; el{" "}
                <strong className="font-medium text-foreground">modo del bloque</strong>{" "}
                (grupo 1) sigue gobernando el % de tiempo por zona. Con muchas sesiones a
                la semana, «mucha menos» baja la calidad sin dejarla en cero.
              </span>
            </div>

            {meta.isEndurance ? (
              <div className="flex flex-col gap-1">
                {/* "(cuando la haya)", no "(opcional)" ni "Énfasis de zona": este
                    selector responde a "cuando HAYA calidad, ¿de qué tipo?", no a
                    "cuánta". Llamarlo énfasis de zona prometería un eje de banda
                    baja (Z1/Z2) que qualityFactorForZone no entrega — su banda
                    objetivo es SIEMPRE mid o high, nunca low. */}
                <span className="text-[10px] font-medium text-foreground">
                  Tipo de calidad (cuando la haya)
                </span>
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
                  <SelectTrigger size="sm" className="w-full">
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
                <span className="text-[10px] leading-snug text-muted-foreground">
                  Orientativo: con 1-2 sesiones duras por semana el motor apenas
                  distingue umbral de VO2. Responde a «cuando haya calidad, ¿de qué
                  tipo?», no a cuánta.
                </span>
              </div>
            ) : (
              <span className="text-[10px] leading-snug text-muted-foreground">
                La fuerza no vive en la rejilla de zonas: su dosis son series ×
                reps × %1RM, no un porcentaje de tiempo por zona.
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
