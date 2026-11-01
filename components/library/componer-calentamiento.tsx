"use client";

/**
 * COMPONER EL CALENTAMIENTO EN VARIAS PARTES, DESDE DONDE SE DECIDE.
 *
 * Su encargo, literal: *«poder añadir un calentamiento de 10 min Z1, luego
 * técnica por ejemplo, y luego activaciones —como natación, por ejemplo— que
 * pueda tener varias cosas, y que luego esto sea compatible con los relojes»*.
 *
 * ── ESTO NO INVENTA LA COMPOSICIÓN: LA ALCANZA ──────────────────────────────
 * El modelo ya encadena (51 de las 99 piezas del catálogo tienen dos partes o
 * más, y alguna llega a cinco) y el editor de partes existe y funciona desde
 * hace tiempo — en `/library/piezas/[sessionId]`. Lo que faltaba era el camino
 * desde el bloque: la ficha ofrecía un desplegable de UN valor con una pieza
 * terminada, y por eso **350 de los 432 bloques con calentamiento (el 81%)
 * reciben una pieza de UNA sola parte**, mientras las piezas de cinco no
 * cuelgan de ningún sitio.
 *
 * La partición `preparation`/`activation` se hizo, en palabras de su migración,
 * «para recombinar». El bloque tenía un solo hueco, así que no se recombinó
 * nunca. Esto es ese hueco, abierto.
 *
 * ── POR QUÉ GUARDA UNA PIEZA NUEVA Y NO EDITA LA QUE HAY ────────────────────
 * Misma razón que la caja de escritura que había antes aquí: la pieza asociada
 * es COMPARTIDA — la rampa de 15' cuelga de 339 bloques. Componer sobre ella
 * cambiaría el calentamiento de los otros 338 sin que se vea. Así que aquí se
 * guarda una pieza NUEVA y se pone en ESTE entreno; la que había se queda
 * intacta y sigue en la lista. Se dice en pantalla antes de guardar.
 *
 * La pieza compartida sigue siendo editable a propósito desde su propia
 * pantalla, que es la que sabe a cuántos bloques afecta.
 *
 * ── LA RAYA ─────────────────────────────────────────────────────────────────
 * **Cada parte es su texto más su medida. Nunca un árbol parseado.** Es la raya
 * que dibujó la importación de TrainingPeaks, y es lo que hace que encadenar NO
 * rompa el escalado por nivel: el ajuste está escrito para N partes desde el
 * 2026-08-12 y aplica el ratio una vez al total. **Encadenar añade FILAS, no
 * ÁRBOLES** — y le da con qué trabajar: con una sola parte el ajuste solo puede
 * encoger; con varias puede además quitar, que es su mecanismo.
 *
 * ── REORDENAR CON BOTONES, NO ARRASTRANDO ───────────────────────────────────
 * Se respeta la decisión del editor que ya existe («con 2-5 series el arrastre
 * no aporta nada y sí quita accesibilidad»), en vez de darle la vuelta aquí en
 * silencio.
 */

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  Trash2,
  Watch,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDuration, formatVolume } from "@/lib/format";
import { saveWarmupsToLibrary } from "@/app/(app)/library/warmup-save-actions";
import {
  checkSeriesOrder,
  SWIM_ROLES,
  SWIM_ROLE_LABELS,
  type SwimRole,
} from "@/lib/library/piece-series-order";
import {
  estadoDeLaMedida,
  fraseDePartesQueTocan,
  frasesDelTotal,
  partesQueTocan,
  resumenDelReloj,
  type ParteDeCalentamiento,
} from "@/lib/library/composicion-calentamiento";
import type { WarmupMeasureUnit } from "@/lib/library/warmup-doctrine";
// Los fallos se pintan por la puerta única de `lib/errores`: el mensaje crudo
// de Supabase, de la base o de la IA llega en inglés y el entrenador no lo lee.
import { mensajeParaElCoach } from "@/lib/errores";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/** Una parte en el editor. `key` es de React, no de la base. */
export interface ParteEditable {
  key: string;
  texto: string;
  /** Lo que teclea: metros en natación, MINUTOS en bici y carrera. */
  cuanto: string;
  papel: SwimRole | null;
}

export interface ComponerCalentamientoProps {
  blockId: number;
  /** `true` = calentamiento; `false` = vuelta a la calma. */
  esCalentamiento: boolean;
  disciplineCode: string | null;
  measure: WarmupMeasureUnit;
  /** Las partes que hay puestas hoy, para partir de ahí y no de una hoja en blanco. */
  partesIniciales: ParteEditable[];
  piezaActualId: string | null;
  /**
   * La banda de tamaño de este peldaño, con su procedencia. `null` cuando no se
   * puede calcular (sin principal no hay contexto para juzgar nada) — y
   * entonces no se pinta, en vez de inventar un rango.
   */
  banda?: { min: number; objetivo: number; max: number } | null;
  /** `true` si la banda es la ABSOLUTA que él fijó, no un ratio del principal. */
  bandaEsAbsoluta?: boolean;
  /**
   * Tamaño de la pieza TAL CUAL vive en el catálogo, cuando las partes de
   * partida vienen YA ajustadas a este nivel. `null` = lo que se está editando
   * son sus números, sin tocar.
   *
   * POR QUÉ SE DICE: el panel parte de lo SERVIDO (que es lo que se ve arriba,
   * y sería raro que la caja abriera con otros números), pero si el ajuste bajó
   * la dosis, esos números los calculó la app, no los escribió él. Guardarlos
   * como pieza nueva los CONGELA. Un número derivado que se guarda como si
   * fuera suyo es exactamente lo que este panel viene a desterrar.
   */
  tamanoEnElCatalogo?: number | null;
  onCerrar: () => void;
}

/** Las tres disciplinas con motor de calentamiento. */
const DISCIPLINAS_CON_PIEZA = new Set(["natacion", "ciclismo", "carrera"]);

export function nuevaClaveDeParte(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `p-${Math.random().toString(36).slice(2)}`;
}

/**
 * Lo que teclea → lo que se guarda. En natación escribe METROS; en bici y
 * carrera escribe MINUTOS y la columna guarda SEGUNDOS. Meter minutos en la
 * columna de segundos (o al revés) no es cosmético: es el número con el que el
 * selector ordena las piezas candidatas y con el que el ajuste escala.
 */
export function medidaAGuardar(
  valor: string,
  measure: WarmupMeasureUnit,
): number | null {
  const n = Number(valor.trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return measure === "seconds" ? Math.round(n * 60) : Math.round(n);
}

/** Al revés, para poder partir de lo que ya hay puesto. */
export function medidaATeclear(
  amount: number | null,
  measure: WarmupMeasureUnit,
): string {
  if (amount == null || !(amount > 0)) return "";
  if (measure !== "seconds") return String(amount);
  const min = amount / 60;
  return Number.isInteger(min) ? String(min) : min.toFixed(1);
}

/**
 * SU PRIMERA LÍNEA como nombre de la pieza — con varias partes, la de la
 * PRIMERA. Es lo más parecido a un título que hay sin inventarse nada, y se
 * puede cambiar después en la pantalla de la pieza.
 */
export function nombreDeLaComposicion(
  partes: readonly ParteEditable[],
  esCalentamiento: boolean,
): string {
  const primera = partes
    .map((p) => p.texto.trim())
    .find((t) => t.length > 0);
  const base = (primera ?? "").split("\n")[0]!.slice(0, 110).trim();
  const respaldo = esCalentamiento ? "Calentamiento" : "Vuelta a la calma";
  if (!base) return respaldo;
  return partes.length > 1 ? `${base} +${partes.length - 1}`.slice(0, 120) : base;
}

/* -------------------------------------------------------------------------- */
/* El panel                                                                    */
/* -------------------------------------------------------------------------- */

export function ComponerCalentamiento({
  blockId,
  esCalentamiento,
  disciplineCode,
  measure,
  partesIniciales,
  piezaActualId,
  banda = null,
  bandaEsAbsoluta = false,
  tamanoEnElCatalogo = null,
  onCerrar,
}: ComponerCalentamientoProps) {
  const [partes, setPartes] = React.useState<ParteEditable[]>(
    partesIniciales.length > 0
      ? partesIniciales
      : [{ key: nuevaClaveDeParte(), texto: "", cuanto: "", papel: null }],
  );
  const [guardando, setGuardando] = React.useState(false);

  const unidad = measure === "meters" ? "m" : "min";
  const formatear = React.useCallback(
    (n: number) => (measure === "meters" ? formatVolume(n) : formatDuration(n)),
    [measure],
  );

  /**
   * La forma común: lo que entienden las cuentas puras. **Solo las partes
   * ESCRITAS.**
   *
   * Una fila recién añadida y todavía en blanco no es «una parte sin medida»:
   * es una parte sin escribir, y el guardado ya la bloquea con su propio
   * mensaje. Contarla como hueco de medida hacía que abrir el panel en un
   * bloque sin calentamiento saltara en amarillo antes de que él tecleara
   * nada — un aviso sobre un estado que no ha creado todavía.
   */
  const comoPartes: ParteDeCalentamiento[] = React.useMemo(
    () =>
      partes
        .filter((p) => p.texto.trim().length > 0)
        .map((p) => ({
          texto: p.texto,
          medida: medidaAGuardar(p.cuanto, measure),
          papel: p.papel,
        })),
    [partes, measure],
  );

  const medida = React.useMemo(() => estadoDeLaMedida(comoPartes), [comoPartes]);
  const avisosDeOrden = React.useMemo(
    () => checkSeriesOrder(partes.map((p) => ({ swimRole: p.papel }))),
    [partes],
  );
  const reloj = React.useMemo(() => resumenDelReloj(comoPartes), [comoPartes]);
  const ley = React.useMemo(
    () =>
      partesQueTocan(
        medida.estado === "sanas" ? medida.medido : null,
        measure,
        comoPartes.length,
      ),
    [medida, measure, comoPartes.length],
  );

  /** Escrita pero sin medida: ÉSE es el hueco que hay que decir. */
  function escritaSinMedida(p: ParteEditable): boolean {
    return (
      p.texto.trim().length > 0 && medidaAGuardar(p.cuanto, measure) == null
    );
  }

  const puedeGuardar =
    disciplineCode != null && DISCIPLINAS_CON_PIEZA.has(disciplineCode);
  const partesVacias = partes.filter((p) => !p.texto.trim()).length;
  const hayContenido = partesVacias === 0 && partes.length > 0;

  /**
   * ¿Ha cambiado algo respecto a lo que había puesto?
   *
   * Importa porque aquí guardar SIEMPRE crea una pieza nueva: abrir el panel y
   * pulsar Guardar sin tocar nada dejaría en la biblioteca una copia idéntica
   * de la que ya estaba y re-apuntaría el bloque a ella. Un botón que solo
   * puede duplicar por accidente es un botón que ya se sabe que no hace falta.
   * Misma postura que el editor de piezas, que apaga el suyo con «Sin cambios».
   */
  const sinCambios = React.useMemo(() => {
    if (partesIniciales.length !== partes.length) return false;
    return partes.every((p, i) => {
      const q = partesIniciales[i]!;
      return (
        p.texto.trim() === q.texto.trim() &&
        medidaAGuardar(p.cuanto, measure) === medidaAGuardar(q.cuanto, measure) &&
        p.papel === q.papel
      );
    });
  }, [partes, partesIniciales, measure]);

  /** Posiciones (1-based) señaladas por un aviso de orden, para marcar la fila. */
  const senaladas = new Set(avisosDeOrden.flatMap((a) => a.positions));

  function actualizar(key: string, patch: Partial<ParteEditable>) {
    setPartes((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }

  function mover(index: number, delta: number) {
    setPartes((prev) => {
      const next = prev.slice();
      const destino = index + delta;
      if (destino < 0 || destino >= next.length) return prev;
      [next[index], next[destino]] = [next[destino]!, next[index]!];
      return next;
    });
  }

  function anadirParte() {
    setPartes((prev) => [
      ...prev,
      { key: nuevaClaveDeParte(), texto: "", cuanto: "", papel: null },
    ]);
  }

  async function guardar() {
    if (!puedeGuardar || !hayContenido || guardando) return;
    setGuardando(true);
    try {
      const res = await saveWarmupsToLibrary({
        discipline_code: disciplineCode as "natacion" | "ciclismo" | "carrera",
        kind: esCalentamiento ? "warmup" : "cooldown",
        attach_to_block_id: blockId,
        attach_index: 0,
        proposals: [
          {
            name: nombreDeLaComposicion(partes, esCalentamiento),
            // `text` sigue siendo obligatorio en la action y es el respaldo de
            // los llamantes de una sola parte: aquí se manda la composición
            // entera para que quien lea solo ese campo no vea media pieza.
            text: partes
              .map((p) => p.texto.trim())
              .filter((t) => t.length > 0)
              .join("\n"),
            series: partes.map((p) => ({
              text: p.texto.trim(),
              amount: medidaAGuardar(p.cuanto, measure),
              swim_role: p.papel,
            })),
          },
        ],
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data?.attach_warning) toast.warning(res.data.attach_warning);
      else
        toast.success(
          partes.length === 1
            ? "Guardado y puesto en este entreno"
            : `Guardado en ${partes.length} partes y puesto en este entreno`,
        );
      onCerrar();
    } catch (err) {
      toast.error(mensajeParaElCoach(err, "No se ha podido guardar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border bg-background p-2.5">
      {/* ── EL TOTAL, MIENTRAS COMPONE ────────────────────────────────────────
          Se ve el reparto real de ESTAS partes, no el de otra composición. Y
          el hueco de medida se DICE: un total al que le falta media medida no
          es el total. */}
      <div className="flex flex-col gap-1.5 rounded-md border border-dashed border-border bg-muted/20 px-2.5 py-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-foreground">
            {comoPartes.length} {comoPartes.length === 1 ? "parte" : "partes"}
          </span>
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              medida.estado === "sanas"
                ? "text-foreground"
                : "text-amber-700 dark:text-amber-500",
            )}
          >
            {frasesDelTotal(medida, formatear)}
          </span>
        </div>

        {/* El reparto por parte, en proporción real. Solo cuando TODAS están
            medidas: pintar barras con un hueco dentro dibujaría una mentira. */}
        {medida.estado === "sanas" && medida.medido > 0 ? (
          <div
            className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full"
            aria-hidden="true"
          >
            {comoPartes.map((p, i) => (
              <span
                key={i}
                className={cn(
                  "h-full rounded-full",
                  p.papel === "preset" ? "bg-amber-500/70" : "bg-foreground/35",
                )}
                style={{ width: `${((p.medida ?? 0) / medida.medido) * 100}%` }}
              />
            ))}
          </div>
        ) : null}

        {/* LA BANDA, CON SU PROCEDENCIA. Sin principal no hay banda y no se
            pinta: inventar un rango es peor que no enseñarlo. */}
        {banda ? (
          <p className="text-xs text-muted-foreground">
            {bandaEsAbsoluta ? "Tu banda" : "Banda para este peldaño"}:{" "}
            <span className="font-mono tabular-nums">
              {formatear(banda.min)} – {formatear(banda.max)}
            </span>
            {medida.estado === "sanas" ? (
              medida.medido < banda.min ? (
                <span className="text-amber-700 dark:text-amber-500">
                  {" "}
                  · te quedas corto
                </span>
              ) : medida.medido > banda.max ? (
                <span className="text-amber-700 dark:text-amber-500">
                  {" "}
                  · te pasas
                </span>
              ) : (
                <span> · estás dentro</span>
              )
            ) : null}
          </p>
        ) : null}

        {/* SU LEY, DICHA EN PANTALLA en vez de susurrada a un modelo. Es un
            DATO, no un veto: su reparto está genuinamente repartido. */}
        {ley ? (
          <p className="text-xs text-muted-foreground">
            {fraseDePartesQueTocan(ley)}{" "}
            {ley.llevas > ley.maximo || ley.llevas < ley.objetivo ? (
              <span>Puedes dejarlo así: es un dato, no un límite.</span>
            ) : null}
          </p>
        ) : null}
      </div>

      {/* ── AVISOS DE ORDEN — su doctrina medida. Avisa, nunca bloquea. ─────── */}
      {avisosDeOrden.length > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2"
        >
          {avisosDeOrden.map((a) => (
            <p
              key={a.code}
              className="flex items-start gap-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-400"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
              <span>
                {a.message}{" "}
                <span className="text-muted-foreground">
                  (partes {a.positions.join(", ")})
                </span>
              </span>
            </p>
          ))}
          <p className="pl-4.5 text-xs text-muted-foreground">
            Es un aviso, no un bloqueo: puedes guardarlo así.
          </p>
        </div>
      ) : null}

      {/* ── LAS PARTES ─────────────────────────────────────────────────────── */}
      <ol className="flex flex-col gap-2">
        {partes.map((p, i) => {
          const senalada = senaladas.has(i + 1);
          return (
            <li
              key={p.key}
              aria-label={`Parte ${i + 1}`}
              className={cn(
                "rounded-md border bg-card p-2",
                senalada ? "border-amber-500/50" : "border-border",
              )}
            >
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-xs font-semibold text-muted-foreground">
                  {i + 1}
                </span>

                {/* EL PAPEL SE VE SIEMPRE, INCLUSO CUANDO FALTA. «Ponle papel»
                    es un estado, no un hueco: son el 42,5% de las series de
                    hoy. Y `Técnica` —la palabra que él usó en el encargo—
                    existe, está etiquetada en su idioma y no se ha usado nunca:
                    aquí es donde se alcanza. */}
                <select
                  aria-label={`Papel de la parte ${i + 1}`}
                  value={p.papel ?? ""}
                  onChange={(e) =>
                    actualizar(p.key, {
                      papel: (e.target.value || null) as SwimRole | null,
                    })
                  }
                  className="pointer-coarse:min-h-11 h-7 rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Ponle papel</option>
                  {SWIM_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {SWIM_ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>

                <label className="touch-target ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={p.cuanto}
                    onChange={(e) => actualizar(p.key, { cuanto: e.target.value })}
                    placeholder={unidad}
                    aria-label={`Cuánto mide la parte ${i + 1}, en ${unidad}`}
                    className="h-7 w-16 rounded border bg-background px-2 text-right font-mono text-xs tabular-nums text-foreground"
                  />
                  {unidad}
                </label>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => mover(i, -1)}
                    disabled={i === 0}
                    aria-label={`Subir la parte ${i + 1}`}
                    className="touch-target rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowUp aria-hidden="true" className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => mover(i, 1)}
                    disabled={i === partes.length - 1}
                    aria-label={`Bajar la parte ${i + 1}`}
                    className="touch-target rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowDown aria-hidden="true" className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPartes((prev) => prev.filter((x) => x.key !== p.key))
                    }
                    disabled={partes.length <= 1}
                    aria-label={`Quitar la parte ${i + 1}`}
                    title={
                      partes.length <= 1
                        ? "Un calentamiento necesita al menos una parte"
                        : undefined
                    }
                    className="touch-target rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                  >
                    <Trash2 aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={p.texto}
                onChange={(e) => actualizar(p.key, { texto: e.target.value })}
                rows={2}
                spellCheck={false}
                aria-label={`Notación de la parte ${i + 1}`}
                placeholder={
                  measure === "meters"
                    ? "400 suave + 4x50 progresivos c/1'"
                    : "10' Z1"
                }
                className="min-h-14 w-full resize-y rounded border bg-background px-2 py-1.5 font-mono text-xs leading-relaxed text-foreground"
              />

              {/* La parte sin medida se nombra DONDE ESTÁ, no en un resumen al
                  final: es la que hay que rellenar. Solo si está ESCRITA — una
                  fila en blanco está sin escribir, no sin medir. */}
              {escritaSinMedida(p) ? (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-500">
                  Sin medida: para las cuentas de este entreno vale cero, y con
                  una parte sin medir el ajuste a este nivel no se puede hacer.
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={anadirParte}>
          <Plus aria-hidden="true" className="size-3.5" />
          Añadir parte
        </Button>
        <Button
          type="button"
          size="sm"
          className="ml-auto gap-1.5"
          onClick={() => void guardar()}
          disabled={guardando || !hayContenido || !puedeGuardar || sinCambios}
          title={
            !puedeGuardar
              ? "No consta la disciplina de este entreno, y la pieza iría a la biblioteca equivocada."
              : partesVacias > 0
                ? partesVacias === 1
                  ? "Hay una parte sin escribir."
                  : `Hay ${partesVacias} partes sin escribir.`
                : sinCambios
                  ? "No has cambiado nada: guardar dejaría una copia idéntica de la pieza que ya está puesta."
                  : undefined
          }
        >
          {guardando ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-3.5" aria-hidden="true" />
          )}
          {sinCambios && hayContenido ? "Sin cambios" : "Guardar y poner"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCerrar}
          disabled={guardando}
        >
          Cancelar
        </Button>
      </div>

      {/* UN BOTÓN APAGADO DICE POR QUÉ, Y LO DICE A LA VISTA. El `title` solo
          aparece al pasar por encima: quien no lo sepa ve un botón muerto. */}
      {!puedeGuardar ? (
        <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
          No consta la disciplina de este entreno, así que la pieza iría a la
          biblioteca equivocada. Por eso no se puede guardar desde aquí.
        </p>
      ) : partesVacias > 0 ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {partesVacias === 1
            ? "Hay una parte sin escribir: escríbela o quítala para poder guardar."
            : `Hay ${partesVacias} partes sin escribir: escríbelas o quítalas para poder guardar.`}
        </p>
      ) : null}

      {/* ── EL CAMINO AL RELOJ, MIENTRAS COMPONE ─────────────────────────────
          No un cartel el día de exportar: para entonces la decisión ya está
          tomada. Se publica por el mini-lenguaje de intervals.icu y por `.zwo`,
          que empujan a Garmin, COROS, Wahoo, Suunto y Zwift — y **ninguno de
          los dos tiene papeles**. */}
      <div className="flex items-start gap-1.5 rounded-md border border-dashed border-border bg-muted/10 px-2.5 py-2">
        <Watch
          aria-hidden="true"
          className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
        />
        <div className="flex min-w-0 flex-col gap-1 text-xs leading-relaxed text-muted-foreground">
          <p>
            El reloj recibirá{" "}
            <span className="text-foreground">
              {reloj.pasos} {reloj.pasos === 1 ? "paso" : "pasos"}
            </span>
            {reloj.pasos > 1 ? ", uno por parte," : ""} y{" "}
            <span className="text-foreground">tu texto entero</span>: la
            descripción viaja siempre.
          </p>
          {reloj.papelesQueSePierden.length > 0 ? (
            <p>
              {`Lo que no viaja son los papeles: ${reloj.papelesQueSePierden.join(" y ")} no ${
                reloj.papelesQueSePierden.length === 1 ? "existe" : "existen"
              } en ningún formato de reloj. Si los escribes dentro del texto («Técnica: 2x100/15"»), el atleta sí los lee.`}
            </p>
          ) : null}
          {reloj.conRepeticionesAnidadas.length > 0 ? (
            <p>
              {reloj.conRepeticionesAnidadas.length === 1
                ? `La parte ${reloj.conRepeticionesAnidadas[0]} lleva`
                : `Las partes ${reloj.conRepeticionesAnidadas.join(", ")} llevan`}{" "}
              repeticiones dentro de repeticiones: el mini-lenguaje no las
              admite y hay que desdoblarlas duplicando.
            </p>
          ) : null}
          <p>
            Los descansos cruzan como pasos sin objetivo — por eso no se les
            puede poner un ritmo.
          </p>
        </div>
      </div>

      {/* ── LO QUE VA A PASAR, ANTES DE QUE PASE ──────────────────────────── */}
      {tamanoEnElCatalogo != null ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Estas partes salen <span className="text-foreground">ya ajustadas</span>{" "}
          a este nivel; la pieza que hay en tu catálogo mide{" "}
          <span className="font-mono tabular-nums">
            {formatear(tamanoEnElCatalogo)}
          </span>
          . Si guardas, se guardan con estos números.
        </p>
      ) : null}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Se guarda como pieza nueva de{" "}
        {comoPartes.length === 1 ? "una parte" : `${comoPartes.length} partes`} y
        se pone en este entreno.{" "}
        {piezaActualId ? (
          <>
            La que hay ahora no se toca — se comparte con otros entrenos y se
            edita{" "}
            <Link
              href={`/library/piezas/${piezaActualId}`}
              className="underline underline-offset-2 hover:text-foreground"
            >
              en su propia pantalla
            </Link>
            . Para deshacerlo, vuelve a elegirla en la lista.
          </>
        ) : null}{" "}
        Tu texto se guarda tal cual: no se reescribe.
      </p>
    </div>
  );
}
