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
 * Ahora cada acto tiene DOS controles y un panel de composición que solo
 * aparece cuando se usa:
 *
 *   [Sin calentamiento ▾]  [Componer]       ← lo permanente
 *   ┌ al pulsar Componer ──────────────────┐
 *   │ 1 [Preparación ▾] 400 m  ↑ ↓ 🗑      │
 *   │ 2 [Técnica ▾]     200 m  ↑ ↓ 🗑      │
 *   │ [+ Añadir parte]        [Guardar]    │
 *   └──────────────────────────────────────┘
 *
 * ── DE «ESCRIBIR» A «COMPONER» (2026-08-26) ─────────────────────────────────
 * La caja de escritura tenía UN texto y UNA medida, así que desde aquí solo se
 * podía poner un calentamiento de una parte. Su encargo era el contrario:
 * *«poder añadir 10 min Z1, luego técnica, luego activaciones … que pueda tener
 * varias cosas»*. El panel de composición hace las dos: con una parte es
 * exactamente la caja de antes, con varias es lo que él pidió. Dos botones para
 * el mismo trabajo habrían necesitado un párrafo para distinguirse — y cuando
 * hace falta un ensayo para distinguir dos controles, sobra uno.
 *
 * ── DÓNDE ATERRIZA LO QUE ESCRIBE, Y POR QUÉ NO MACHACA NADA ────────────────
 * El texto va a `session_segments.custom_description` a través de
 * `saveWarmupsToLibrary`, que lo escribe VERBATIM: esa action no llama a ningún
 * parser, y `session_segments` no tiene columna `structure`, así que no hay nada
 * derivado del texto que un guardado pueda pisar. Es lo contrario del camino de
 * la hoja del catálogo (`upsertCellCore` → `parseCell` → `writeBaseVariation`),
 * que sí re-parsea la notación y reescribe `structure` encima — el camino de las
 * minas conocidas. **Cada parte es su texto más su medida, nunca un árbol.**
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
import { Flame, Layers, Loader2, Pencil, Snowflake } from "lucide-react";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { updateBlockWarmupCooldown } from "@/app/(app)/library/blocks/[blockId]/actions";
import { formatDuration, formatVolume } from "@/lib/format";
import { AVISO_ENCAJE_LABELS, type AvisoEncaje } from "@/lib/library/warmup-picker";
import {
  ComponerCalentamiento,
  medidaATeclear,
  nuevaClaveDeParte,
  type ParteEditable,
} from "@/components/library/componer-calentamiento";
import { estadoDeLaMedida } from "@/lib/library/composicion-calentamiento";
import {
  isSwimRole,
  SWIM_ROLE_LABELS,
  type SwimRole,
} from "@/lib/library/piece-series-order";
import type { MotivoDescarte } from "@/lib/library/warmup-cooldown-resolver";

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
   * Cuántas veces la escribió él (`workout_sessions.historical_uses`).
   * `null` = no consta — y en las piezas COMPUESTAS ese null es a propósito:
   * él nunca escribió el conjunto, solo las series que lo forman.
   */
  veces_escrita?: number | null;
  /**
   * Avisos de encaje con ESTE bloque (`lib/library/warmup-picker.ts`): tamaño y
   * regla de zona. Vacío = le pega. La lista ya llega ORDENADA por cercanía al
   * tamaño que pide el peldaño y, a igual cercanía, por las veces que él la
   * escribió — su desempate, el del reenganche que aprobó el 2026-08-12.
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
  /**
   * POR QUÉ no se sirve. Los tres motivos estaban nombrados en el resolutor
   * desde el principio (`MotivoDescarte`) y **ninguna pantalla los decía**: la
   * serie salía tachada con un «No se sirve» que no explicaba nada. Un aviso
   * que no dice la causa obliga a adivinarla.
   */
  motivoDescarte?: MotivoDescarte | null;
}

/** Los tres motivos del resolutor, dichos en su idioma y de tú. */
const MOTIVO_DESCARTE_LABEL: Record<MotivoDescarte, string> = {
  tamano: "Sobra tamaño para este peldaño",
  zona_sin_activacion: "El principal es Z1, y Z1 no lleva activación",
  exceso_de_activaciones: "Tercera activación: en dos temporadas no escribiste tres",
};

interface BlockWarmupCooldownPickerProps {
  blockId: number;
  warmupOptions: WarmupCooldownOption[];
  cooldownOptions: WarmupCooldownOption[];
  initialWarmupId: string | null;
  initialCooldownId: string | null;
  /**
   * `workout_blocks.is_whole_workout` — el entrenador ha dicho que este bloque
   * ES la sesión entera. Ver `lib/library/entreno-completo.ts`.
   */
  initialIsWholeWorkout?: boolean;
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
  /**
   * La BANDA de tamaño de este peldaño (`bandaDeCalentamiento`), para que el
   * panel de composición pueda decir si lo que está montando cabe. `null`
   * cuando no se puede calcular —sin principal no hay contexto para juzgar
   * nada— y entonces no se pinta ningún rango.
   */
  bandaDelPeldano?: { min: number; objetivo: number; max: number } | null;
  /**
   * `true` si esa banda es la ABSOLUTA que él fijó el 2026-08-16 (1.300 ·
   * 1.600 · 2.100 en natación), no un ratio derivado del principal. Cambia la
   * procedencia que se enseña, que es lo que hace que el número sea suyo y no
   * nuestro.
   */
  bandaEsAbsoluta?: boolean;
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
 * EL ESTADO DE LA MEDIDA DE LO QUE HAY PUESTO — y por qué ya no basta con
 * «¿están TODAS sin medir?».
 *
 * Hasta el 2026-08-26 aquí vivía `sinNingunaMedida`, un `every(amount == null)`.
 * Y había un hueco entre esa regla y la del ajuste por nivel, que se rinde en
 * cuanto falta UNA (`any(amount == null || !(amount > 0))`): una pieza con
 * MEDIA MEDIDA no disparaba aviso **y** no escalaba, así que el panel servía el
 * total de lo medido como si fuera el total.
 *
 * Hoy no pasaba, y no por suerte: **las 13 piezas sin medida son todas de UNA
 * sola parte**, y con una parte las dos reglas coinciden. **Encadenar varias
 * partes es justo lo que lo abre** — así que se cierra en el mismo cambio que
 * lo abre, con la regla del ajuste, que es la que manda.
 */
function medidaDeLoServido(segments?: WarmupSeriesPreview[]) {
  return estadoDeLaMedida(
    (segments ?? []).map((s) => ({
      texto: s.text ?? "",
      medida: s.amount,
      papel: isSwimRole(s.swimRole) ? s.swimRole : null,
    })),
  );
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
              title={
                s.motivoDescarte
                  ? MOTIVO_DESCARTE_LABEL[s.motivoDescarte]
                  : "No se sirve en este peldaño"
              }
            >
              {s.motivoDescarte
                ? MOTIVO_DESCARTE_LABEL[s.motivoDescarte]
                : "No se sirve"}
            </span>
          ) : null}
          {/* EL PAPEL DE CADA PARTE, SEA CUAL SEA. Antes solo se marcaba la
              activación, así que «técnica» —la palabra que él usó en el
              encargo— era invisible aunque estuviera puesta. */}
          {isSwimRole(s.swimRole) ? (
            <span
              className={
                s.swimRole === "preset"
                  ? "shrink-0 rounded border border-amber-500/40 px-1 text-xs uppercase tracking-wide text-amber-700 dark:text-amber-500"
                  : "shrink-0 rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground"
              }
            >
              {SWIM_ROLE_LABELS[s.swimRole as SwimRole]}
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


export function BlockWarmupCooldownPicker({
  blockId,
  warmupSegments,
  cooldownSegments,
  warmupOptions: warmupOptionsRaw,
  cooldownOptions: cooldownOptionsRaw,
  initialWarmupId,
  initialCooldownId,
  initialIsWholeWorkout = false,
  readOnly = false,
  scaledWarmupPreview = null,
  blockDisciplineCode = null,
  bandaDelPeldano = null,
  bandaEsAbsoluta = false,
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
  const [esCompleto, setEsCompleto] = React.useState<boolean>(initialIsWholeWorkout);
  /** Piezas que se van a soltar si confirma. `null` = no hay nada que confirmar. */
  const [confirmandoCompleto, setConfirmandoCompleto] = React.useState<string[] | null>(
    null,
  );
  const [saving, setSaving] = React.useState<
    "warmup" | "cooldown" | "completo" | null
  >(null);
  /** Qué acto tiene el panel de composición abierto. Nunca los dos a la vez. */
  const [componiendo, setComponiendo] = React.useState<"warmup" | "cooldown" | null>(
    null,
  );

  /**
   * Lo que hay puesto, como punto de partida del panel de composición: sus
   * partes con su papel y su medida, no un textarea con todo pegado.
   *
   * SE PARTE DE LO SERVIDO, no del crudo del catálogo — las partes que este
   * peldaño descarta no se arrastran a una composición nueva, porque volverían
   * a caerse. Y si la pieza no tuviera ninguna parte servida, se abre con una
   * en blanco en vez de con cero.
   */
  function partesDeLasSeries(segments?: WarmupSeriesPreview[]): ParteEditable[] {
    return (segments ?? [])
      .filter((s) => !s.descartada)
      .map<ParteEditable>((s) => ({
        key: nuevaClaveDeParte(),
        texto: s.text ?? "",
        cuanto: medidaATeclear(s.amount, warmupMeasure),
        papel: isSwimRole(s.swimRole) ? s.swimRole : null,
      }));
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
    const anteriorCompleto = esCompleto;
    setWarmupId(next);
    // Elegir una pieza es decir que este bloque NO es el entreno completo. La
    // action escribe ese `false`; aquí solo se refleja para que el interruptor
    // no se quede encendido enseñando lo contrario de lo que se acaba de hacer.
    if (next != null) setEsCompleto(false);
    setSaving("warmup");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_warmup_session_id: next,
      });
      if (!res.ok) {
        setWarmupId(anterior);
        setEsCompleto(anteriorCompleto);
        toast.error(res.error);
      }
    } catch (err) {
      // Una excepción de red dejaba el cambio pintado y sin decir nada.
      setWarmupId(anterior);
      setEsCompleto(anteriorCompleto);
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
    const anteriorCompleto = esCompleto;
    setCooldownId(next);
    if (next != null) setEsCompleto(false);
    setSaving("cooldown");
    try {
      const res = await updateBlockWarmupCooldown({
        blockId,
        default_cooldown_session_id: next,
      });
      if (!res.ok) {
        setCooldownId(anterior);
        setEsCompleto(anteriorCompleto);
        toast.error(res.error);
      }
    } catch (err) {
      setCooldownId(anterior);
      setEsCompleto(anteriorCompleto);
      toast.error(
        err instanceof Error ? err.message : "No se ha podido guardar la vuelta a la calma.",
      );
    } finally {
      setSaving(null);
    }
  }

  /**
   * Marcar (o desmarcar) el bloque como EL ENTRENO COMPLETO.
   *
   * Encenderlo cuando hay piezas puestas las SUELTA — lo exige la restricción
   * de la base—, así que no se hace de un clic: se pregunta antes nombrando lo
   * que se va a soltar. Quitarle el calentamiento a un bloque que lo tiene es
   * una decisión suya, no el efecto colateral de un interruptor.
   */
  async function guardarCompleto(next: boolean) {
    const anterior = { completo: esCompleto, wu: warmupId, cd: cooldownId };
    setEsCompleto(next);
    if (next) {
      setWarmupId(null);
      setCooldownId(null);
    }
    setSaving("completo");
    try {
      const res = await updateBlockWarmupCooldown({ blockId, is_whole_workout: next });
      if (!res.ok) {
        setEsCompleto(anterior.completo);
        setWarmupId(anterior.wu);
        setCooldownId(anterior.cd);
        toast.error(res.error);
      }
    } catch (err) {
      setEsCompleto(anterior.completo);
      setWarmupId(anterior.wu);
      setCooldownId(anterior.cd);
      toast.error(
        err instanceof Error
          ? err.message
          : "No se ha podido guardar si el bloque es el entreno completo.",
      );
    } finally {
      setSaving(null);
    }
  }

  function handleCompletoToggle(next: boolean) {
    if (!next) {
      void guardarCompleto(false);
      return;
    }
    const sueltas = [
      warmupId != null
        ? (warmupOptions.find((o) => o.id === warmupId)?.name ?? "el calentamiento")
        : null,
      cooldownId != null
        ? (cooldownOptions.find((o) => o.id === cooldownId)?.name ??
          "la vuelta a la calma")
        : null,
    ].filter((x): x is string => x != null);
    if (sueltas.length === 0) {
      void guardarCompleto(true);
      return;
    }
    setConfirmandoCompleto(sueltas);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ── ¿ES ESTE BLOQUE EL ENTRENO COMPLETO? ──────────────────────────────
          Va PRIMERO y no escondido en un menú porque es la pregunta de la que
          dependen las otras dos: si la respuesta es sí, no hay calentamiento
          que elegir. Antes esta pregunta no se podía ni formular — «sin
          calentamiento» y «todavía no se lo he puesto» eran el mismo hueco en
          la base, y la pantalla enseñaba la misma frase para los dos. */}
      {!readOnly ? (
        <div
          className={cn(
            "flex flex-col gap-2 rounded-md border p-3",
            esCompleto ? "border-primary/40 bg-primary/5" : "border-dashed",
          )}
        >
          <div className="flex items-start gap-3">
            <Switch
              id={`entreno-completo-${blockId}`}
              checked={esCompleto}
              disabled={saving !== null}
              onCheckedChange={handleCompletoToggle}
              aria-label="Este bloque es el entreno completo"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <label
                htmlFor={`entreno-completo-${blockId}`}
                className="cursor-pointer text-sm font-medium leading-none"
              >
                Este bloque es el entreno completo
              </label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {esCompleto
                  ? "No lleva calentamiento ni vuelta a la calma: al atleta le llega lo que ves, tal cual."
                  : warmupId == null && cooldownId == null
                    ? "Ahora mismo no tiene calentamiento ni vuelta a la calma, pero eso puede ser que aún no se los hayas puesto. Enciéndelo si es a propósito."
                    : "Enciéndelo si la sesión es solo esto. Se soltará lo que tenga puesto de calentamiento y de vuelta a la calma."}
              </p>
            </div>
            {saving === "completo" ? (
              <Loader2
                className="size-4 shrink-0 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Con el bloque marcado no hay nada que elegir: los dos desplegables
          desaparecen en vez de quedarse deshabilitados. Un control apagado
          invita a preguntarse qué habría pasado; su ausencia no. */}
      {esCompleto ? null : (
      <>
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
                  /* LA SEÑA, EN SU PROPIA LÍNEA — y por qué no cabía en una.
                     El desplegable corta en 28rem y sus nombres miden más (95
                     de 112 repiten dentro el texto de su propia serie), así que
                     TODO lo que iba detrás —el tamaño, las partes, «sin
                     medida», las veces que lo escribió, el aviso— caía fuera de
                     la caja y no se leía NUNCA. Medido en pantalla el
                     2026-08-29: la fila mide 596 px dentro de una caja de 448.
                     Truncar el nombre no vale: el `ItemText` de Base UI es
                     `shrink-0`, y forzarlo desde fuera pediría tocar el
                     componente compartido. Bajar la seña a su renglón la deja
                     siempre visible sin tocar nada de nadie. */
                  <SelectItem key={o.id} value={o.id}>
                   <span className="flex flex-col items-start gap-0.5 py-0.5">
                    <span className="flex items-center gap-1.5">
                    {o.piece_kind && PIECE_KIND_LABEL[o.piece_kind] ? (
                      <span className="rounded border px-1 text-xs uppercase tracking-wide text-muted-foreground">
                        {PIECE_KIND_LABEL[o.piece_kind]}
                      </span>
                    ) : null}
                    {o.name}
                    </span>
                    <span className="flex items-center">
                    {o.total_amount != null ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatScaledAmount(o.total_amount, warmupMeasure)}
                        {o.n_series
                          ? ` · ${o.n_series} ${o.n_series === 1 ? "parte" : "partes"}`
                          : ""}
                      </span>
                    ) : o.total_duration_estimate_s != null ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : o.n_series != null ? (
                      /* SIN MEDIDA, DICHO EN LA LISTA Y NO DESPUÉS DE ELEGIRLA.
                         Es exactamente el defecto que él vio: eligió una
                         activación de carrera y la app solo entonces le dijo
                         que no tenía ninguna medida guardada. Son 13 de las 99
                         piezas del catálogo, y la lista las ofrecía sin
                         distinguirlas de las demás — un botón que ya se sabe
                         que no puede funcionar.
                         `n_series != null` es el guardia: solo se afirma cuando
                         SÍ se contaron sus partes. Sin ese dato no se sabe si
                         falta la medida o falta el recuento, y afirmarlo sería
                         inventar. */
                      <span className="text-xs text-amber-700 dark:text-amber-500">
                        sin medida
                      </span>
                    ) : null}
                    {/* CUÁNTAS VECES LA ESCRIBIÓ ÉL — y por qué se pinta.
                        Es el criterio que decide el empate, y con la banda
                        absoluta de natación el empate es el caso NORMAL: para
                        un principal cualquiera, cinco piezas quedan a desvío 0.
                        Si el orden de la lista lo decide este número, tiene que
                        poder verse; si no, la lista parece ordenada por nada. */}
                    {o.veces_escrita != null && o.veces_escrita > 0 ? (
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        · lo escribiste {o.veces_escrita}
                        {o.veces_escrita === 1 ? " vez" : " veces"}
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
                    </span>
                   </span>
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
                 dentro del panel de composición, que es donde se dice a quién
                 más afecta. En su sitio, lo que faltaba: COMPONERLO en varias
                 partes — con una parte es la caja de escribir de antes. */
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5"
                aria-expanded={componiendo === "warmup"}
                onClick={() =>
                  setComponiendo((v) => (v === "warmup" ? null : "warmup"))
                }
              >
                <Layers className="size-3.5" aria-hidden="true" />
                Componer
              </Button>
            )}
          </div>
        )}

        {componiendo === "warmup" ? (
          <ComponerCalentamiento
            blockId={blockId}
            esCalentamiento
            disciplineCode={blockDisciplineCode}
            measure={warmupMeasure}
            partesIniciales={partesDeLasSeries(warmupSegments)}
            piezaActualId={warmupId}
            banda={bandaDelPeldano}
            bandaEsAbsoluta={bandaEsAbsoluta}
            /* Solo hay nota cuando el ajuste tuvo efecto REAL: entonces las
               partes de partida llevan números que calculó la app, no que
               escribió él, y guardarlas los congela. */
            tamanoEnElCatalogo={scaledWarmupPreview?.original ?? null}
            onCerrar={() => setComponiendo(null)}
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
        {/* EL AVISO DE LA MEDIDA, CON SU CASO PARCIAL (2026-08-26).
            El de «ninguna medida» se conserva literal: dice la verdad y dice la
            consecuencia. Lo que se le añade es el caso que encadenar abre —
            unas partes medidas y otras no—, donde el total que se enseña arriba
            NO es el total y el ajuste a este nivel se rinde igual. */}
        {(() => {
          const m = medidaDeLoServido(warmupSegments);
          if (m.estado === "ninguna") {
            return (
              <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
                Este calentamiento no tiene ninguna medida guardada: para las
                cuentas de este entreno vale cero y no se puede ajustar a este
                nivel. Ponle el tamaño con «Componer».
              </p>
            );
          }
          if (m.estado === "parcial") {
            const cuales = m.sinMedir.join(", ");
            return (
              <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
                {m.sinMedir.length === 1
                  ? `La parte ${cuales} no tiene medida guardada`
                  : `Las partes ${cuales} no tienen medida guardada`}
                : lo que suma este calentamiento no es lo que se ve, y con una
                parte sin medir el ajuste a este nivel no se hace. Ponle el
                tamaño con «Componer».
              </p>
            );
          }
          return null;
        })()}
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
                   <span className="flex flex-col items-start gap-0.5 py-0.5">
                    <span>{o.name}</span>
                    <span className="flex items-center">
                    {o.total_amount != null ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        {formatScaledAmount(o.total_amount, warmupMeasure)}
                        {o.n_series ? ` · ${o.n_series} ser.` : ""}
                      </span>
                    ) : o.total_duration_estimate_s != null ? (
                      <span className="font-mono text-xs text-muted-foreground">
                        {Math.round(o.total_duration_estimate_s / 60)}min
                      </span>
                    ) : null}
                    {o.veces_escrita != null && o.veces_escrita > 0 ? (
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        · lo escribiste {o.veces_escrita}
                        {o.veces_escrita === 1 ? " vez" : " veces"}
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
                    </span>
                   </span>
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
                aria-expanded={componiendo === "cooldown"}
                onClick={() =>
                  setComponiendo((v) => (v === "cooldown" ? null : "cooldown"))
                }
              >
                <Layers className="size-3.5" aria-hidden="true" />
                Componer
              </Button>
            )}
          </div>
        )}

        {/* SU CONTENIDO, TAMBIÉN AQUÍ. La vuelta a la calma solo enseñaba el
            nombre: para saber qué había puesto había que abrir la pieza. */}
        <WarmupSeriesList segments={cooldownSegments} measure={warmupMeasure} />
        {(() => {
          const m = medidaDeLoServido(cooldownSegments);
          if (m.estado === "ninguna") {
            return (
              <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
                Esta vuelta a la calma no tiene ninguna medida guardada: para las
                cuentas de este entreno vale cero.
              </p>
            );
          }
          if (m.estado === "parcial") {
            const cuales = m.sinMedir.join(", ");
            return (
              <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-500">
                {m.sinMedir.length === 1
                  ? `La parte ${cuales} no tiene medida guardada`
                  : `Las partes ${cuales} no tienen medida guardada`}
                : lo que suma esta vuelta a la calma no es lo que se ve.
              </p>
            );
          }
          return null;
        })()}

        {componiendo === "cooldown" ? (
          <ComponerCalentamiento
            blockId={blockId}
            esCalentamiento={false}
            disciplineCode={blockDisciplineCode}
            measure={warmupMeasure}
            partesIniciales={partesDeLasSeries(cooldownSegments)}
            piezaActualId={cooldownId}
            /* La vuelta a la calma NO se escala (ver la nota de la ficha: no
               hay un ratio propio calibrado), así que tampoco tiene banda que
               enseñar. Pintarle la del calentamiento sería ponerle en boca un
               número que él no ha fijado. */
            banda={null}
            onCerrar={() => setComponiendo(null)}
          />
        ) : null}
      </div>
      </>
      )}

      {/* Se nombra lo que se va a soltar. «¿Seguro?» a secas no dice qué se
          pierde, y aquí lo que se pierde es una pieza que él eligió. */}
      <AlertDialog
        open={confirmandoCompleto !== null}
        onOpenChange={(abierto) => {
          if (!abierto) setConfirmandoCompleto(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Este bloque es el entreno completo?</AlertDialogTitle>
            <AlertDialogDescription>
              Se soltará lo que tiene puesto y el bloque pasará a ser la sesión entera.
              La pieza no se borra de tu biblioteca: solo se desengancha de este bloque,
              y puedes volver a ponérsela cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* Se NOMBRA lo que se suelta. «¿Seguro?» a secas no dice qué se
              pierde, y aquí lo que se pierde es una pieza que él eligió. */}
          <ul className="list-disc space-y-0.5 pl-5 text-sm">
            {(confirmandoCompleto ?? []).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmandoCompleto(null);
                void guardarCompleto(true);
              }}
            >
              Sí, es el entreno completo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
