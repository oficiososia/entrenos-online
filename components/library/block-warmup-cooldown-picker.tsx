"use client";

/**
 * LA ZONA DE CALENTAMIENTO Y VUELTA A LA CALMA — un sitio donde TRABAJAR.
 *
 * Antes esto era un panel de estado: dos desplegables, cada uno con un lápiz y
 * un aspa, y debajo una consola con tres pestañas. Seis controles permanentes
 * para hacer una cosa —poner o cambiar el calentamiento— y ninguno para lo que
 * él pidió el 2026-08-18: **poder poner las descripciones también**, es decir
 * escribir el calentamiento con sus palabras en vez de elegirlo de una lista.
 *
 * Ahora cada acto tiene DOS controles y una caja de escritura que solo aparece
 * cuando se usa:
 *
 *   [Sin calentamiento ▾]  [Escribir]        ← lo permanente
 *   ┌ al pulsar Escribir ──────────────────┐
 *   │ (su texto, tal cual)                 │
 *   │ Cuánto mide: [1300] m   [Guardar]    │
 *   └──────────────────────────────────────┘
 *
 * ── DÓNDE ATERRIZA LO QUE ESCRIBE, Y POR QUÉ NO MACHACA NADA ────────────────
 * El texto va a `session_segments.custom_description` a través de
 * `saveWarmupsToLibrary`, que lo escribe VERBATIM: esa action no llama a ningún
 * parser, y `session_segments` no tiene columna `structure`, así que no hay nada
 * derivado del texto que un guardado pueda pisar. Es lo contrario del camino de
 * la hoja del catálogo (`upsertCellCore` → `parseCell` → `writeBaseVariation`),
 * que sí re-parsea la notación y reescribe `structure` encima — el camino de las
 * minas conocidas.
 *
 * ── Y POR QUÉ SIEMPRE CREA PIEZA NUEVA ──────────────────────────────────────
 * La pieza asociada es COMPARTIDA: la rampa de bici/carrera cuelga de 340
 * bloques. Editarla desde aquí cambiaría el calentamiento de los otros 339 sin
 * que se vea. Así que escribir aquí GUARDA UNA PIEZA NUEVA y la asocia a ESTE
 * entreno; la que había se queda intacta y disponible para todos los demás. Se
 * dice en pantalla antes de guardar, no después.
 *
 * La pieza compartida sigue siendo editable a propósito desde su propia pantalla
 * (`/library/piezas/[sessionId]`), que es la que sabe a cuántos bloques afecta.
 */

import * as React from "react";
import Link from "next/link";
import {
  Check,
  Flame,
  Loader2,
  Pencil,
  PenLine,
  Snowflake,
} from "lucide-react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";
import { saveWarmupsToLibrary } from "@/app/(app)/library/warmup-save-actions";
import { formatDuration, formatVolume } from "@/lib/format";
import { AVISO_ENCAJE_LABELS, type AvisoEncaje } from "@/lib/library/warmup-picker";

export interface WarmupCooldownOption {
  id: string;
  name: string;
  discipline_code: string;
  total_duration_estimate_s: number | null;
  /**
   * `preparation` | `activation` | `warmup` (legacy, pre-20260805190000) —
   * los tres comparten el hueco `default_warmup_session_id` del bloque, así que
   * la etiqueta es lo único que distingue los dos actos en la lista.
   */
  piece_kind?: string | null;
  /** Tamaño total de la pieza (metros o segundos según disciplina). */
  total_amount?: number | null;
  /** Nº de series de la pieza — su mecanismo del tamaño. */
  n_series?: number | null;
  /**
   * Avisos de encaje con ESTE bloque (`lib/library/warmup-picker.ts`): tamaño y
   * regla de zona. Vacío = le pega. La lista ya llega ORDENADA por cercanía al
   * tamaño que pide el peldaño.
   */
  avisos?: AvisoEncaje[];
}

/**
 * Metraje/duración que se SIRVE realmente para este bloque, tras el escalado
 * al tamaño del principal (`lib/library/warmup-cooldown-resolver.ts`) — vs.
 * `original`, el de la pieza tal cual vive en el catálogo (la misma para los
 * 10 niveles de la familia). Solo lo pasa el caller cuando el escalado tuvo
 * efecto real; `undefined`/`null` = no mostrar nota (sin cambio, o forma no
 * soportada — p.ej. la pieza referencia un workout con su propia estructura).
 */
export interface ScaledWarmupPreview {
  original: number;
  scaled: number;
  measure: "meters" | "seconds";
}

/**
 * Los dos actos del calentamiento comparten el mismo hueco del bloque, así que
 * esta etiqueta es lo único que los distingue en la lista. `warmup` es el valor
 * legacy (pre-20260805190000) y se queda sin etiqueta a propósito.
 */
const PIECE_KIND_LABEL: Record<string, string> = {
  preparation: "Preparación",
  activation: "Activación",
};

/**
 * Una SERIE del calentamiento por defecto, tal como se sirve para este bloque.
 * Un calentamiento del entrenador puede tener varias (su 23-12-2025 son cuatro
 * series, 2.000 m); hasta 2026-08-12 el panel solo enseñaba el nombre de la
 * pieza y el contenido no se veía en ninguna parte de esta pantalla.
 */
export interface WarmupSeriesPreview {
  position: number;
  text: string | null;
  /** Metros (natación) o segundos (bici/carrera). */
  amount: number | null;
  /** `preset` = activación (la serie que empalma con el principal). */
  swimRole: string | null;
  /**
   * true si esta serie NO se sirve en este peldaño — porque el principal es Z1
   * (y Z1 no lleva activación) o porque la pieza se pasa de tamaño para este
   * bloque. Se pinta tachada en vez de esconderse: una serie que desaparece sin
   * explicación es indistinguible de un fallo de carga.
   */
  descartada?: boolean;
}

interface BlockWarmupCooldownPickerProps {
  blockId: number;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  initialWarmupId: string | null;
  initialCooldownId: string | null;
  /** When true the block is canonical (owner_user_id IS NULL) — pickers are read-only. */
  readOnly?: boolean;
  /** Vista previa del calentamiento YA escalado a este bloque. Ver `ScaledWarmupPreview`. */
  scaledWarmupPreview?: ScaledWarmupPreview | null;
  /** Series del calentamiento por defecto, en orden. Vacío = no mostrar nada. */
  warmupSegments?: WarmupSeriesPreview[];
  /**
   * Series de la vuelta a la calma. NO se escalan (ver la nota de la ficha: no
   * hay ratio propio calibrado), así que llegan tal cual están en el catálogo.
   */
  cooldownSegments?: WarmupSeriesPreview[];
  /**
   * Disciplina del BLOQUE. Filtra las opciones a las piezas de esa disciplina
   * (más las compartidas, `discipline_code` vacío — así vive en BD la rampa de
   * bici/carrera, con `discipline_id` NULL y enganchada a los 340 bloques de
   * las dos).
   *
   * Hasta 2026-08-14 este selector listaba TODAS las piezas: un bloque de
   * ciclismo ofrecía los 52 calentamientos de natación. `discipline_code` ya se
   * rellenaba en los tres mapeadores y no lo leía nadie — era un campo muerto.
   * Sin valor no se filtra nada (comportamiento anterior), para no romper los
   * puntos de entrada que todavía no lo pasan.
   */
  blockDisciplineCode?: string | null;
}

/**
 * Piezas que valen para un bloque de esta disciplina. Una pieza SIN disciplina
 * es compartida y vale para todas: no es un dato que falte, es el modelo.
 */
function optionsForDiscipline(
  options: WarmupCooldownOption[],
  blockDisciplineCode: string | null | undefined,
): WarmupCooldownOption[] {
  if (!blockDisciplineCode) return options;
  return options.filter(
    (o) => !o.discipline_code || o.discipline_code === blockDisciplineCode,
  );
}

const NONE_VALUE = "__none__";

function formatScaledAmount(amount: number, measure: "meters" | "seconds"): string {
  return measure === "meters" ? formatVolume(amount) : formatDuration(amount);
}

/**
 * EL CAMINO A EDITAR LA PIEZA (su petición del 2026-08-16: «tienen que salir
 * editables, desde ahí poder llegar a editarlo»).
 *
 * El editor de series existe desde hace tiempo en `/library/piezas/[sessionId]`
 * (`PieceSeriesEditor` + `savePieceSeries`: añadir, quitar, reordenar y
 * renombrar), pero NINGUNA pantalla enlazaba con él: desde la ficha del bloque
 * se veía la pieza asociada y no había forma de tocarla. Es un enlace y no un
 * editor embebido a propósito — la pieza es COMPARTIDA por muchos bloques
 * (`historical_uses`), y editarla desde aquí sin ver a cuántos afecta invitaría
 * a cambiar de golpe piezas que sostienen medio catálogo. La pantalla de la
 * pieza sí lo dice antes de guardar.
 */
function EditarPiezaLink({ sessionId, que }: { sessionId: string; que: string }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 shrink-0"
      // El `aria-label` va AQUÍ y no en el <Link> de dentro: Base UI fusiona
      // los props del botón sobre los del render, así que puesto dentro se
      // pierde y el botón se queda sin nombre accesible.
      aria-label={`Editar ${que}`}
      title={`Editar ${que}: sus series, su nombre y su orden`}
      render={
        <Link href={`/library/piezas/${sessionId}`}>
          <Pencil className="size-3.5" aria-hidden="true" />
        </Link>
      }
    />
  );
}

/**
 * ¿Alguna de sus series está medida? Medido sobre sus 190 calentamientos: **20
 * no tienen ninguna medida**. Para el sistema valen cero — no se pueden escalar
 * al tamaño de este peldaño, no ordenan en el selector y no suman en las cuentas
 * del entreno. Un hueco así no se puede quedar callado.
 */
export function sinNingunaMedida(segments?: WarmupSeriesPreview[]): boolean {
  if (!segments || segments.length === 0) return false;
  return segments.every((s) => s.amount == null);
}

function WarmupSeriesList({
  segments,
  measure,
}: {
  segments?: WarmupSeriesPreview[];
  measure?: "meters" | "seconds";
}) {
  if (!segments || segments.length === 0) return null;
  const unidad = measure ?? "meters";
  return (
    <ol className="mt-1 flex flex-col gap-1">
      {segments.map((s) => (
        <li
          key={s.position}
          className={
            s.descartada
              ? "flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/10 px-2 py-1.5 opacity-55"
              : "flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/20 px-2 py-1.5"
          }
        >
          <span className="mt-px shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
            {s.position}
          </span>
          <span
            className={
              s.descartada
                ? "min-w-0 flex-1 break-words font-mono text-xs leading-relaxed text-muted-foreground line-through"
                : "min-w-0 flex-1 break-words font-mono text-xs leading-relaxed text-foreground"
            }
          >
            {s.text ?? "—"}
          </span>
          {s.descartada ? (
            <span
              className="shrink-0 rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground"
              title="No se sirve en este peldaño"
            >
              No se sirve
            </span>
          ) : null}
          {s.swimRole === "preset" ? (
            <span className="shrink-0 rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground">
              Activación
            </span>
          ) : null}
          {s.amount != null ? (
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {formatScaledAmount(s.amount, unidad)}
            </span>
          ) : (
            /* Un hueco de medida se DICE. Callado es indistinguible de un cero,
               y es lo que hace que 20 de sus 190 calentamientos valgan cero para
               el sistema sin que se note. */
            <span
              className="shrink-0 text-xs text-amber-700 dark:text-amber-500"
              title="Esta serie no tiene medida guardada, así que para las cuentas del entreno vale cero."
            >
              sin medir
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/* -------------------------------------------------------------------------- */
/* ESCRIBIRLO A MANO                                                           */
/* -------------------------------------------------------------------------- */

/** Las tres disciplinas con motor de calentamiento. */
const DISCIPLINAS_CON_PIEZA = new Set(["natacion", "ciclismo", "carrera"]);

/**
 * El nombre con el que se guarda la pieza: SU primera línea. Es lo más parecido
 * a un título que hay sin inventarse nada, y se puede cambiar después en la
 * pantalla de la pieza. `saveWarmupsToLibrary` exige nombre, así que el
 * respaldo dice el acto y ya.
 */
export function nombreDesdeElTexto(texto: string, esCalentamiento: boolean): string {
  const primera = texto
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  const base = (primera ?? "").slice(0, 110).trim();
  return base || (esCalentamiento ? "Calentamiento" : "Vuelta a la calma");
}

/**
 * Lo que teclea → lo que se guarda. En natación escribe METROS; en bici y
 * carrera escribe MINUTOS y la columna guarda SEGUNDOS. Meter minutos en la
 * columna de segundos (o al revés) no es cosmético: es el número con el que el
 * selector ordena las piezas candidatas.
 */
export function cantidadAGuardar(
  valor: string,
  measure: "meters" | "seconds",
): number | null {
  const n = Number(valor.trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return measure === "seconds" ? Math.round(n * 60) : Math.round(n);
}

function EscribirPieza({
  blockId,
  esCalentamiento,
  disciplineCode,
  measure,
  textoInicial,
  piezaActualId,
  onCerrar,
}: {
  blockId: number;
  esCalentamiento: boolean;
  disciplineCode: string | null;
  measure: "meters" | "seconds";
  /** Lo que hay puesto hoy, para partir de ahí en vez de una caja vacía. */
  textoInicial: string;
  piezaActualId: string | null;
  onCerrar: () => void;
}) {
  const [texto, setTexto] = React.useState(textoInicial);
  const [cuanto, setCuanto] = React.useState("");
  const [guardando, setGuardando] = React.useState(false);

  const puedeGuardar =
    disciplineCode != null && DISCIPLINAS_CON_PIEZA.has(disciplineCode);
  const hayTexto = texto.trim().length > 0;
  const unidad = measure === "meters" ? "m" : "min";

  async function guardar() {
    if (!puedeGuardar || !hayTexto) return;
    setGuardando(true);
    try {
      const res = await saveWarmupsToLibrary({
        discipline_code: disciplineCode as "natacion" | "ciclismo" | "carrera",
        kind: esCalentamiento ? "warmup" : "cooldown",
        attach_to_block_id: blockId,
        attach_index: 0,
        proposals: [
          {
            name: nombreDesdeElTexto(texto, esCalentamiento),
            text: texto.trim(),
            // Sin cantidad la pieza se guarda igual, pero el escalado a este
            // nivel y el orden del selector se quedan sin número: se pide, no
            // se adivina parseando su texto.
            total_amount: cantidadAGuardar(cuanto, measure),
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
          esCalentamiento
            ? "Calentamiento guardado y puesto en este entreno"
            : "Vuelta a la calma guardada y puesta en este entreno",
        );
      onCerrar();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se ha podido guardar.",
      );
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-background p-2.5">
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={4}
        spellCheck={false}
        aria-label={
          esCalentamiento
            ? "Calentamiento, con tus palabras"
            : "Vuelta a la calma, con tus palabras"
        }
        placeholder={
          measure === "meters"
            ? "400 suave + 4x50 progresivos c/1'"
            : "10' Z1 + 3' Z2 + 2' Z3"
        }
        className="min-h-20 w-full resize-y rounded border bg-background px-2 py-1.5 font-mono text-xs leading-relaxed text-foreground"
      />

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          Cuánto mide
          <input
            type="text"
            inputMode="decimal"
            value={cuanto}
            onChange={(e) => setCuanto(e.target.value)}
            className="h-7 w-16 rounded border bg-background px-2 text-right font-mono text-xs tabular-nums text-foreground"
            aria-label={`Cuánto mide, en ${unidad}`}
          />
          {unidad}
        </label>
        <Button
          type="button"
          size="sm"
          onClick={() => void guardar()}
          disabled={guardando || !hayTexto || !puedeGuardar}
          title={
            !puedeGuardar
              ? "No consta la disciplina de este entreno, y la pieza iría a la biblioteca equivocada."
              : !hayTexto
                ? "Escribe el contenido antes de guardar."
                : undefined
          }
          className="gap-1.5"
        >
          {guardando ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-3.5" aria-hidden="true" />
          )}
          Guardar y poner
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </Button>
      </div>

      {/* LO QUE VA A PASAR, ANTES DE QUE PASE. La pieza que hay puesta la
          comparten muchos entrenos; esto no la toca. */}
      <p className="text-xs leading-relaxed text-muted-foreground">
        Se guarda como pieza nueva y se pone en este entreno.{" "}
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
            .
          </>
        ) : null}{" "}
        Tu texto se guarda tal cual: no se reescribe.
      </p>
    </div>
  );
}

export function BlockWarmupCooldownPicker({
  blockId,
  warmupSegments,
  cooldownSegments,
  warmupOptions: warmupOptionsRaw,
  cooldownOptions: cooldownOptionsRaw,
  initialWarmupId,
  initialCooldownId,
  readOnly = false,
  scaledWarmupPreview = null,
  blockDisciplineCode = null,
}: BlockWarmupCooldownPickerProps) {
  // Unidad en la que se pinta el tamaño de cada opción.
  //
  // El respaldo NO puede ser "meters": cuando no hay vista previa de escalado
  // (que es el caso normal en bici y carrera), la rampa de 900 SEGUNDOS se
  // pintaba como «900m» — visto en pantalla en el bloque 21. La disciplina del
  // bloque es la fuente correcta, y solo se cae a metros cuando tampoco consta
  // (ahí no hay nada mejor que suponer, y se supone la disciplina que sí mide
  // en metros porque es donde el número es un volumen de verdad).
  const measureDeLaDisciplina: "meters" | "seconds" =
    blockDisciplineCode === "ciclismo" || blockDisciplineCode === "carrera"
      ? "seconds"
      : "meters";
  const warmupMeasure: "meters" | "seconds" =
    scaledWarmupPreview?.measure ?? measureDeLaDisciplina;
  // La pieza YA asociada nunca se esconde, aunque sea de otra disciplina: si el
  // filtro la sacara de la lista, el selector se quedaría mostrando un id sin
  // nombre y el coach no podría ni ver ni cambiar lo que hay puesto.
  const warmupOptions = React.useMemo(
    () =>
      optionsForDiscipline(warmupOptionsRaw, blockDisciplineCode).concat(
        warmupOptionsRaw.filter(
          (o) =>
            o.id === initialWarmupId &&
            !optionsForDiscipline(warmupOptionsRaw, blockDisciplineCode).some(
              (k) => k.id === o.id,
            ),
        ),
      ),
    [warmupOptionsRaw, blockDisciplineCode, initialWarmupId],
  );
  const cooldownOptions = React.useMemo(
    () =>
      optionsForDiscipline(cooldownOptionsRaw, blockDisciplineCode).concat(
        cooldownOptionsRaw.filter(
          (o) =>
            o.id === initialCooldownId &&
            !optionsForDiscipline(cooldownOptionsRaw, blockDisciplineCode).some(
              (k) => k.id === o.id,
            ),
        ),
      ),
    [cooldownOptionsRaw, blockDisciplineCode, initialCooldownId],
  );
  const [warmupId, setWarmupId] = React.useState<string | null>(initialWarmupId);
  const [cooldownId, setCooldownId] = React.useState<string | null>(initialCooldownId);
  const [saving, setSaving] = React.useState<"warmup" | "cooldown" | null>(null);
  /** Qué acto tiene la caja de escritura abierta. Nunca los dos a la vez. */
  const [escribiendo, setEscribiendo] = React.useState<"warmup" | "cooldown" | null>(
    null,
  );

  /** Lo que hay puesto, como texto de partida para la caja de escritura. */
  function textoDeLasSeries(segments?: WarmupSeriesPreview[]): string {
    return (segments ?? [])
      .filter((s) => !s.descartada)
      .map((s) => s.text ?? "")
      .filter((t) => t.trim().length > 0)
      .join("\n");
  }

  /**
   * El cambio se pinta ANTES de que el servidor conteste (la espera con el
   * desplegable congelado se siente rota), pero si el guardado falla hay que
   * DESHACERLO: el toast se va en cuatro segundos y, sin revertir, el selector
   * se queda enseñando un calentamiento que no está en la base de datos. Es la
   * misma clase de mentira que el estado que no se refrescaba.
   */
  async function handleWarmupChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    const anterior = warmupId;
    setWarmupId(next);
    setSaving("warmup");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_warmup_session_id: next,
      });
      if (!res.ok) {
        setWarmupId(anterior);
        toast.error(res.error);
      }
    } catch (err) {
      // Una excepción de red dejaba el cambio pintado y sin decir nada.
      setWarmupId(anterior);
      toast.error(
        err instanceof Error ? err.message : "No se ha podido guardar el calentamiento.",
      );
    } finally {
      setSaving(null);
    }
  }

  async function handleCooldownChange(value: string) {
    const next = value === NONE_VALUE ? null : value;
    const anterior = cooldownId;
    setCooldownId(next);
    setSaving("cooldown");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_cooldown_session_id: next,
      });
      if (!res.ok) {
        setCooldownId(anterior);
        toast.error(res.error);
      }
    } catch (err) {
      setCooldownId(anterior);
      toast.error(
        err instanceof Error ? err.message : "No se ha podido guardar la vuelta a la calma.",
      );
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Warmup */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Flame className="size-3.5" aria-hidden="true" />
          Calentamiento por defecto
        </div>
        {warmupOptions.length === 0 ? (
          <p className="text-xs italic text-muted-foreground">
            No hay calentamientos en tu catálogo. Crea uno desde{" "}
            <Link href="/library/new" className="underline underline-offset-2 hover:text-foreground">
              /library/new
            </Link>
            .
          </p>
        ) : readOnly ? (
          <ReadOnlyField
            value={warmupOptions.find((o) => o.id === warmupId)?.name ?? null}
            sessionId={warmupId}
            que="el calentamiento"
          />
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <Select
              value={warmupId ?? NONE_VALUE}
              onValueChange={(v) => { void handleWarmupChange(v ?? NONE_VALUE); }}
              disabled={saving !== null}
            >
              <SelectTrigger className="min-w-0 flex-1 [&>span]:truncate">
                {/* Sin children explícitos, <SelectValue> pinta el `value` CRUDO
                    (la sentinela "__none__", o el uuid del bloque) en el estado
                    cerrado. Mismo gotcha que en athlete-levels-editor.tsx. */}
                <SelectValue placeholder="Sin calentamiento">
                  {warmupId ? (
                    (warmupOptions.find((o) => o.id === warmupId)?.name ?? "Sin calentamiento")
                  ) : (
                    <span className="italic text-muted-foreground">Sin calentamiento</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>
                  <span className="italic text-muted-foreground">Sin calentamiento</span>
                </SelectItem>
                {warmupOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.piece_kind && PIECE_KIND_LABEL[o.piece_kind] ? (
                      <span className="mr-1.5 rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground">
                        {PIECE_KIND_LABEL[o.piece_kind]}
                      </span>
                    ) : null}
                    {o.name}
                    {o.total_amount != null ? (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {formatScaledAmount(o.total_amount, warmupMeasure)}
                        {o.n_series ? ` · ${o.n_series} ser.` : ""}
                      </span>
                    ) : o.total_duration_estimate_s != null ? (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                    {o.avisos && o.avisos.length > 0 ? (
                      <span
                        className="ml-1.5 text-xs text-muted-foreground"
                        title={o.avisos.map((a) => AVISO_ENCAJE_LABELS[a]).join(" ")}
                      >
                        ⚠
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {saving === "warmup" ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : (
              /* EL LÁPIZ Y EL ASPA SE FUERON. Quitar ya era la primera opción de
                 la lista («Sin calentamiento»), así que el aspa repetía un
                 control que ya existía; y editar la pieza compartida vive ahora
                 dentro de la caja de escritura, que es donde se dice a quién más
                 afecta. En su sitio, lo que faltaba: escribirlo. */
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5"
                aria-expanded={escribiendo === "warmup"}
                onClick={() =>
                  setEscribiendo((v) => (v === "warmup" ? null : "warmup"))
                }
              >
                <PenLine className="size-3.5" aria-hidden="true" />
                Escribir
              </Button>
            )}
          </div>
        )}

        {escribiendo === "warmup" ? (
          <EscribirPieza
            blockId={blockId}
            esCalentamiento
            disciplineCode={blockDisciplineCode}
            measure={warmupMeasure}
            textoInicial={textoDeLasSeries(warmupSegments)}
            piezaActualId={warmupId}
            onCerrar={() => setEscribiendo(null)}
          />
        ) : null}
        {/* Escalado al tamaño de ESTE bloque (§2.2, warmup-cooldown-resolver.ts):
            la pieza asociada es la MISMA fila en los 10 niveles de la familia,
            así que sin esta nota el metraje/duración real sólo se ve dentro del
            texto que copian los botones — invisible hasta pegarlo. Solo
            aparece cuando el escalado tuvo efecto (`scaledWarmupPreview` no
            nulo); vuelta a la calma no lleva nota gemela porque no se escala
            (ver comentario en la page: sin ratio propio calibrado). */}
        {scaledWarmupPreview ? (
          <p className="text-xs text-muted-foreground">
            Se sirve como{" "}
            <span className="font-mono tabular-nums text-foreground">
              {formatScaledAmount(scaledWarmupPreview.scaled, scaledWarmupPreview.measure)}
            </span>{" "}
            para este nivel (pieza asociada:{" "}
            {formatScaledAmount(scaledWarmupPreview.original, scaledWarmupPreview.measure)}).
          </p>
        ) : null}
        {/* EL CONTENIDO, no solo el nombre (2026-08-12). Hasta hoy este panel
            enseñaba el NOMBRE de la pieza y nada más: con las piezas de una
            sola serie eso casi bastaba, pero un calentamiento suyo real son
            2.000 m en cuatro series y aquí no se veía ni una. Se listan las
            series SERVIDAS (ya escaladas si el escalado tuvo efecto), en
            orden, con la de activación marcada. */}
        <WarmupSeriesList segments={warmupSegments} measure={warmupMeasure} />
        {sinNingunaMedida(warmupSegments) ? (
          <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
            Este calentamiento no tiene ninguna medida guardada: para las cuentas
            de este entreno vale cero y no se puede ajustar a este nivel. Ponle el
            tamaño con «Escribir».
          </p>
        ) : null}
      </div>

      {/* Cooldown */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Snowflake className="size-3.5" aria-hidden="true" />
          Vuelta a la calma por defecto
        </div>
        {cooldownOptions.length === 0 ? (
          <p className="text-xs italic text-muted-foreground">
            No hay vueltas a la calma en tu catálogo. Crea una desde{" "}
            <Link href="/library/new" className="underline underline-offset-2 hover:text-foreground">
              /library/new
            </Link>
            .
          </p>
        ) : readOnly ? (
          <ReadOnlyField
            value={cooldownOptions.find((o) => o.id === cooldownId)?.name ?? null}
            sessionId={cooldownId}
            que="la vuelta a la calma"
          />
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <Select
              value={cooldownId ?? NONE_VALUE}
              onValueChange={(v) => { void handleCooldownChange(v ?? NONE_VALUE); }}
              disabled={saving !== null}
            >
              <SelectTrigger className="min-w-0 flex-1 [&>span]:truncate">
                <SelectValue placeholder="Sin vuelta a la calma">
                  {cooldownId ? (
                    (cooldownOptions.find((o) => o.id === cooldownId)?.name ?? "Sin vuelta a la calma")
                  ) : (
                    <span className="italic text-muted-foreground">Sin vuelta a la calma</span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>
                  <span className="italic text-muted-foreground">Sin vuelta a la calma</span>
                </SelectItem>
                {cooldownOptions.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                    {o.total_amount != null ? (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {formatScaledAmount(o.total_amount, warmupMeasure)}
                        {o.n_series ? ` · ${o.n_series} ser.` : ""}
                      </span>
                    ) : o.total_duration_estimate_s != null ? (
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                    {o.avisos && o.avisos.length > 0 ? (
                      <span
                        className="ml-1.5 text-xs text-muted-foreground"
                        title={o.avisos.map((a) => AVISO_ENCAJE_LABELS[a]).join(" ")}
                      >
                        ⚠
                      </span>
                    ) : null}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {saving === "cooldown" ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5"
                aria-expanded={escribiendo === "cooldown"}
                onClick={() =>
                  setEscribiendo((v) => (v === "cooldown" ? null : "cooldown"))
                }
              >
                <PenLine className="size-3.5" aria-hidden="true" />
                Escribir
              </Button>
            )}
          </div>
        )}

        {/* SU CONTENIDO, TAMBIÉN AQUÍ. La vuelta a la calma solo enseñaba el
            nombre: para saber qué había puesto había que abrir la pieza. */}
        <WarmupSeriesList segments={cooldownSegments} measure={warmupMeasure} />
        {sinNingunaMedida(cooldownSegments) ? (
          <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
            Esta vuelta a la calma no tiene ninguna medida guardada: para las
            cuentas de este entreno vale cero.
          </p>
        ) : null}

        {escribiendo === "cooldown" ? (
          <EscribirPieza
            blockId={blockId}
            esCalentamiento={false}
            disciplineCode={blockDisciplineCode}
            measure={warmupMeasure}
            textoInicial={textoDeLasSeries(cooldownSegments)}
            piezaActualId={cooldownId}
            onCerrar={() => setEscribiendo(null)}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Bloque canónico: aquí no se puede CAMBIAR qué pieza va asociada. Pero la
 * pieza en sí puede ser suya y perfectamente editable, así que el camino para
 * abrirla sigue estando: quien decide si se toca o no es la pantalla de la
 * pieza, que lo sabe de verdad (`owner_user_id`), no este selector.
 */
function ReadOnlyField({
  value,
  sessionId,
  que,
}: {
  value: string | null;
  sessionId?: string | null;
  que?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <p className="min-w-0 flex-1 text-sm text-foreground">
        {value ?? <span className="italic text-muted-foreground">—</span>}
      </p>
      {sessionId && que ? <EditarPiezaLink sessionId={sessionId} que={que} /> : null}
    </div>
  );
}
