"use client";

/**
 * VariosEntrenos — lo que enseña la ventana «Meter un entreno» cuando ha
 * pegado más de uno (fase 5, 20-dic): una fila por entreno con dónde va, sus
 * piezas y qué hace (Nuevo / Sustituye / Duplicado / Por revisar). Él marca
 * los que se guardan (lo nuevo y lo que sustituye, marcado de entrada) y
 * «Guardar N» los escribe por la misma regla que uno suelto, con UN «Deshacer»
 * para todo el lote (también en «Últimos cambios»). Lo «por revisar» se abre
 * uno a uno en la ventana.
 *
 * La monta `ventana-de-entreno.tsx`. El plan es `planearVariosEntrenos`; el
 * guardado, `escribirVariosEntrenos`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { planearVariosEntrenos, type EntrenoPlaneado } from "@/app/(app)/library/ventana-entreno-actions";
import { deshacerEscribirVarios, escribirVariosEntrenos } from "@/app/(app)/library/escribir-entreno-actions";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import { ETIQUETA_QUE_HACE, type QueHace } from "@/lib/library/ventana-entreno/varios";
import type { DisciplineCode } from "@/lib/workouts/parser";

const TONO: Record<QueHace, string> = {
  nuevo: "bg-primary/10 text-primary",
  sustituye: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  duplicado: "bg-muted text-muted-foreground",
  por_revisar: "bg-destructive/10 text-destructive",
};

const seGuarda = (q: QueHace) => q === "nuevo" || q === "sustituye";

type Plan = { texto: string; data: EntrenoPlaneado[] | null; error: string | null };

export function VariosEntrenos({
  texto,
  disciplina,
  onAbrirUno,
  onGuardado,
  onLlevarAlImportador,
}: {
  texto: string;
  disciplina: DisciplineCode | null;
  /** Abre ese entreno solo en la ventana, para revisarlo. */
  onAbrirUno: (texto: string) => void;
  onGuardado: () => void;
  onLlevarAlImportador: () => void;
}) {
  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [marcados, setMarcados] = React.useState<Record<number, boolean>>({});
  const [guardando, setGuardando] = React.useState(false);

  React.useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      planearVariosEntrenos({ texto, disciplina })
        .then((r) => vivo && setPlan({ texto, data: r.ok ? r.data : null, error: r.ok ? null : r.error }))
        .catch(() => vivo && setPlan({ texto, data: null, error: "No he podido leer lo pegado." }));
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [texto, disciplina]);

  const vigente = plan?.texto === texto ? plan : null;
  const filas = vigente?.data ?? [];
  const marcado = (e: EntrenoPlaneado) => seGuarda(e.plan.que) && (marcados[e.indice] ?? true);
  const elegidos = filas.filter(marcado);

  async function guardar() {
    setGuardando(true);
    try {
      const r = await escribirVariosEntrenos(
        elegidos.map((e) => ({
          discipline_code: e.disciplina!,
          zone_code: e.zona!,
          objective_code: e.objetivo!,
          level_n: e.nivel!,
          destino: e.plan.destino ?? "nuevo",
          texto: e.principal!,
          origen: "pegado" as const,
          piezas: {
            ...(e.calentamiento.length > 0 ? { calentamiento: e.calentamiento } : {}),
            ...(e.vuelta.length > 0 ? { vuelta: e.vuelta } : {}),
          },
        })),
      );
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const n = r.data!.escritos.length;
      const token = r.data!.deshacer;
      // Su fila en «Últimos cambios»: deshacer la reclama, y un segundo clic no deshace dos veces.
      const cambioId = r.data!.cambio_id;
      toast.success(`Guardados ${n} entreno${n === 1 ? "" : "s"}.`, {
        duration: 20_000,
        action: {
          label: "Deshacer",
          onClick: () => {
            void deshacerEscribirVarios(token, cambioId).then((d) => {
              if (!d.ok) toast.error(d.error);
              else if (d.data.aviso) toast.warning(d.data.aviso, { duration: 12_000 });
              else toast.success("Deshecho: el lote entero.");
              onGuardado();
            });
          },
        },
      });
      onGuardado();
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5" data-testid="varios-entrenos">
      <p className="text-sm font-medium">Has pegado {filas.length || "varios"} entrenos: así cae cada uno.</p>
      {!vigente ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Leyendo…
        </p>
      ) : vigente.error ? (
        <p role="alert" className="text-sm text-destructive">
          {vigente.error}
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-background">
          {filas.map((e) => (
            <li key={e.indice} className="flex items-start gap-3 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-5"
                aria-label={`Guardar el ${e.indice + 1}.º`}
                checked={marcado(e)}
                disabled={!seGuarda(e.plan.que) || guardando}
                onChange={(ev) => setMarcados((m) => ({ ...m, [e.indice]: ev.target.checked }))}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{e.titulo ?? `Entreno ${e.indice + 1}`}</span>
                  <span className={cn("rounded px-1.5 text-xs", TONO[e.plan.que])}>{ETIQUETA_QUE_HACE[e.plan.que]}</span>
                </div>
                <code className="block break-words font-mono text-xs">{e.principal ?? e.texto}</code>
                <span className="text-xs text-muted-foreground">
                  {[
                    e.zona,
                    e.objetivo ? (SCAFFOLD_OBJECTIVES.find((o) => o.code === e.objetivo)?.name ?? e.objetivo) : null,
                    e.nivel ? `N${e.nivel}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  {e.calentamiento.length + e.vuelta.length > 0
                    ? ` · piezas: ${[e.calentamiento.length > 0 ? "calentamiento" : null, e.vuelta.length > 0 ? "vuelta a la calma" : null]
                        .filter(Boolean)
                        .join(" y ")}`
                    : ""}
                  {` · ${e.plan.motivo}`}
                </span>
              </div>
              <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0" onClick={() => onAbrirUno(e.texto)}>
                Abrir
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onLlevarAlImportador}>
          Al importador de la cuadrícula
        </Button>
        <Button type="button" className="min-h-11" disabled={guardando || elegidos.length === 0} onClick={() => void guardar()}>
          {guardando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {`Guardar ${elegidos.length}`}
        </Button>
      </div>
    </div>
  );
}
