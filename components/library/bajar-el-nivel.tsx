"use client";

/**
 * «BAJAR N… A TODOS LOS NIVELES» — cada peldaño del nivel que se mira, llevado
 * a los otros nueve con la cadena de la rejilla derivada
 * (`generarNivelParaDiezNiveles`, `lib/library/generar-diez-niveles.ts`).
 *
 * Vista previa en una tabla densa (filas = niveles, columnas = sus peldaños;
 * en cada casilla lo que se escribiría, o por qué no: «tuyo», «máquina»,
 * «candado», «—»), «Escribir» y su «Deshacer». Nada se escribe sin pulsar, y
 * nada ocupado se pisa: solo se escriben los sitios vacíos.
 *
 * Sustituye a `AdaptToLevelsDialog` → `propagateFamily` (retirados el 16-oct),
 * que escribía la notación en blanco, pedía una regla de escalado de familia y
 * pisaba los 22 `unknown` de natación·Z4. Lo monta `cell-levels-screen.tsx`.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ESTADO_DE_NIVEL } from "@/components/periodization/diez-niveles-del-peldano";
import {
  deshacerNivelEnDiezAccion,
  generarNivelEnDiez,
  previsualizarNivelEnDiez,
} from "@/app/(app)/library/generar-diez-niveles-actions";
import type { NivelEnDiez } from "@/lib/library/generar-diez-niveles";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { cn } from "@/lib/utils";

export interface CoordenadaDeBajada {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
}

type Previa = { fase: "cargando" } | { fase: "lista"; data: NivelEnDiez } | { fase: "error"; mensaje: string };

export function BajarElNivel({
  coordenada,
  nivel,
  onCambio,
}: {
  coordenada: CoordenadaDeBajada;
  nivel: number;
  /** Se ha escrito (o deshecho): quien lo monta relee. */
  onCambio?: () => void;
}) {
  const [abierto, setAbierto] = React.useState(false);
  const etiqueta = `Bajar N${nivel} a todos los niveles`;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="pointer-coarse:min-h-11"
        onClick={() => setAbierto(true)}
      >
        {etiqueta}
      </Button>
      {abierto ? (
        <Sheet open onOpenChange={(v) => (v ? undefined : setAbierto(false))}>
          <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-3xl">
            <div className="flex flex-col gap-3 p-4">
              <div className="pr-10">
                <SheetTitle className="text-base">{etiqueta}</SheetTitle>
                <SheetDescription className="sr-only">
                  {coordenada.zona} · {coordenada.objetivo}
                </SheetDescription>
              </div>
              <Bajada coordenada={coordenada} nivel={nivel} onCerrar={() => setAbierto(false)} onCambio={onCambio} />
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );
}

function Bajada({
  coordenada,
  nivel,
  onCerrar,
  onCambio,
}: {
  coordenada: CoordenadaDeBajada;
  nivel: number;
  onCerrar: () => void;
  onCambio?: () => void;
}) {
  const [previa, setPrevia] = React.useState<Previa>({ fase: "cargando" });
  const [escribiendo, setEscribiendo] = React.useState(false);
  const entrada = React.useMemo(
    () => ({
      discipline_code: coordenada.disciplina,
      zone_code: coordenada.zona,
      objective_code: coordenada.objetivo,
      nivel,
    }),
    [coordenada.disciplina, coordenada.zona, coordenada.objetivo, nivel],
  );

  React.useEffect(() => {
    let vivo = true;
    previsualizarNivelEnDiez(entrada)
      .then((r) => {
        if (vivo) setPrevia(r.ok ? { fase: "lista", data: r.data } : { fase: "error", mensaje: r.error });
      })
      .catch(() => {
        if (vivo) setPrevia({ fase: "error", mensaje: "No he podido calcular los otros niveles." });
      });
    return () => {
      vivo = false;
    };
  }, [entrada]);

  const peldanos = previa.fase === "lista" ? previa.data.peldanos : [];
  const aEscribir = peldanos.reduce((n, p) => n + p.niveles.filter((x) => x.accion === "escribir").length, 0);
  const niveles = Array.from({ length: 10 }, (_, i) => 10 - i).filter((n) => n !== nivel);

  async function escribir() {
    setEscribiendo(true);
    try {
      const r = await generarNivelEnDiez(entrada);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const escritos = (r.data.deshacer?.pasos ?? []).reduce((n, p) => n + p.escritos.length, 0);
      const token = r.data.deshacer;
      // Su fila en «Últimos cambios»: deshacer la reclama, y un segundo clic no deshace dos veces.
      const cambioId = r.cambio_id ?? null;
      toast.success(`Escrito en ${escritos} sitio${escritos === 1 ? "" : "s"}.`, {
        duration: 20_000,
        action: token
          ? {
              label: "Deshacer",
              onClick: () => {
                void deshacerNivelEnDiezAccion(token, cambioId).then((d) => {
                  if (!d.ok) toast.error(d.error);
                  else toast.success("Deshecho.");
                  onCambio?.();
                });
              },
            }
          : undefined,
      });
      onCambio?.();
      onCerrar();
    } catch {
      toast.error("No se ha podido escribir.");
    } finally {
      setEscribiendo(false);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="bajar-el-nivel">
      {previa.fase === "cargando" ? (
        <div className="flex min-h-11 items-center" aria-busy="true">
          <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
        </div>
      ) : previa.fase === "error" ? (
        <p className="text-sm text-destructive" role="alert">
          {previa.mensaje}
        </p>
      ) : (
        <div className="max-h-[calc(100dvh-12rem)] overflow-auto overscroll-contain">
          <table className="w-full min-w-[40rem] border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 top-0 z-30 border-b bg-background px-2 py-1.5 text-left font-medium text-muted-foreground">
                  N
                </th>
                {peldanos.map((p) => (
                  <th
                    key={p.workout_id}
                    scope="col"
                    className="sticky top-0 z-20 border-b bg-background px-2 py-1.5 text-left font-medium tabular-nums text-muted-foreground"
                  >
                    #{p.variation_index}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {niveles.map((n) => (
                <tr key={n} data-nivel={n}>
                  <th scope="row" className="sticky left-0 z-10 border-b bg-background px-2 py-1 text-left align-top font-medium tabular-nums">
                    N{n}
                  </th>
                  {peldanos.map((p) => {
                    const x = p.niveles.find((y) => y.nivel === n);
                    const nuevo = x?.accion === "escribir";
                    return (
                      <td key={p.workout_id} className={cn("border-b px-2 py-1 align-top", nuevo && "bg-sky-500/5")}>
                        {x?.texto ? (
                          <span className={cn("block break-words font-mono leading-snug", !nuevo && "text-muted-foreground")}>
                            {x.texto}
                          </span>
                        ) : null}
                        {x && !nuevo ? (
                          <span className="text-[11px] text-muted-foreground">{ESTADO_DE_NIVEL[x.accion]}</span>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={onCerrar} disabled={escribiendo}>
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          className="pointer-coarse:min-h-11"
          onClick={() => void escribir()}
          disabled={escribiendo || aEscribir === 0}
        >
          {escribiendo ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {`Escribir en ${aEscribir} sitio${aEscribir === 1 ? "" : "s"}`}
        </Button>
      </div>
    </div>
  );
}
