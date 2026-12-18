"use client";

/**
 * LA TARJETA DE UNA PROPUESTA DE ESCRITURA DEL COPILOTO (auditoría 13-dic, N1).
 *
 * `create_library_piece`, `create_library_session` y `edit_ladder` no escriben:
 * devuelven una propuesta (`lib/ai/library-write-propuesta.ts`). Esta tarjeta la
 * enseña y SOLO su botón la guarda (`guardarPropuestaDelCopiloto`). El modelo no
 * puede saltarse el clic.
 *
 * Enseña TODO lo que se va a guardar (auditoría ronda 2, R2-B1): también las
 * notas de la pieza, de la sesión y de cada segmento, que un texto inducido
 * por el atleta podría colar; y, en `edit_ladder`, que sustituye la escalera
 * de esa casilla.
 *
 * Dice la disciplina y el papel de la pieza con el vocabulario de la biblioteca
 * (`disciplineLabel`, `PIECE_KIND_LABELS`, `SEGMENT_KIND_LABELS`). «Descartar»
 * la pliega sin escribir nada en la biblioteca (el copiloto no se entera; las
 * tarjetas del chat no tienen canal de vuelta al modelo), pero deja el
 * descarte en la retroalimentación (`registrarDecisionDelCopiloto`) y enseña
 * los botones opcionales del motivo (`MotivoDelDescarte`).
 */

import * as React from "react";
import { Check, Loader2, Save, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  coordenadaDeEscalera,
  leerSalidaDePropuesta,
  type PropuestaDeEscritura,
} from "@/lib/ai/library-write-propuesta";
import { disciplineLabel } from "@/lib/format";
import { PIECE_KIND_LABELS, SEGMENT_KIND_LABELS } from "@/lib/library/piece-kinds";
import { guardarPropuestaDelCopiloto } from "@/app/(app)/library/copiloto-escritura-actions";
import { registrarDecisionDelCopiloto } from "@/app/(app)/retroalimentacion-actions";
import { MotivoDelDescarte } from "@/components/ia/motivo-del-descarte";

const TITULO: Record<PropuestaDeEscritura["accion"], string> = {
  create_library_piece: "Pieza propuesta",
  create_library_session: "Sesión propuesta",
  edit_ladder: "Escalera propuesta",
};

/** El papel de lo que se guarda, con las etiquetas de la biblioteca. */
function tipoDePieza(p: PropuestaDeEscritura): string {
  switch (p.accion) {
    case "create_library_piece":
      return PIECE_KIND_LABELS[p.datos.kind];
    case "create_library_session":
      return PIECE_KIND_LABELS.full_session;
    case "edit_ladder":
      return PIECE_KIND_LABELS.main_block;
  }
}

function nombre(p: PropuestaDeEscritura): string | null {
  return p.accion === "edit_ladder" ? null : p.datos.name;
}

/** Las notas de la pieza o de la sesión; vacías, nada. */
function notas(p: PropuestaDeEscritura): string | null {
  if (p.accion === "edit_ladder") return null;
  return p.datos.notes?.trim() || null;
}

function Notas({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-xs text-foreground">
      <span className="text-muted-foreground">{etiqueta}: </span>
      {texto}
    </p>
  );
}

export function LibraryWriteProposalCard({ output }: { output: unknown }) {
  const salida = leerSalidaDePropuesta(output);
  const [estado, setEstado] = React.useState<"listo" | "guardando" | "guardado" | "descartado">("listo");
  const [decisionId, setDecisionId] = React.useState<string | null>(null);
  if (!salida) return null;
  const { propuesta, resumen } = salida;

  function descartar() {
    setEstado("descartado");
    // Best-effort: sin registro la tarjeta se pliega igual, sin botones de motivo.
    void registrarDecisionDelCopiloto({
      punto: "copiloto_biblioteca",
      tarea: propuesta.accion,
      disciplina: propuesta.datos.discipline_code,
      propuesto: propuesta,
      desenlace: "descartada",
    })
      .then(setDecisionId)
      .catch(() => {});
  }

  async function guardar() {
    setEstado("guardando");
    try {
      const r = await guardarPropuestaDelCopiloto(propuesta);
      if (r.ok) {
        setEstado("guardado");
        toast.success("Guardado en la biblioteca");
      } else {
        setEstado("listo");
        toast.error(r.error);
      }
    } catch {
      setEstado("listo");
      toast.error("No se pudo guardar.");
    }
  }

  const cabecera = (
    <p className="text-xs font-medium text-muted-foreground" data-testid="propuesta-cabecera">
      {TITULO[propuesta.accion]} · {disciplineLabel(propuesta.datos.discipline_code)} · {tipoDePieza(propuesta)}
    </p>
  );

  if (estado === "descartado") {
    return (
      <div className="flex flex-col gap-1.5 rounded-md border bg-card px-3 py-2.5 text-sm" data-testid="propuesta-escritura">
        <div className="flex flex-col gap-1 opacity-70">
          {cabecera}
          {nombre(propuesta) ? <p className="font-medium text-foreground">{nombre(propuesta)}</p> : null}
          <p className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="propuesta-descartada">
            <X className="size-3.5" aria-hidden />
            Descartada
          </p>
        </div>
        <MotivoDelDescarte decisionId={decisionId} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card px-3 py-2.5 text-sm" data-testid="propuesta-escritura">
      {cabecera}
      {nombre(propuesta) ? <p className="font-medium text-foreground">{nombre(propuesta)}</p> : null}
      {propuesta.accion !== "create_library_session" ? (
        <code className="whitespace-pre-wrap break-words font-mono text-xs leading-snug text-foreground">{resumen}</code>
      ) : null}
      {notas(propuesta) ? <Notas etiqueta="Notas" texto={notas(propuesta)!} /> : null}
      {propuesta.accion === "create_library_session" ? (
        <ol className="flex flex-col gap-0.5 text-xs" data-testid="propuesta-segmentos">
          {propuesta.datos.segments.map((seg, i) => (
            <li key={i} className="flex flex-col">
              <span className="whitespace-pre-wrap break-words font-mono text-foreground">
                {i + 1}. {SEGMENT_KIND_LABELS[seg.segment_kind]}:{" "}
                {seg.workout_id != null ? `#${seg.workout_id}` : seg.custom_description?.trim() || "(vacío)"}
                {seg.duration_seconds != null ? ` · ${Math.round(seg.duration_seconds / 60)}'` : ""}
              </span>
              {seg.notes?.trim() ? <Notas etiqueta="Notas" texto={seg.notes.trim()} /> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {propuesta.accion === "edit_ladder" ? (
        <p className="text-xs font-medium text-amber-700 dark:text-amber-400" data-testid="propuesta-sustituye">
          Sustituye la escalera de {coordenadaDeEscalera(propuesta.datos)}.
        </p>
      ) : null}
      {propuesta.accion === "edit_ladder" ? (
        <ol className="flex flex-col gap-0.5 font-mono text-xs text-foreground">
          {propuesta.datos.peldanos.map((p) => (
            <li key={p.peldano} className="whitespace-pre-wrap break-words">
              P{p.peldano}: {p.text}
            </li>
          ))}
        </ol>
      ) : null}
      {estado === "guardado" ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Check className="size-3.5" aria-hidden />
          Guardado
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            className="min-h-11"
            onClick={guardar}
            disabled={estado === "guardando"}
          >
            {estado === "guardando" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Save className="size-3.5" aria-hidden />
            )}
            Guardar en la biblioteca
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11"
            onClick={descartar}
            disabled={estado === "guardando"}
          >
            <X className="size-3.5" aria-hidden />
            Descartar
          </Button>
        </div>
      )}
    </div>
  );
}
