"use client";

/**
 * coach-dials-panel.tsx - Fase 5: seccion de diales + objetivos activos +
 * ESTADO de la periodizacion inversa, dentro del panel unificado del copiloto
 * (planning-copilot-panel.tsx).
 *
 * La inversa aqui solo se LEE. Su control (proponer -> ver que cambia ->
 * confirmar) vive en la barra de la Foto (plan-tuning-toolbar.tsx), que es
 * adonde ya apuntaban los avisos del resto de pantallas. Antes habia aqui un
 * <Switch> que no conmutaba nada: escribia una orden en el chat y esperaba a
 * que el coach aceptara una card en el hilo.
 *
 * Contrato Modo B (plan-implementacion.md §1.3, Fase 5 punto 5): mover un
 * dial dispara un PREVIEW (previewCoachDials, sin escribir nada); el coach
 * confirma con "Aplicar cambios" (saveCoachDials) o descarta el movimiento del
 * slider sin persistir. "Revertir diales" es una accion separada de
 * "descartar ediciones manuales" (esa vive en la celda/editor de la foto, no
 * aqui): revertCoachDials borra coach_dial_overrides pero NUNCA toca
 * is_manual_override=true.
 *
 * Increment 2 de los MODOS DE BLOQUE (mesocycles.coach_block_mode +
 * coach_limiter_discipline): este panel es "el panel de individualizacion"
 * -- ahora TAMBIEN renderiza <MesocycleModePanel>, el selector de modo
 * (base/calidad/descarga/afinamiento) + el toggle de limitador-por-bloque,
 * PARA UN MESOCICLO elegido en un picker propio (los 3 diales de arriba
 * siguen siendo de TODO EL PLAN -- granularidades distintas, ver el
 * comentario de cabecera de mesocycle-mode-panel.tsx para la decision de
 * "conviven, no reemplazan").
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { ZoneBadge } from "@/components/domain/zone-badge";
import {
  fetchCoachDials,
  previewCoachDials,
  saveCoachDials,
  revertCoachDials,
  type DialPreviewResult,
} from "@/app/(app)/periodization/[id]/dial-actions";
import { fraseSemanasDelEntrenador } from "@/lib/periodization/aviso-semanas-del-entrenador";
import {
  fetchActivePeriodObjectives,
  removePeriodObjective,
  type PeriodObjectiveListItem,
} from "@/app/(app)/periodization/[id]/period-objective-actions";
import { fetchPeriodizationInverse } from "@/app/(app)/periodization/[id]/foto-actions";
import { DIAL_NAMES, type DialName, type DialValues } from "@/lib/periodization/zone-emphasis";
import { MesocycleModePanel } from "@/components/periodization/mesocycle-mode-panel";
import { isZoneCode } from "@/lib/workouts/codigos";

const DIAL_META: Record<DialName, { label: string; lowLabel: string; highLabel: string; hint: string }> = {
  volume_vs_intensity: {
    label: "Volumen vs. intensidad",
    lowLabel: "Más intensidad",
    highLabel: "Más volumen",
    hint: "Mueve peso entre Z1-Z2 (volumen fácil) y Z5-Z8 (alta intensidad).",
  },
  progresion_base_vs_especifico: {
    label: "Progresión base vs. específico",
    lowLabel: "Más base",
    highLabel: "Más específico",
    hint: "Mueve peso entre Z1-Z2 y Z5-Z8 en sentido contrario al dial anterior.",
  },
  limiter_emphasis: {
    label: "Énfasis en el limitador",
    lowLabel: "Sin sesgo",
    highLabel: "Máximo sesgo",
    hint: "Cuánto se carga hacia Z2 en la disciplina que has marcado como limitante.",
  },
};

const ZERO_DIALS: DialValues = { volume_vs_intensity: 0, progresion_base_vs_especifico: 0, limiter_emphasis: 0 };

const DISCIPLINE_OPTIONS: Array<{ code: "swim" | "bike" | "run"; label: string }> = [
  { code: "swim", label: "Natación" },
  { code: "bike", label: "Ciclismo" },
  { code: "run", label: "Carrera" },
];

const SUGGESTED_CHIPS: Record<"swim" | "bike" | "run", string[]> = {
  swim: ["Técnica y aeróbico, nada de series duras", "Series de umbral"],
  bike: ["Subir el umbral", "Meter algo de VO2max"],
  run: ["Resistencia a la fatiga, tiradas largas", "Velocidad y economía"],
};

/**
 * Traduce el valor crudo del dial (-1..1) a una posición CUALITATIVA legible
 * para el coach, en vez del decimal de ingeniería `value.toFixed(2)` (P1.3
 * revision-diseno-entrenador.md: "el coach ve un número sin unidad y sin
 * explicación"). Índice discreto de 5 tramos (-2..+2, redondeando value*2):
 * fuerte/leve a cada lado del cero + neutro central.
 */
function dialQualitativeLabel(value: number): string {
  const idx = Math.max(-2, Math.min(2, Math.round(value * 2)));
  switch (idx) {
    case -2:
      return "◀◀ Fuerte";
    case -1:
      return "◀ Leve";
    case 1:
      return "Leve ▶";
    case 2:
      return "Fuerte ▶▶";
    default:
      return "· Neutro ·";
  }
}

interface CoachDialsPanelProps {
  periodizationId: string;
  /** Semana total del plan, para acotar el rango del formulario de objetivo. */
  totalWeeks: number;
  /**
   * Publica un texto en el hilo del copiloto COMO MENSAJE DEL COACH
   * (`ChatThread.send`) — no es una llamada silenciosa: se ve en la
   * conversación. Escribe aquí solo lo que él podría haber escrito.
   */
  onSendToChat: (text: string) => void;
}

export function CoachDialsPanel({ periodizationId, totalWeeks, onSendToChat }: CoachDialsPanelProps) {
  const router = useRouter();
  const [savedDials, setSavedDials] = React.useState<DialValues>(ZERO_DIALS);
  const [draftDials, setDraftDials] = React.useState<DialValues>(ZERO_DIALS);
  const [preview, setPreview] = React.useState<DialPreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [reverting, setReverting] = React.useState(false);
  const [inverse, setInverse] = React.useState(false);
  const [objectives, setObjectives] = React.useState<PeriodObjectiveListItem[]>([]);
  const [objectiveFormOpen, setObjectiveFormOpen] = React.useState(false);
  const [weekFrom, setWeekFrom] = React.useState(1);
  const [weekTo, setWeekTo] = React.useState(Math.min(4, Math.max(1, totalWeeks)));
  const [texts, setTexts] = React.useState<Record<"swim" | "bike" | "run", string>>({
    swim: "",
    bike: "",
    run: "",
  });

  const loadObjectives = React.useCallback(() => {
    void fetchActivePeriodObjectives(periodizationId).then(setObjectives);
  }, [periodizationId]);

  // Estado PERSISTIDO (periodizations.is_inverse_active, migracion Fase 6),
  // no un useState() efimero: refleja si la inversa esta activa en el plan,
  // se haya activado en esta sesion o en otra.
  const loadInverse = React.useCallback(() => {
    void fetchPeriodizationInverse(periodizationId).then(setInverse);
  }, [periodizationId]);

  React.useEffect(() => {
    void fetchCoachDials(periodizationId).then((d) => {
      const merged = { ...ZERO_DIALS, ...d };
      setSavedDials(merged);
      setDraftDials(merged);
    });
    loadObjectives();
    loadInverse();
  }, [periodizationId, loadObjectives, loadInverse]);

  // El control de la inversa vive en la barra de la Foto, fuera de este panel:
  // no hay callback directo cuando el coach la activa alli. Refrescamos el flag
  // al recuperar el foco de la pestana (patron ya usado para datos que otro
  // componente puede mutar) para que este panel no siga diciendo que los
  // diales estan libres cuando ya no lo estan.
  React.useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") loadInverse();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadInverse]);

  const isDirty = DIAL_NAMES.some((name) => (draftDials[name] ?? 0) !== (savedDials[name] ?? 0));
  // Diales activos = hay algo que "revertir" y el <details> de abajo arranca
  // abierto (P1.3: los diales pasan a "avanzado", pero si el coach ya los
  // tocó no deben esconderse por defecto).
  const hasActiveDials = Boolean(
    savedDials.volume_vs_intensity || savedDials.progresion_base_vs_especifico || savedDials.limiter_emphasis,
  );

  const runPreview = React.useCallback(
    (dials: DialValues) => {
      setPreviewLoading(true);
      void previewCoachDials({ periodizationId, dials }).then((result) => {
        setPreviewLoading(false);
        if (result.ok) {
          setPreview(result);
        } else {
          toast.error(result.error);
        }
      });
    },
    [periodizationId],
  );

  const onDialChange = React.useCallback(
    (name: DialName, value: number) => {
      const next = { ...draftDials, [name]: value };
      setDraftDials(next);
      runPreview(next);
    },
    [draftDials, runPreview],
  );

  const onApply = React.useCallback(() => {
    setSaving(true);
    void saveCoachDials({ periodizationId, dials: draftDials }).then((result) => {
      setSaving(false);
      if (result.ok) {
        toast.success(
          "Diales aplicados. La foto se ha recalculado." +
            fraseSemanasDelEntrenador(result.semanasDelEntrenadorExcluidas, result.semanasDelEntrenadorWeekStarts),
        );
        setSavedDials(draftDials);
        setPreview(null);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }, [periodizationId, draftDials, router]);

  const onDiscardDraft = React.useCallback(() => {
    setDraftDials(savedDials);
    setPreview(null);
  }, [savedDials]);

  const onRevert = React.useCallback(() => {
    setReverting(true);
    void revertCoachDials(periodizationId).then((result) => {
      setReverting(false);
      if (result.ok) {
        toast.success(
          "Diales como estaban." +
            fraseSemanasDelEntrenador(result.semanasDelEntrenadorExcluidas, result.semanasDelEntrenadorWeekStarts),
        );
        setSavedDials(ZERO_DIALS);
        setDraftDials(ZERO_DIALS);
        setPreview(null);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }, [periodizationId, router]);

  const onGenerateObjectiveProposals = React.useCallback(() => {
    const pending = DISCIPLINE_OPTIONS.filter((opt) => texts[opt.code].trim().length > 0);
    if (pending.length === 0) {
      // No hay nada que enviar: aviso honesto en vez de no-op silencioso.
      toast.info("Escribe al menos un objetivo antes de generar propuestas.");
      return;
    }
    for (const opt of pending) {
      const text = texts[opt.code].trim();
      // weekFrom ≤ weekTo garantizado: si el coach invirtió el rango lo corregimos
      // sin bloquearlo. El clamp de [1, totalWeeks] ya lo hacen los inputs `min/max`.
      const from = Math.min(weekFrom, weekTo);
      const to = Math.max(weekFrom, weekTo);
      // ESTO SE PUBLICA EN EL HILO CON SU CARA. `onSendToChat` no es una
      // llamada silenciosa: `ChatThread.send` mete el texto como mensaje del
      // COACH, así que lo que se escriba aquí aparece en la conversación como
      // si lo hubiera tecleado él. Lo que había era literalmente
      // `Usa set_period_objective con discipline="run", week_from=1, …`:
      // el coach abría su propio hilo y se encontraba diciendo el nombre de
      // una función y sus parámetros. Misma familia que el interruptor de la
      // inversa que se retiró más abajo — «le había enseñado nombres internos
      // que no son de esta casa».
      //
      // Ahora se manda SU frase, con la forma que el agente ya espera: la
      // propia tool documenta que se dispara «cuando el coach dirija una
      // disciplina concreta con una frase de intención» y pone de ejemplo
      // "en carrera quiero trabajar resistencia a la fatiga con tiradas
      // largas". El plan sale del contexto de planificación que ya viaja en
      // cada POST (`planningContext`), no de un parámetro dictado a mano — y
      // es exactamente lo que hacen ya las cinco acciones rápidas de
      // `planning-copilot-panel.tsx`, que nombran la intención y nunca la
      // herramienta. El mecanismo no cambia: cambia lo que se lee.
      onSendToChat(
        `En ${opt.label.toLowerCase()}, de la semana ${from} a la ${to}, quiero trabajar: ${text}`,
      );
    }
    setTexts({ swim: "", bike: "", run: "" });
    setObjectiveFormOpen(false);
    // El coach ve las cards de propuesta en el hilo; refrescamos la lista de
    // activos por si ya habia aceptado algo en otra pestaña mientras tanto.
    loadObjectives();
  }, [texts, weekFrom, weekTo, onSendToChat, loadObjectives]);

  const onRemoveObjective = React.useCallback(
    (id: string) => {
      void removePeriodObjective({ objectiveId: id, periodizationId }).then((result) => {
        if (result.ok) {
          toast.success("Objetivo quitado.");
          loadObjectives();
        } else {
          toast.error(result.error);
        }
      });
    },
    [periodizationId, loadObjectives],
  );

  return (
    <div className="flex flex-col gap-4 px-3 py-3">
      {/* --------------------------- Modo de bloque (encabeza el panel: los MODOS
          son el lenguaje del coach — P1.3 revision-diseno-entrenador.md — los
          diales crudos quedan debajo como ajuste avanzado) --------------------------- */}
      <MesocycleModePanel periodizationId={periodizationId} inverseActive={inverse} />

      {/* --------------------------- Diales del coach (avanzado) --------------------------- */}
      <details className="group/dials flex flex-col gap-3 border-t pt-3" open={hasActiveDials}>
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronDown className="size-3 transition-transform group-open/dials:rotate-180" aria-hidden />
          Ajuste avanzado · diales
        </summary>

        <div className="flex flex-col gap-3 pt-1">
          {hasActiveDials ? (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 gap-1 px-1.5 text-xs text-muted-foreground"
                disabled={reverting}
                onClick={onRevert}
              >
                <RotateCcw className="size-3" aria-hidden />
                Revertir diales
              </Button>
            </div>
          ) : null}

          {inverse ? (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs leading-snug text-amber-700 dark:text-amber-300">
              Periodización inversa activa: desactívala para poder mover los diales.
            </p>
          ) : null}

          {DIAL_NAMES.map((name) => {
            const meta = DIAL_META[name];
            const value = draftDials[name] ?? 0;
            return (
              <div key={name} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{meta.label}</span>
                  <span className="font-medium tabular-nums text-muted-foreground">
                    {dialQualitativeLabel(value)}
                  </span>
                </div>
                <div className="relative">
                  <Slider
                    min={-1}
                    max={1}
                    step={0.05}
                    value={value}
                    disabled={inverse}
                    onValueChange={(v) => onDialChange(name, typeof v === "number" ? v : (v[0] ?? 0))}
                  />
                  {/* Detén central visible: el rango es simétrico (-1..1) y 0 = neutro (P1.3). */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/40"
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{meta.lowLabel}</span>
                  <span>{meta.highLabel}</span>
                </div>
                {/* BUG P1.3: `meta.hint` se definía pero nunca se pintaba. */}
                <p className="text-xs leading-snug text-muted-foreground">{meta.hint}</p>
              </div>
            );
          })}

          {isDirty ? (
            <div className="flex flex-col gap-2 rounded-md border border-primary/30 bg-primary/5 p-2">
              <span className="text-xs font-medium text-foreground">
                Previsualización del impacto
              </span>
              {previewLoading ? (
                <span className="text-xs text-muted-foreground">Calculando…</span>
              ) : preview ? (
                <>
                  <div className="flex flex-col gap-1">
                    {preview.aggregateDelta.map((d) => (
                      <div key={d.zone_code} className="flex items-center gap-2 text-xs">
                        {isZoneCode(d.zone_code) ? (
                          <ZoneBadge code={d.zone_code} size="sm" />
                        ) : (
                          <span className="font-mono text-xs">{d.zone_code}</span>
                        )}
                        <span className="text-muted-foreground">{d.before}%</span>
                        <span aria-hidden>→</span>
                        <span
                          className={cn(
                            "font-semibold",
                            d.after > d.before
                              ? "text-emerald-600 dark:text-emerald-400"
                              : d.after < d.before
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-foreground",
                          )}
                        >
                          {d.after}%
                        </span>
                      </div>
                    ))}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {preview.microcyclesRecomputed} semana(s) recalculadas
                    {preview.microcyclesLocked > 0 ? ` · ${preview.microcyclesLocked} con edición manual (sin tocar)` : ""}
                    {preview.microcyclesWithObjective > 0
                      ? ` · ${preview.microcyclesWithObjective} con objetivo activo (sin tocar)`
                      : ""}
                  </span>
                </>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={onDiscardDraft} disabled={saving}>
                  Descartar
                </Button>
                <Button size="sm" className="h-6 text-xs" onClick={onApply} disabled={saving || previewLoading}>
                  Aplicar cambios
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </details>

      {/* --------------------------- Periodización inversa ---------------------------
          ERA UN INTERRUPTOR QUE NO INTERRUMPÍA. Moverlo no cambiaba nada: sólo
          escribía en el chat una orden («usa la tool set_inverse con
          periodizationId=…») y se quedaba en «Pendiente de confirmar en el
          chat…» hasta que el coach encontrara la card en el hilo y la
          aceptara. Si no la aceptaba, el interruptor se volvía solo — y por el
          camino le había enseñado nombres internos que no son de esta casa.

          Ahora el control de verdad está en la barra de la Foto (ver
          plan-tuning-toolbar.tsx), que es justo el sitio al que ya apuntaban
          los avisos de las otras tres pantallas («desactívala en la Foto»).
          Aquí queda el ESTADO, que es lo que este panel necesita saber para
          explicar por qué los diales están bloqueados. */}
      <div className="flex flex-col gap-0.5 rounded-md border border-border/60 p-2">
        <span className="text-xs font-medium text-foreground">
          Periodización inversa · {inverse ? "activa" : "desactivada"}
        </span>
        <span className="text-xs text-muted-foreground">
          {inverse
            ? "Invierte el arco de intensidad entre fases. Mientras esté activa, los diales y los modos de bloque quedan bloqueados."
            : "Desactivada por defecto. Invierte el arco de intensidad entre fases (no reordena bloques)."}
        </span>
        <span className="text-xs text-muted-foreground">
          Se activa y se desactiva en <strong className="font-medium text-foreground">la Foto</strong>,
          en «Ajustes del plan»: allí ves antes de confirmar qué le pasa a cada fase.
        </span>
      </div>

      {/* --------------------------- Objetivos activos --------------------------- */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Objetivos activos
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-6 gap-1 px-1.5 text-xs"
            onClick={() => setObjectiveFormOpen((v) => !v)}
          >
            <Sparkles className="size-3" aria-hidden />
            Asignar objetivo
          </Button>
        </div>

        {objectives.length === 0 ? (
          <span className="text-xs text-muted-foreground">Sin objetivos activos.</span>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {objectives.map((o) => (
              <li
                key={o.id}
                className="flex items-start justify-between gap-2 rounded-md border border-border/60 px-2 py-1.5 text-xs"
                title={o.rationale ?? undefined}
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium text-foreground">
                    {DISCIPLINE_OPTIONS.find((d) => d.code === o.discipline)?.label ?? o.discipline} · sem{" "}
                    {o.week_from}-{o.week_to}
                  </span>
                  <span className="truncate text-muted-foreground">{o.free_text}</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-5 shrink-0 px-1 text-xs text-muted-foreground"
                  onClick={() => onRemoveObjective(o.id)}
                >
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        )}

        {objectiveFormOpen ? (
          <div className="flex flex-col gap-2 rounded-md border border-border/60 p-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">Semanas</span>
              <input
                type="number"
                min={1}
                max={totalWeeks}
                value={weekFrom}
                onChange={(e) =>
                  setWeekFrom(
                    Math.min(totalWeeks, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
                className="w-14 rounded border border-input bg-transparent px-1.5 py-0.5 text-xs tabular-nums"
              />
              <span aria-hidden>–</span>
              <input
                type="number"
                min={1}
                max={totalWeeks}
                value={weekTo}
                onChange={(e) =>
                  setWeekTo(
                    Math.min(totalWeeks, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
                className="w-14 rounded border border-input bg-transparent px-1.5 py-0.5 text-xs tabular-nums"
              />
            </div>

            {DISCIPLINE_OPTIONS.map((opt) => (
              <div key={opt.code} className="flex flex-col gap-1">
                <span className="text-xs font-medium text-foreground">{opt.label}</span>
                <Textarea
                  value={texts[opt.code]}
                  onChange={(e) => setTexts((t) => ({ ...t, [opt.code]: e.target.value }))}
                  placeholder="Deja en blanco para mantener el énfasis base…"
                  className="min-h-10 text-xs"
                  maxLength={280}
                />
                <div className="flex flex-wrap gap-1">
                  {SUGGESTED_CHIPS[opt.code].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="rounded-full border border-border/60 px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted"
                      onClick={() => setTexts((t) => ({ ...t, [opt.code]: chip }))}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs"
                onClick={() => {
                  setTexts({ swim: "", bike: "", run: "" });
                  setObjectiveFormOpen(false);
                }}
              >
                Cancelar
              </Button>
              <Button size="sm" className="h-6 text-xs" onClick={onGenerateObjectiveProposals}>
                Generar propuestas
              </Button>
            </div>
            {objectives.length > 0 ? (
              <Badge variant="secondary" className="w-fit text-xs font-normal">
                Nuevo objetivo sustituye al activo si se solapa
              </Badge>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
