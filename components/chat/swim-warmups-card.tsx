"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Flame,
  HelpCircle,
  Link2,
  Loader2,
  Ruler,
  Save,
  Snowflake,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ZoneBadge } from "@/components/domain/zone-badge";
import {
  saveWarmupsToLibrary,
  resolveBlockIdForWorkout,
} from "@/app/(app)/library/warmup-save-actions";
import { asZoneCode } from "@/lib/workouts/codigos";
import { registrarDecisionDelCopiloto } from "@/app/(app)/retroalimentacion-actions";

/* -------------------------------------------------------------------------- */
/* Types (shape devuelto por propose_swim_warmups)                            */
/* -------------------------------------------------------------------------- */

export interface SwimWarmupProposalData {
  id: string;
  variantLabel: string;
  name: string;
  text: string;
  totalVolumeM: number | null;
  rationale: string | null;
  warnings: string[];
}

export interface SwimWarmupsCardData {
  kind: "warmup" | "cooldown";
  status: "ok" | "faltan_metros";
  /** Solo si faltan metros: la pregunta que el agente le hace al coach. */
  question: string | null;
  metersM: number | null;
  mainZone: string | null;
  mainVolumeM: number | null;
  /** `workouts.id` al que asociar la pieza elegida (null si se pegó el entreno). */
  attachToWorkoutId: number | null;
  proposals: SwimWarmupProposalData[];
  warnings: string[];
}

const KIND_LABEL: Record<SwimWarmupsCardData["kind"], string> = {
  warmup: "Calentamientos",
  cooldown: "Vueltas a la calma",
};

const KIND_SINGULAR: Record<SwimWarmupsCardData["kind"], string> = {
  warmup: "calentamiento",
  cooldown: "vuelta a la calma",
};

/* -------------------------------------------------------------------------- */
/* Component                                                                   */
/* -------------------------------------------------------------------------- */

type SaveState = "idle" | "saving" | "saved" | "error";

export function SwimWarmupsCard({ data }: { data: SwimWarmupsCardData }) {
  const router = useRouter();
  const isWarmup = data.kind === "warmup";
  const Icon = isWarmup ? Flame : Snowflake;

  // Selección: por defecto TODAS marcadas (el coach descarta lo que no quiera);
  // la que se ASOCIA al bloque es la primera seleccionada, y se puede cambiar.
  const [selected, setSelected] = React.useState<Set<string>>(
    () => new Set(data.proposals.map((p) => p.id)),
  );
  const [defaultId, setDefaultId] = React.useState<string | null>(
    data.proposals[0]?.id ?? null,
  );
  const [state, setState] = React.useState<SaveState>("idle");
  const [savedCount, setSavedCount] = React.useState(0);
  const [attached, setAttached] = React.useState<number | null>(null);

  // ── Faltan metros: no hay nada que guardar, solo la pregunta ───────────────
  if (data.status === "faltan_metros") {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <Icon aria-hidden className="size-3.5" />
          {KIND_LABEL[data.kind]}
        </span>
        <p className="inline-flex items-start gap-2 rounded border border-border/60 bg-muted/40 px-2.5 py-2 text-sm text-foreground">
          <HelpCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>
            {data.question ??
              `¿De cuántos metros quieres ${KIND_SINGULAR[data.kind]}?`}
          </span>
        </p>
        <p className="text-[10px] text-muted-foreground">
          No propongo metros por mi cuenta: dime los que quieres y los respeto
          exactos.
        </p>
      </div>
    );
  }

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      // La asociada tiene que estar entre las seleccionadas.
      if (!next.has(id) && defaultId === id) {
        setDefaultId([...next][0] ?? null);
      }
      return next;
    });
  };

  const chosen = data.proposals.filter((p) => selected.has(p.id));
  const canAttach = data.attachToWorkoutId != null;

  const handleSave = async () => {
    if (chosen.length === 0) return;
    setState("saving");
    try {
      // La asociación vive en `workout_blocks`; la tool referencia el entreno
      // por `workouts.id`. Se traduce aquí (una llamada, solo si hay que asociar).
      let blockId: number | null = null;
      if (canAttach) {
        const res = await resolveBlockIdForWorkout(data.attachToWorkoutId!);
        if (res.ok && res.data) {
          blockId = res.data.block_id;
        } else {
          // La asociación al bloque ha fallado: avisamos claramente y
          // ABORTAMOS — no guardamos en silencio como si hubiera quedado ligado.
          setState("error");
          toast.error(
            res.ok
              ? "No se pudo resolver el bloque del entreno."
              : (res.error ?? "No se pudo resolver el bloque del entreno."),
            { description: "El calentamiento NO se ha guardado ni asociado." },
          );
          return;
        }
      }

      // El orden importa: la pieza que se asocia va PRIMERO para que
      // `attach_index: 0` la señale sin ambigüedad.
      const ordered = [
        ...chosen.filter((p) => p.id === defaultId),
        ...chosen.filter((p) => p.id !== defaultId),
      ];

      const res = await saveWarmupsToLibrary({
        // Esta card la pinta `propose_swim_warmups`: siempre es natación, y por
        // eso su cantidad son METROS. La disciplina se declara igualmente —
        // la action no tiene default, a propósito.
        discipline_code: "natacion",
        kind: data.kind,
        attach_to_block_id: blockId,
        attach_index: 0,
        proposals: ordered.map((p) => ({
          name: p.name,
          text: p.text,
          total_amount: p.totalVolumeM ?? undefined,
          rationale: p.rationale ?? undefined,
        })),
      });

      if (res.ok && res.data) {
        setState("saved");
        setSavedCount(res.data.saved.length);
        // Retroalimentación (fase 1): cuáles eligió de las propuestas. En segundo plano.
        void registrarDecisionDelCopiloto({
          punto: "copiloto_calentamientos",
          disciplina: "natacion",
          desenlace: "aceptada",
          tarea: data.kind,
          propuesto: {
            zona_principal: data.mainZone,
            metros: data.metersM,
            opciones: data.proposals.map((p) => ({ id: p.id, variante: p.variantLabel, texto: p.text })),
          },
          guardado: { elegidas: ordered.map((p) => p.id), asociada: res.data.attached_block_id ?? null },
        }).catch(() => {});
        setAttached(res.data.attached_block_id);
        if (res.data.attach_warning) toast.warning(res.data.attach_warning);
        toast.success(
          res.data.attached_block_id
            ? `${res.data.saved.length} guardad${
                res.data.saved.length === 1 ? "a" : "as"
              } · asociada al bloque #${res.data.attached_block_id}`
            : `${res.data.saved.length} guardad${
                res.data.saved.length === 1 ? "a" : "as"
              } en la biblioteca`,
          {
            description: "Natación · plantillas",
            duration: 8000,
            action: res.data.attached_block_id
              ? {
                  label: "Ver bloque",
                  onClick: () =>
                    router.push(`/library/blocks/${res.data!.attached_block_id}`),
                }
              : undefined,
          },
        );
      } else {
        setState("error");
        toast.error(res.ok ? "No se ha podido guardar." : res.error);
      }
    } catch {
      setState("error");
      toast.error("No se ha podido guardar. Inténtalo de nuevo.");
    }
  };

  const busy = state === "saving";

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border border-l-[3px] border-l-discipline-natacion bg-card p-3 text-card-foreground">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <Icon aria-hidden className="size-3.5" />
          {KIND_LABEL[data.kind]} propuestos
        </span>
        <div className="flex items-center gap-2">
          {asZoneCode(data.mainZone) ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              para <ZoneBadge code={asZoneCode(data.mainZone)!} size="sm" />
            </span>
          ) : null}
          {data.metersM ? (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-foreground">
              <Ruler aria-hidden className="size-3 text-muted-foreground" />
              {data.metersM} m
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-[10px] text-muted-foreground">
        {data.metersM
          ? `Los ${data.metersM} m que pediste, en ${data.proposals.length} versiones distintas.`
          : `${data.proposals.length} versiones distintas.`}{" "}
        Marca las que quieras guardar
        {canAttach ? " y elige cuál queda asociada al bloque." : "."}
      </p>

      {/* Propuestas */}
      <div className="flex flex-col gap-1.5">
        {data.proposals.map((p) => {
          const isSelected = selected.has(p.id);
          return (
            <div
              key={p.id}
              className={
                "flex items-start gap-2 rounded border px-2 py-1.5 " +
                (isSelected
                  ? "border-discipline-natacion/40 bg-muted/40"
                  : "border-border/60 bg-transparent opacity-60")
              }
            >
              <Checkbox
                className="mt-1 size-3.5 shrink-0 accent-[var(--color-discipline-natacion,currentColor)]"
                checked={isSelected}
                onChange={() => toggle(p.id)}
                disabled={busy || state === "saved"}
                aria-label={`Guardar ${p.name}`}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {p.variantLabel}
                  </span>
                  {p.totalVolumeM ? (
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {p.totalVolumeM} m
                    </span>
                  ) : null}
                </div>
                <p className="whitespace-pre-wrap break-words font-mono text-[12px] leading-snug text-foreground">
                  {p.text}
                </p>
                {p.rationale ? (
                  <details className="group/why text-[11px]">
                    <summary className="touch-target flex cursor-pointer items-center gap-1 text-muted-foreground hover:text-foreground">
                      <ChevronDown
                        aria-hidden
                        className="size-3 transition-transform group-open/why:rotate-180"
                      />
                      Por qué
                    </summary>
                    <p className="pt-0.5 italic text-muted-foreground">{p.rationale}</p>
                  </details>
                ) : null}
                {p.warnings.length > 0 ? (
                  <div className="flex flex-col gap-0.5">
                    {p.warnings.map((w, i) => (
                      <p
                        key={i}
                        className="inline-flex items-start gap-1.5 text-[10px] text-amber-700 dark:text-amber-400"
                      >
                        <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
                        {w}
                      </p>
                    ))}
                  </div>
                ) : null}
                {canAttach && isSelected ? (
                  <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-muted-foreground">
                    <input
                      type="radio"
                      name={`swim-warmup-default-${data.attachToWorkoutId}`}
                      className="size-3 accent-[var(--color-discipline-natacion,currentColor)]"
                      checked={defaultId === p.id}
                      onChange={() => setDefaultId(p.id)}
                      disabled={busy || state === "saved"}
                    />
                    <Link2 aria-hidden className="size-3" />
                    Asociar esta al bloque como {KIND_SINGULAR[data.kind]} por defecto
                  </label>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Warnings globales */}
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

      {/* Acción */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
        {state === "saved" ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-discipline-natacion">
            <Check aria-hidden className="size-3.5" />
            {savedCount} guardad{savedCount === 1 ? "a" : "as"} en la biblioteca
            {attached ? ` · asociada al bloque #${attached}` : ""}
          </span>
        ) : (
          <>
            <p className="text-[10px] text-muted-foreground">
              Propuesta — revísala antes de guardarla.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSave}
              disabled={busy || chosen.length === 0}
            >
              {busy ? (
                <Loader2 aria-hidden className="animate-spin" />
              ) : (
                <Save aria-hidden />
              )}
              {busy
                ? "Guardando…"
                : state === "error"
                  ? "Reintentar"
                  : `Guardar ${chosen.length}${
                      canAttach && defaultId ? " y asociar" : ""
                    }`}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
