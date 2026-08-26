"use client";

/**
 * PINCHAR UNA CASILLA EN BLANCO DENTRO DEL MODO. Un clic, DOS respuestas — y
 * ninguna de las dos es tragárselo.
 *
 * ── POR QUÉ NO SE PUEDE ENCADENAR UN BLANCO ─────────────────────────────────
 * Una progresión guarda COSAS (`workouts.id`), no posiciones: la rejilla se
 * construye al vuelo desde la semilla y los parámetros de doctrina, así que un
 * `(fila, col)` guardado apunta a otro sitio en cuanto cambia el peldaño 1. Un
 * hueco no tiene `workouts.id`, y una propuesta de la rejilla tampoco.
 *
 * Pero el clic **no se ignora en silencio** — eso sería un botón que no
 * funciona. Y hay algo que cambia la respuesta: **una casilla en blanco lo está
 * por DOS motivos distintos y no se contestan igual**.
 *
 *  1 · HUECO DE GEOMETRÍA. Ahí no cabe ninguna forma de la rejilla. La respuesta
 *      es «escríbelo y entra en la progresión».
 *
 *  2 · RETIRADA POR REPETIDA. La rejilla la quitó porque se pintaba EXACTAMENTE
 *      igual que otra de su columna, y **ya sabe dónde está la que se queda**
 *      (`MotivoDeHueco.mismaQue`). Ofrecer «escribir» aquí sería ofrecerle
 *      DUPLICAR un peldaño que ya tiene. Así que se ofrece encadenar la gemela.
 *
 *      Y hay un tercer caso dentro de éste que no se puede callar: la fila que
 *      «se queda» puede ser también una simple PROPUESTA, sin peldaño guardado
 *      (`colapsarCasillasRepetidas` elige la de continuidad más cercana cuando
 *      ninguna de las dos tiene entreno suyo). Entonces no hay nada que
 *      encadenar, y se dice — no se ofrece un botón que no puede funcionar.
 *
 * ── ESCRIBIR NO PASA POR `upsertCatalogCell` ────────────────────────────────
 * Esa acción **pisa el `variation_index = 1`** del nivel, marca `level_locked` y
 * puede propagar a la familia entera: escribir un hueco por ahí le machacaría el
 * peldaño 1. Se entra por `escribirPeldanoParaProgresion`, que solo INSERTA un
 * peldaño nuevo. Y se dice antes de hacerlo.
 */

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NotationInput } from "@/components/library/notation-input";
import type { NotationDisciplineCode } from "@/components/library/notation-input";
import { escribirPeldanoParaProgresion } from "@/app/(app)/library/progresiones-actions";
import { PROCEDENCIA_TOPE_ESPINA } from "@/lib/library/crecer-rejilla";
import type { EslabonEnConstruccion } from "@/lib/library/progresiones-de-celda";

/** Lo que la rejilla sabe de la casilla en blanco que él acaba de pinchar. */
export interface BlancoPinchado {
  /**
   * · `geometria` — ahí no cabe ninguna forma.
   * · `repetida`  — se pintaba igual que otra de su columna y la rejilla la quitó.
   * · `propuesta` — la rejilla propone forma, pero no está guardada.
   */
  clase: "geometria" | "repetida" | "propuesta";
  fila: number;
  col: number;
  /** El motivo tal como lo redacta la rejilla. `null` si no lo trae. */
  motivo: string | null;
  /** Solo en `repetida`: qué fila se queda con la casilla y qué escribe allí. */
  mismaQue: { fila: number; notacion: string } | null;
  /** Solo en `repetida`: la gemela, si de verdad hay un peldaño guardado en ella. */
  gemela: EslabonEnConstruccion | null;
  /** La notación que la rejilla propondría aquí. Vacía en un hueco de geometría. */
  propuesta: string;
  /** Cuántos peldaños más caben en este nivel. 0 = no cabe ninguno. */
  plazasLibres: number;
  /** Cuántos peldaños tiene hoy este nivel. Para poder decir el número. */
  peldanosActuales: number;
  nivel: number;
  /** El entreno del que parte la rejilla de este nivel. Es la puerta de escritura. */
  workoutIdSemilla: number;
  /** Qué posición ocuparía en la cadena si entrara. */
  posicionEnLaCadena: number;
}

export interface ProgresionBlancoDialogProps {
  blanco: BlancoPinchado;
  disciplina: NotationDisciplineCode;
  onCerrar: () => void;
  /** Encadenar un peldaño que ya existe (la gemela, o el recién escrito). */
  onEncadenar: (e: EslabonEnConstruccion) => void;
  /** Se ha escrito un peldaño nuevo: la rejilla y la lista tienen que releer. */
  onEscrito: () => void;
}

export function ProgresionBlancoDialog({
  blanco,
  disciplina,
  onCerrar,
  onEncadenar,
  onEscrito,
}: ProgresionBlancoDialogProps) {
  const [escribiendo, setEscribiendo] = React.useState(false);
  const [texto, setTexto] = React.useState(blanco.propuesta);
  const [guardando, setGuardando] = React.useState(false);

  const laGemelaSirve = blanco.clase === "repetida" && blanco.gemela !== null;

  async function escribir() {
    const limpio = texto.trim();
    if (!limpio) {
      toast.error("Escribe el entreno.");
      return;
    }
    setGuardando(true);
    const res = await escribirPeldanoParaProgresion({
      workout_id: blanco.workoutIdSemilla,
      texto: limpio,
    });
    setGuardando(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Peldaño ${res.data.variation_index} escrito en N${res.data.nivel}`);
    onEncadenar({
      workoutId: res.data.workout_id,
      nivel: res.data.nivel,
      texto: res.data.texto,
      volumen: res.data.volumen,
    });
    onEscrito();
    onCerrar();
  }

  return (
    <Dialog open onOpenChange={(abierto) => (!abierto ? onCerrar() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{titulo(blanco)}</DialogTitle>
          <DialogDescription>{resumen(blanco)}</DialogDescription>
        </DialogHeader>

        <div className="-mt-1 space-y-1.5 text-left text-sm text-muted-foreground">
          {blanco.clase === "repetida" && blanco.mismaQue ? (
            <>
              <code className="block break-words rounded bg-muted px-2 py-1 font-mono text-xs text-foreground">
                {blanco.mismaQue.notacion}
              </code>
              {laGemelaSirve ? (
                <p>Escribir aquí sería duplicar un peldaño que ya tienes. Encadena esa.</p>
              ) : (
                <p>
                  Pero{" "}
                  <strong className="font-medium text-foreground">
                    la de la fila {blanco.mismaQue.fila} tampoco está escrita
                  </strong>
                  : la rejilla la propone y no hay ningún entreno tuyo ahí, así que no hay
                  nada que encadenar todavía.
                </p>
              )}
            </>
          ) : blanco.clase === "propuesta" ? (
            <p className="text-xs">
              Una progresión guarda entrenos, no posiciones de la rejilla: la rejilla se
              recalcula y una posición guardada acabaría apuntando a otro sitio.
            </p>
          ) : blanco.motivo ? (
            <p className="text-xs">Por qué la rejilla no propuso nada: {blanco.motivo}.</p>
          ) : null}
        </div>

        {escribiendo ? (
          <div className="space-y-2">
            <NotationInput
              value={texto}
              onChange={setTexto}
              disciplineCode={disciplina}
              rows={3}
              ariaLabel={`Entreno nuevo de N${blanco.nivel}`}
            />
            {/* ── QUÉ VA A PASAR, ANTES DE QUE PASE ─────────────────────────
                Y las dos cosas que importan de verdad: que NO se pisa nada, y
                que la rejilla puede colocarlo en otra casilla. */}
            <div className="rounded-md border bg-muted/30 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">
                Se añade el peldaño {blanco.peldanosActuales + 1} a N{blanco.nivel}.
              </p>
              <p className="mt-0.5">
                No cambia ninguno de los {blanco.peldanosActuales} que ya tienes, no toca los
                otros niveles y no baja a ningún sitio. Para deshacerlo, se borra desde la
                ficha de N{blanco.nivel}.
              </p>
              <p className="mt-0.5">
                La rejilla lo colocará donde de verdad caiga por su volumen y su descanso, que
                puede no ser esta casilla. En la progresión entra igual.
              </p>
            </div>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={onCerrar} disabled={guardando}>
            Saltar
          </Button>

          <div className="flex flex-wrap gap-2">
            {laGemelaSirve && !escribiendo ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onEncadenar(blanco.gemela!);
                  onCerrar();
                }}
              >
                Encadenar la de la fila {blanco.mismaQue!.fila}
              </Button>
            ) : null}

            {blanco.plazasLibres === 0 ? (
              <p className="max-w-xs text-xs text-muted-foreground">
                No se puede escribir aquí: N{blanco.nivel} ya tiene sus{" "}
                {blanco.peldanosActuales} peldaños. {PROCEDENCIA_TOPE_ESPINA}.
              </p>
            ) : escribiendo ? (
              <Button type="button" size="sm" onClick={() => void escribir()} disabled={guardando}>
                {guardando ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                {guardando ? "Escribiendo…" : "Sí, escribirlo y encadenarlo"}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant={laGemelaSirve ? "outline" : "default"}
                onClick={() => setEscribiendo(true)}
              >
                Escribir
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function titulo(blanco: BlancoPinchado): string {
  if (blanco.clase === "repetida" && blanco.mismaQue) {
    return `Esto ya está en la fila ${blanco.mismaQue.fila}`;
  }
  if (blanco.clase === "propuesta") return "Esto todavía no está guardado";
  return "Aquí no hay nada escrito todavía";
}

/** La frase de una línea. Lo largo va debajo, fuera de la descripción. */
function resumen(blanco: BlancoPinchado): string {
  if (blanco.clase === "repetida" && blanco.mismaQue) {
    return `La rejilla la retiró porque se pintaba exactamente igual que la de la fila ${blanco.mismaQue.fila} de esta misma columna.`;
  }
  if (blanco.clase === "propuesta") {
    return "Esto lo propone la rejilla; guárdalo para poder encadenarlo.";
  }
  return `Escríbelo y entra en la progresión como paso ${blanco.posicionEnLaCadena}.`;
}
