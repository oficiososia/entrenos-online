/**
 * TUS PELDAÑOS — lo que el entrenador escribió, tal como lo escribió.
 *
 * ---------------------------------------------------------------------------
 * YA NO ES «LA ESCALERA DE PROGRESIÓN» (2026-08-20)
 * ---------------------------------------------------------------------------
 * Lo era, y era la protagonista de la ficha del bloque. Él la mandó fuera: «la
 * escalera de progresión va fuera», «la escalera es la interpretación de la
 * nueva rejilla — si pones la escalera y la rejilla, la escalera ya está dentro
 * de la rejilla». Y tiene razón en lo que dice: quién sube de quién, dónde está
 * el pico y cuánto sube cada paso lo cuenta la REJILLA
 * (`components/library/cell-matrix-panel.tsx`), que desde hoy va la primera.
 *
 * Lo que la rejilla NO cuenta —y por eso esto sigue vivo, debajo de ella— es SU
 * TEXTO. La rejilla escribe cada casilla en NUESTRO idioma (`22x400Z3 +
 * 1x200Z3`, `6x8'Z4`) y lo suyo (`22x400Z3 r=15"Z1 +200Z3`, `6x8' PZ4,
 * subiendo puerto`) solo asoma en el `title` de un enlace, al posar el ratón.
 * Medido en vivo el 2026-08-20 sobre los bloques 3, 21, 69 y 105: **de sus
 * peldaños, la rejilla no pinta NI UNO con su notación**. Esta tabla es el
 * único sitio donde su texto está escrito, entero y sin truncar — y por eso el
 * encargo de quitar la escalera no podía llevársela por delante.
 *
 * También cuelgan de aquí, y de ningún otro sitio:
 *   - Las anclas `#peldano-N` a las que enlaza cada casilla de la rejilla.
 *   - Copiar UN peldaño a TrainingPeaks con su calentamiento y su vuelta a la
 *     calma (`LadderCopyActions`). Lo de la rejilla es otra cosa: copia la
 *     CASILLA, que es el esqueleto sin descanso y sin calentamiento.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ SIGUE SIENDO UNA TABLA DENSA
 * ---------------------------------------------------------------------------
 * Una fila por peldaño, con el mismo idioma que la matriz del catálogo
 * (`components/library/catalog-sheet.tsx`): `table-fixed`,
 * `border-separate border-spacing-0`, `text-xs` y cabecera sticky. Antes era una
 * pila de tarjetas (`<ol className="space-y-2">`) que gastaba ~90px por peldaño
 * y obligaba a hacer scroll para comparar el peldaño 1 con el 10.
 *
 * (El fichero y el símbolo siguen llamándose `block-ladder-view` /
 * `BlockLadderView`: renombrarlos arrastraría los `scripts/eval/` que importan
 * `structureToPlainText` desde aquí, y eso es coste sin ganancia. Lo que cambió
 * es su papel en la pantalla, no su código.)
 *
 * ---------------------------------------------------------------------------
 * LA NOTACIÓN QUE SE PINTA ES LA SUYA (2026-08-18)
 * ---------------------------------------------------------------------------
 * Hasta hoy esta columna NO enseñaba lo que el entrenador escribió: enseñaba lo
 * que nosotros RE-DIBUJÁBAMOS desde `structure`. Y se medió lo que costaba, en
 * los 3.416 peldaños de la biblioteca:
 *
 *   - 1.157 peldaños perdían su anotación entre paréntesis. En el bloque 69 él
 *     escribió `4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)` y la tabla ponía
 *     `4×(50m + r=10") + 6×(200mZ6 + r=100m) + 12×(75mZ6 + r=25m)`: el `(95%RZ6)`
 *     — el ritmo al que quiere que se nade — desaparecía del todo.
 *   - 276 peldaños veían cambiados sus descansos: él marca `r=100Z1` (el
 *     descanso se nada suave) y salía `r=100m`, sin zona, mientras el trabajo
 *     salía en `Z6`. La fila contradecía su propio texto.
 *
 * El re-dibujado es NUESTRA lectura, no la suya. Ahora la columna pinta
 * `description` — su texto crudo, entero, con sus espacios (`whitespace-pre-wrap`)
 * y sin truncar. Nuestra lectura sigue disponible, pero en el `title`: al pasar
 * el ratón se ve qué entendimos, que es de donde salen el volumen y las zonas.
 *
 * ---------------------------------------------------------------------------
 * LAS CUENTAS: ENTERAS O «—» (2026-08-18)
 * ---------------------------------------------------------------------------
 * `summarizeWorkload` suma lo que encuentra. Eso está bien para lo que hace,
 * pero servido en una columna se convierte en una cifra falsa: un peldaño de
 * 3.200 m de natación medido solo por distancia ponía **«1 min»**, porque los
 * únicos `duration_s` del árbol eran los `r=10"` de la primera serie. Medido
 * sobre la población: **1.149 de 3.416 peldaños (33,6%)** enseñaban una duración
 * que solo sumaba los descansos cronometrados.
 *
 * Regla nueva, y es la de la casa: **un dato parcial servido como si fuera el
 * dato es peor que un hueco**. `knownTotalDuration` / `knownTotalDistance` solo
 * devuelven número cuando se puede saber entero; si no, la celda pone «—».
 * Y si NINGÚN peldaño de la escalera lo sabe, la columna entera no se pinta:
 * una columna con diez «—» es la misma ausencia de información que una columna
 * con diez veces el mismo valor.
 *
 * ---------------------------------------------------------------------------
 * Y LA OTRA MITAD DE ESA MISMA REGLA: LO CONSTANTE (2026-08-18)
 * ---------------------------------------------------------------------------
 * Esa última frase estaba escrita y solo se aplicaba a la mitad vacía. En el
 * bloque 3 la columna `Volumen` dice «9 km» diez veces y `Zonas` dice «Z3» diez
 * veces: una columna que vale lo mismo en TODAS las filas no distingue una fila
 * de otra, que es lo único que una columna hace. **Ese dato se dice UNA vez,
 * arriba, y la columna desaparece** — el ancho se lo lleva la notación, que es
 * lo que él lee.
 *
 * Se colapsa solo con DOS O MÁS peldaños: con uno «constante» no significa nada
 * (no hay con qué comparar) y esconder su única cifra sería quitar el dato, no
 * el ruido.
 *
 * `Zonas` lleva además una condición extra: solo se colapsa si además de ser
 * igual en todas las filas es de UNA sola zona de trabajo. Un peldaño multi-zona
 * (`Z2+Z6`) es justo el que más necesita leerse fila a fila, y la barra reparte
 * proporciones que sí cambian aunque los códigos coincidan.
 *
 * ---------------------------------------------------------------------------
 * COLUMNAS QUE SE FUERON (2026-08-18)
 * ---------------------------------------------------------------------------
 * - **Origen.** Pintaba un badge por fila con el linaje. Como 3.064 de 3.416
 *   peldaños (89,7%) tienen `source` NULL, eso era la palabra «Sin determinar»
 *   en rojo repetida fila tras fila — en 302 de 337 escaleras (89,6%) en TODAS
 *   sus filas. Decisión del entrenador: aquí no hay dueños. Lo único de esa
 *   columna que era información de verdad — «este peldaño deriva del #N», que
 *   solo pasa en el 9,2% — se pinta ahora en línea detrás de la notación.
 * - **Continuidad.** Tres puntos de colores más una leyenda al pie para
 *   descifrarlos. Es una re-derivación por máquina de algo que ahora se lee
 *   directamente en su notación: `9x300 R=100Z1` ya dice que son nueve series.
 *   (Honestidad sobre el recorte: la continuidad NO era constante en todas las
 *   escaleras, solo en el 40,1%. Se va por lenguaje de máquina, no por vacía.)
 * - **El badge de estado por fila.** Diez pastillas ámbar diciendo lo mismo no
 *   informan de nada. Se dice UNA vez, al pie, en una línea sin color de alarma.
 *
 * ---------------------------------------------------------------------------
 * LOS BOTONES DE COPIAR, AL POSARSE (2026-08-18)
 * ---------------------------------------------------------------------------
 * Dos por fila × diez filas = **veinte botones permanentes** en una tabla que él
 * está LEYENDO. Ahora aparecen al pasar por encima de la fila, como ya se hacía
 * en la rejilla (`components/library/copiar-casilla.tsx`). `focus-within` no es
 * opcional: sin él, quien navegue con el tabulador no podría alcanzarlos nunca.
 *
 * Lo que sí se conserva:
 * - Ancla `#peldano-N` por fila (los enlaces «derivado de #N» y el panel de
 *   Versiones siguen saltando a la fila correcta).
 * - Marca de «pico» en el último peldaño (tinte de fila + etiqueta en línea).
 * - Reparto por zona dentro del peldaño (`ZoneSplitBar` → `sessionZoneSplit`).
 * - Copiar para TrainingPeaks por peldaño (`LadderCopyActions`).
 */

import * as React from "react";

import { LadderCopyActions } from "@/components/library/ladder-copy-actions";
import type {
  DisciplineCode,
  TrainingPeaksDual,
} from "@/lib/workouts/trainingpeaks-format";
import {
  ZoneSplitBar,
  describeZoneSplit,
  summarizeZoneSplit,
} from "@/components/domain/zone-split-bar";
import {
  sessionZoneSplit,
  type SessionZoneSplit,
} from "@/lib/workouts/session-zone-split";
import {
  resolveLineages,
  type ResolvedLineage,
} from "@/lib/library/version-lineage";
import {
  isValidStructure,
  type WorkoutStructure,
  type Step,
} from "@/lib/workouts/structure";
import type { StructureStatus } from "@/lib/workouts/structure";
import { formatVolume } from "@/lib/format";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface LadderRung {
  id: number;
  variation_index: number;
  /** SU texto, tal como lo tecleó. Es lo que se pinta en la columna Notación. */
  description: string | null;
  structure: unknown;
  structure_status: StructureStatus | null;
  /** Workout base del que deriva esta variación (IA/voz). NULL = raíz/catálogo. */
  parent_workout_id?: number | null;
  /** Origen: 'coach' | 'llm_variation' | 'voice'. NULL = base/histórico. */
  source?: string | null;
}

interface BlockLadderViewProps {
  rungs: LadderRung[];
  /** Código de disciplina para contextualizar el volumen (p.ej. "natacion"). */
  disciplineCode?: string;
  /**
   * La ZONA DE LA CELDA a la que pertenece este bloque (`"Z7"`). No es
   * decoración: es lo que permite medir las zonas como las mide el motor —
   * heredarla en los pasos de trabajo que él dejó mudos porque ya estaba dicha
   * en la celda. Sin ella la columna vuelve a leer solo lo escrito, que es el
   * defecto que enseñó con el bloque 214. Ver `zonasDelPeldano`.
   */
  zoneCode?: string | null;
  /**
   * Calentamiento/vuelta a la calma POR DEFECTO de este bloque (resueltos a
   * texto server-side desde `workout_blocks.default_warmup_session_id`/
   * `_cooldown_session_id`). Es UN valor para TODA la escalera: hoy no existe
   * un calentamiento por peldaño (variation_index) — ver nota en
   * `LadderCopyActions`. `null`/`undefined` = sin asociar, no se inventa uno.
   */
  warmupPiece?: TrainingPeaksDual | null;
  cooldownPiece?: TrainingPeaksDual | null;
}

/* -------------------------------------------------------------------------- */
/* Cuentas: enteras o nada                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Recorre los pasos que el atleta HACE (todo menos los `repeat`, que son
 * envoltorios), expandidos por las repeticiones de sus padres.
 */
function walkPayload(
  steps: Step[],
  multiplier: number,
  fn: (step: Step, multiplier: number) => void,
): void {
  for (const step of steps) {
    if (step.type === "repeat") {
      if (step.children) {
        walkPayload(step.children, multiplier * (step.reps ?? 1), fn);
      }
      continue;
    }
    fn(step, multiplier);
  }
}

/**
 * Duración total del peldaño, **o `null` si no se puede saber entera**.
 *
 * Todo paso que no sea un `repeat` ocupa tiempo del atleta: nadar una serie,
 * descansar, hacer una rampa. Si UNO SOLO de ellos está medido en distancia y
 * no declara `duration_s`, no hay forma de saber cuánto dura sin un ritmo — y
 * aquí no tenemos ritmo. La suma de los que sí lo declaran no es «la duración»:
 * es un trozo de la duración, y servirlo como el total es el defecto que se
 * está arreglando (3.200 m de nado saliendo como «1 min»).
 */
export function knownTotalDuration(structure: unknown): number | null {
  if (!isValidStructure(structure)) return null;
  let total = 0;
  let hueco = false;
  walkPayload((structure as WorkoutStructure).steps, 1, (step, multiplier) => {
    if (step.duration_s !== undefined) total += step.duration_s * multiplier;
    else hueco = true;
  });
  if (hueco || total <= 0) return null;
  return total;
}

/**
 * Distancia total del peldaño, **o `null` si no se puede saber entera**.
 *
 * Ojo a la asimetría con la duración, que no es un descuido: un descanso
 * CRONOMETRADO (`r=10"`) aporta 0 m y eso es CIERTO — durante la pausa no se
 * avanza. En cambio un ESFUERZO cronometrado (`5'Z1` dentro de una sesión de
 * piscina) sí son metros que no sabemos contar, y ahí la suma se queda corta.
 * Solo 10 de los 3.416 peldaños mezclan así, pero la regla es la misma.
 */
export function knownTotalDistance(structure: unknown): number | null {
  if (!isValidStructure(structure)) return null;
  let total = 0;
  let esfuerzosMedidos = 0;
  let hueco = false;
  walkPayload((structure as WorkoutStructure).steps, 1, (step, multiplier) => {
    if (step.distance_m !== undefined) {
      total += step.distance_m * multiplier;
      if (step.type === "interval") esfuerzosMedidos++;
    } else if (step.type !== "rest") {
      hueco = true;
    }
  });
  if (esfuerzosMedidos === 0 || hueco || total <= 0) return null;
  return total;
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                          */
/* -------------------------------------------------------------------------- */

function fmtDuration(s: number): string {
  if (s < 60) return `${s}"`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m}'` : `${m}'${rem}"`;
}

function fmtTotalDuration(totalS: number): string | null {
  if (totalS <= 0) return null;
  if (totalS < 3600) {
    const m = Math.round(totalS / 60);
    return m > 0 ? `${m} min` : null;
  }
  const h = Math.floor(totalS / 3600);
  const m = Math.round((totalS % 3600) / 60);
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}

/**
 * En METROS CRUDOS, como el resto de la aplicación desde el 2026-08-29.
 *
 * Esto escribía `9 km` / `4.5 km` mientras la tarjeta del calendario y el mapa
 * del catálogo, alimentados por `formatVolume`, decían del MISMO bloque
 * `9000 m`. Dos convenciones para el mismo número, en el mismo trabajo.
 *
 * Sigue devolviendo `null` —y no `"—"`— por debajo de 1: la escalera usa ese
 * `null` para OCULTAR la columna entera cuando ningún peldaño sabe la cifra.
 */
function fmtVolume(m: number): string | null {
  if (m <= 0) return null;
  return formatVolume(m);
}

/* -------------------------------------------------------------------------- */
/* Legacy "blocks" structure shape                                             */
/* -------------------------------------------------------------------------- */

interface LegacyBlock {
  reps: number;
  zone: string;
  duration_s: number | null;
  volume_m: number | null;
}

/**
 * La forma ANTIGUA (`{ blocks: [...] }`, la del editor de piezas modular) NO es
 * `WorkoutStructure`. La detectamos aparte para no caer siempre al fallback de
 * `description` en las piezas viejas.
 */
function asLegacyBlocks(structure: unknown): LegacyBlock[] | null {
  if (
    typeof structure === "object" &&
    structure !== null &&
    Array.isArray((structure as Record<string, unknown>).blocks)
  ) {
    const { blocks } = structure as { blocks: LegacyBlock[] };
    return blocks.length > 0 ? blocks : null;
  }
  return null;
}

function legacyMeasure(b: LegacyBlock): string {
  const dur = b.duration_s != null ? fmtDuration(b.duration_s) : null;
  const vol = b.volume_m != null ? `${b.volume_m}m` : null;
  return dur ?? vol ?? "?";
}

/* -------------------------------------------------------------------------- */
/* Structure → texto plano (NUESTRA lectura, la del `title`)                   */
/* -------------------------------------------------------------------------- */

function renderSteps(steps: Step[]): string {
  return steps.map(renderStep).filter(Boolean).join(" + ");
}

/**
 * `PZ5` cuando el objetivo se mide en VATIOS, `Z5` cuando en pulso.
 *
 * En su notación de ciclismo son dos prescripciones distintas, y este texto es
 * el que le dice «lo que hemos entendido»: escribir `Z5` donde él puso `PZ5` no
 * es abreviar, es decirle que entendimos otra cosa. La misma razón por la que
 * `stringify.ts` lleva su propio `formatTarget`.
 */
function zonaConMetrica(t: Step["target"]): string {
  if (!t?.zone) return "";
  return t.metric === "power" ? `P${t.zone}` : t.zone;
}

function medidaDe(step: Step): string | null {
  if (step.distance_m != null) return `${step.distance_m}m`;
  if (step.duration_s != null) return fmtDuration(step.duration_s);
  return null;
}

/**
 * Sus palabras pegadas al esfuerzo — «de pie», «sentado», «al 100%».
 *
 * Viven en DOS cajones: `note` (como las guardó el parser viejo) y
 * `target.modifier` (donde `structure.ts` dice que van y donde las deja el
 * parser de hoy). Este texto es el que le dice «lo que hemos entendido», así
 * que leer solo uno de los dos hacía desaparecer de la pantalla justo lo que
 * distingue un `10"Z7 de pie` de un `10"Z7 sentado`: su peldaño 4 del bloque
 * 215 se resumía como `3×(2×40"Z7 + 10"Z7 + 30"Z7 …)`, dos esfuerzos que ahí
 * parecían el mismo. Son 430 peldaños suyos con modificador.
 */
function calificadoresDe(step: Step): string {
  const partes = [step.target?.modifier, step.note].filter(
    (x): x is string => Boolean(x?.trim()),
  );
  // Sin duplicar: tras un re-parseo la misma palabra puede estar en los dos.
  const unicas = [...new Set(partes.map((x) => x.trim()))];
  return unicas.length ? ` ${unicas.join(" ")}` : "";
}

function renderStep(step: Step): string {
  switch (step.type) {
    case "repeat": {
      const reps = step.reps ?? 1;
      const children = step.children ?? [];
      if (children.length === 1) {
        return `${reps}×${renderStep(children[0])}`;
      }
      return `${reps}×(${renderSteps(children)})`;
    }
    case "interval": {
      return `${medidaDe(step) ?? "?"}${zonaConMetrica(step.target)}${calificadoresDe(step)}`;
    }
    case "rest": {
      /* El descanso abierto («r’: la bajada») se guardó con `distance_m: 1` de
         relleno; pintarlo como `r=1m` le diría que baja UN metro. Cuando la
         medida es ese relleno y hay palabra suya, manda la palabra. */
      const relleno = step.distance_m === 1 && step.duration_s == null;
      const califica = calificadoresDe(step).trim();
      if (relleno && califica) return `r=${califica}`;
      return `r=${medidaDe(step) ?? "?"}${calificadoresDe(step)}`;
    }
    case "ramp": {
      /* La rampa lleva su DURACIÓN como cualquier otro esfuerzo: sus
         `8’ progresivos PZ3 a PZ6` se leían aquí como `prog. Z3→Z6` — sin los
         ocho minutos y con la potencia convertida en pulso. Eran sus 59
         rampas del catálogo, las 59. */
      const from = zonaConMetrica(step.ramp_from);
      const to = zonaConMetrica(step.ramp_to);
      const medida = medidaDe(step);
      const cuerpo = from && to ? `prog. ${from}→${to}` : "prog.";
      /* La nota de la rampa ES la frase que el parser consumió («progresivos
         PZ3 a PZ6»), así que repetirla detrás de `prog. PZ3→PZ6` sería decir
         lo mismo dos veces. Solo se añade lo que la frase no dice ya. */
      const extra = step.note?.trim();
      const sobra = !extra || /progresiv|prog\b/i.test(extra);
      return `${medida ? `${medida} ` : ""}${cuerpo}${sobra ? "" : ` ${extra}`}`;
    }
    default:
      return "";
  }
}

/**
 * Texto plano de NUESTRA lectura de la estructura. Ya NO es lo que se pinta en
 * la columna — eso es su `description`. Vive en el `title` de la celda (para
 * que se pueda ver de dónde salen el volumen y las zonas) y sirve de red por si
 * un peldaño llegara sin texto suyo.
 */
export function structureToPlainText(
  structure: unknown,
  description: string | null,
): string {
  const legacy = asLegacyBlocks(structure);
  if (legacy) {
    return legacy
      .map((b) => `${b.reps}×${legacyMeasure(b)} ${b.zone}`.trim())
      .join(" + ");
  }
  if (isValidStructure(structure)) {
    const text = renderSteps((structure as WorkoutStructure).steps);
    if (text) return text;
  }
  return description ?? "Sin descripción";
}

/**
 * Lo que se PINTA en la columna Notación: su texto, tal cual. Solo si el
 * peldaño llegara sin texto se cae a nuestra lectura (hoy, 0 de 3.416).
 */
export function coachNotation(
  description: string | null,
  structure: unknown,
): string {
  const suyo = (description ?? "").trim();
  if (suyo) return suyo;
  return structureToPlainText(structure, description);
}

/* -------------------------------------------------------------------------- */
/* Columnas constantes por construcción                                        */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* LA ZONA QUE SE PINTA ES LA MEDIDA, NO LA ESCRITA (2026-08-20)               */
/* -------------------------------------------------------------------------- */

/**
 * EL DEFECTO, EN SUS PALABRAS: «mira esto por ejemplo», señalando el bloque 214
 * (natación · Z7 · N10), donde la columna `Zonas` ponía «—» en OCHO de sus diez
 * peldaños y la barra salía gris.
 *
 * La causa no es suya: él no repite la zona cuando ya está en la celda. `10x50
 * c/1'` dentro de un bloque de Z7 es Z7 y escribirlo otra vez sobra. Solo el
 * peldaño 3 (`2x(3x75 Z7 …)`) y el 10 (`4x100z7 …`) la escriben.
 *
 * Y el motor YA lo resuelve: `canInheritZone` (`lib/workouts/hardness.ts`)
 * hereda la zona de la celda para los pasos de TRABAJO mudos, con un guard de
 * unanimidad. Esta tabla leía las zonas ESCRITAS en la estructura en vez de
 * preguntar por la medida — el defecto de la casa: el motor sabe y la pantalla
 * no le pregunta.
 *
 * MEDIDO SOBRE EL CATÁLOGO ENTERO (3.416 peldaños, 475 escaleras,
 * `scripts/eval/_zonas-heredadas-medir.ts` (archivo 2026-10-11-scripts-versionados)):
 *
 *   - 454 peldaños (13,3%) van MUDOS y heredan.
 *   - 457 (13,4%) salían «—»; la herencia resuelve 415 de ellos.
 *   - Tras heredar, 415 de 475 escaleras (87,4%) tienen la MISMA zona en todas
 *     sus filas → la columna se colapsa sola por la regla que ya existe, y la
 *     zona se dice UNA vez arriba.
 *   - Quedan 60 escaleras (12,6%) con alguna fila en CONFLICTO. Ésas son las
 *     únicas donde la columna informa, que era la sospecha: **lo informativo es
 *     el conflicto**, no la coincidencia.
 *
 * ---------------------------------------------------------------------------
 * DÓNDE DEBERÍA VIVIR ESTA REGLA, Y POR QUÉ ESTÁ AQUÍ
 * ---------------------------------------------------------------------------
 * `puedeHeredarLaZonaDeLaCelda` es una COPIA de `canInheritZone`
 * (`lib/workouts/hardness.ts`), que no se exporta. El arreglo bueno es que
 * `sessionZoneSplit` acepte `cellZone` y use ESE guard, exportado una sola vez;
 * entonces la barra, esta tabla y cualquier otro consumidor medirían igual sin
 * copiar nada. Ese cambio es de `lib/**` y quedaba fuera del encargo, así que
 * aquí queda la copia con dos amarres para que no diverja en silencio:
 *   1. La regla escrita al lado de la del motor, palabra por palabra.
 *   2. Un test que la contrasta CONTRA `measureHardness` — la superficie
 *      pública del motor — en los dos casos que el propio motor documenta
 *      (nado Z7 unánime hereda; el `(95%RZ6)` de los bloques 69-72 no).
 */

/** `"Z4"` → `4`. `null` para cualquier otra cosa. Igual que el motor. */
function rangoDeZona(zona: string): number | null {
  const m = /^Z(\d+)$/i.exec(zona.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * ¿Pueden los pasos de TRABAJO mudos heredar la zona de la celda? Guard de
 * unanimidad, copiado de `canInheritZone`:
 *
 *   1. Sin zona de celda no hay herencia.
 *   2. Se hereda solo si TODOS los pasos no-`rest` que declaran zona declaran
 *      EXACTAMENTE la de la celda (cierto de vacío si ninguno la declara).
 *   3. Una zona irreconocible en un paso de trabajo también bloquea.
 *   4. Los `rest` ni votan ni heredan: un descanso es descanso.
 */
export function puedeHeredarLaZonaDeLaCelda(
  steps: readonly Step[],
  zonaCelda: string | null | undefined,
): boolean {
  if (!zonaCelda) return false;
  const rango = rangoDeZona(zonaCelda);
  if (rango === null) return false;
  let unanime = true;
  const visitar = (lista: readonly Step[]) => {
    for (const s of lista) {
      if (!unanime) return;
      if (s.type !== "rest") {
        const z = s.target?.zone;
        if (typeof z === "string" && rangoDeZona(z) !== rango) {
          unanime = false;
          return;
        }
      }
      if (s.children) visitar(s.children);
    }
  };
  visitar(steps);
  return unanime;
}

/**
 * Las zonas de TRABAJO que él escribió y que NO son la de la celda. Vacío si no
 * hay conflicto. Es la otra mitad de la misma pregunta: cuando esto trae algo,
 * `puedeHeredarLaZonaDeLaCelda` es false y el peldaño se mide por lo suyo.
 */
export function zonasEscritasEnConflicto(
  structure: unknown,
  zonaCelda: string | null | undefined,
): string[] {
  if (!isValidStructure(structure) || !zonaCelda) return [];
  const rango = rangoDeZona(zonaCelda);
  if (rango === null) return [];
  const fuera = new Set<string>();
  const visitar = (lista: readonly Step[]) => {
    for (const s of lista) {
      if (s.type !== "rest") {
        const z = s.target?.zone;
        if (typeof z === "string" && rangoDeZona(z) !== rango) fuera.add(z.trim().toUpperCase());
      }
      if (s.children) visitar(s.children);
    }
  };
  visitar((structure as WorkoutStructure).steps);
  return [...fuera].sort();
}

/**
 * El árbol con la zona de la celda ESTAMPADA en los pasos de trabajo mudos.
 * Clona: la `structure` que llega es la de la fila y no se toca.
 *
 * Se hace así —transformar la entrada y dejar que `sessionZoneSplit` agregue—
 * en vez de reimplementar el reparto: la aritmética (expandir `repeat`, partir
 * rampas, elegir unidad) sigue viviendo en un sitio solo.
 */
function conZonaHeredada(steps: readonly Step[], zonaCelda: string): Step[] {
  return steps.map((s) => {
    const hijos = s.children ? conZonaHeredada(s.children, zonaCelda) : undefined;
    const mudo = s.type !== "rest" && s.target?.zone === undefined;
    return {
      ...s,
      ...(hijos ? { children: hijos } : null),
      ...(mudo ? { target: { ...s.target, zone: zonaCelda } } : null),
    };
  });
}

/** Lo que la fila necesita saber de sus zonas, resuelto una sola vez. */
export interface ZonasDelPeldano {
  /** El reparto ya con la herencia aplicada. `null` = no hay nada que repartir. */
  split: SessionZoneSplit | null;
  /** true si la zona de la celda se ha metido en algún paso mudo. */
  heredada: boolean;
  /** Las zonas suyas que contradicen la de la celda (vacío = sin conflicto). */
  enConflicto: string[];
}

export function zonasDelPeldano(
  structure: unknown,
  zonaCelda?: string | null,
): ZonasDelPeldano {
  if (!isValidStructure(structure)) {
    return { split: null, heredada: false, enConflicto: [] };
  }
  const steps = (structure as WorkoutStructure).steps;
  const enConflicto = zonasEscritasEnConflicto(structure, zonaCelda);
  const puede = puedeHeredarLaZonaDeLaCelda(steps, zonaCelda);
  // «Hereda» solo si además hay algún mudo al que heredarle: un peldaño que ya
  // escribe su zona en todos los pasos no está heredando nada, y decir que sí
  // en el `title` sería atribuirnos una lectura que no hemos hecho.
  const hayMudos = (function busca(lista: readonly Step[]): boolean {
    for (const s of lista) {
      if (s.type !== "rest" && s.target?.zone === undefined && !s.children) return true;
      if (s.children && busca(s.children)) return true;
    }
    return false;
  })(steps);
  const heredada = puede && hayMudos && !!zonaCelda;
  const efectivos = heredada ? conZonaHeredada(steps, zonaCelda!) : steps;
  const split = sessionZoneSplit({
    ...(structure as WorkoutStructure),
    steps: efectivos as Step[],
  });
  return { split: split.total > 0 ? split : null, heredada, enConflicto };
}

/**
 * Las ZONAS DE TRABAJO que pinta la columna `Zonas`, como texto comparable
 * (`"Z3"`, `"Z2+Z6"`, `""` si no hay ninguna). Es exactamente lo que
 * `ZoneSplitBar` escribe al lado de la barra, así que comparar esto es comparar
 * lo que se lee en pantalla.
 *
 * Con `zonaCelda` mide como mide el motor: hereda la zona de la celda en los
 * pasos mudos. Sin ella se comporta como siempre (y sigue habiendo llamadas
 * así: medir un peldaño suelto, fuera de su celda, no puede inventarse una).
 */
export function zonasDeTrabajo(structure: unknown, zonaCelda?: string | null): string {
  const { split } = zonasDelPeldano(structure, zonaCelda);
  if (!split) return "";
  return summarizeZoneSplit(split).workZones.join("+");
}

/**
 * ¿Vale lo mismo en todas las filas? Con menos de dos filas la respuesta es
 * SIEMPRE `false`: «constante» exige algo con lo que comparar, y esconder la
 * única cifra de un peldaño suelto sería quitar el dato en vez del ruido.
 */
export function esConstante<T>(valores: readonly T[]): boolean {
  return valores.length >= 2 && valores.every((v) => v === valores[0]);
}

/**
 * Lo que se dice UNA vez arriba en lugar de repetirlo fila a fila. Devuelve los
 * trozos ya formateados y en el orden en que iban las columnas.
 */
export function resumenDeLoConstante({
  volumen,
  duracion,
  zonas,
}: {
  volumen: string | null;
  duracion: string | null;
  zonas: string | null;
}): string[] {
  return [volumen, duracion, zonas].filter((t): t is string => t != null && t !== "");
}

/* -------------------------------------------------------------------------- */
/* Aviso de cuentas incompletas (UNA línea al pie, no diez pastillas)          */
/* -------------------------------------------------------------------------- */

/** True cuando de ese peldaño no sacamos las cuentas enteras. */
function cuentasIncompletas(status: StructureStatus | null): boolean {
  return status != null && status !== "parsed" && status !== "manual";
}

/**
 * Nombra SOLO las cuentas que están en pantalla. Si la escalera no pinta la
 * columna de Volumen (todo el ciclismo, p.ej.), decir «su volumen puede
 * quedarse corto» manda a buscar una columna que no existe.
 *
 * Devuelve la frase ENTERA, adjetivo incluido, porque la concordancia depende
 * de la lista: «volumen» es masculino y arrastra el plural a «cortos», pero
 * «su duración y sus zonas» son las dos femeninas y piden «cortas».
 */
export function cuentasEnJuego(
  showVolume: boolean,
  showDuration: boolean,
  /** Desde que `Zonas` también se colapsa cuando es constante, puede no estar. */
  showZones = true,
): string {
  const partes: string[] = [];
  if (showVolume) partes.push("su volumen");
  if (showDuration) partes.push("su duración");
  if (showZones) partes.push("sus zonas");
  // Sin ninguna columna de cuentas en pantalla, lo que se queda corto es lo que
  // se ha dicho arriba una sola vez: nombrarlo es lo honesto.
  if (partes.length === 0) return "las cuentas de arriba pueden quedarse cortas";

  // NÚMERO. Un solo sujeto va en singular… salvo «sus zonas», que ya es plural
  // por sí mismo. Antes esto decía siempre «pueden», y desde que la columna de
  // zonas también se colapsa el caso de un sujeto único es real: el bloque 69
  // enseñaba «su volumen pueden quedarse cortos».
  const soloZonas = partes.length === 1 && partes[0] === "sus zonas";
  const plural = partes.length > 1 || soloZonas;
  // GÉNERO. «volumen» es masculino y arrastra el plural a «cortos»; «duración»
  // y «zonas» son femeninas. Con un solo sujeto manda ese sujeto.
  const masculino = showVolume;
  const adjetivo = masculino
    ? plural
      ? "cortos"
      : "corto"
    : plural
      ? "cortas"
      : "corta";
  const verbo = plural ? "pueden" : "puede";
  const sujeto =
    partes.length === 1
      ? partes[0]
      : `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}`;
  return `${sujeto} ${verbo} quedarse ${adjetivo}`;
}

/* -------------------------------------------------------------------------- */
/* Rung index circle ①②③…                                                    */
/* -------------------------------------------------------------------------- */

/** Circled number: ①-⑩ via Unicode, ⑪+ via plain text fallback. */
const CIRCLED: Record<number, string> = {
  1: "①", 2: "②", 3: "③", 4: "④", 5: "⑤",
  6: "⑥", 7: "⑦", 8: "⑧", 9: "⑨", 10: "⑩",
};

function RungIndex({ n }: { n: number }) {
  const ch = CIRCLED[n] ?? null;
  if (ch) {
    return (
      <span
        className="select-none text-base leading-none text-muted-foreground"
        aria-label={`Peldaño ${n}`}
      >
        {ch}
      </span>
    );
  }
  return (
    <span
      className="inline-flex size-5 items-center justify-center rounded-full border text-xs font-semibold text-muted-foreground"
      aria-label={`Peldaño ${n}`}
    >
      {n}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Single rung (una fila densa)                                                */
/* -------------------------------------------------------------------------- */

const COPYABLE_DISCIPLINES = new Set<DisciplineCode>([
  "natacion",
  "ciclismo",
  "carrera",
]);

function asCopyableDiscipline(v: string | undefined): DisciplineCode | null {
  return v && COPYABLE_DISCIPLINES.has(v as DisciplineCode)
    ? (v as DisciplineCode)
    : null;
}

/** Celda base: densidad de la matriz del catálogo (py-1, text-xs, borde inferior). */
const CELL = "border-b px-2 py-1 align-top";

function LadderRungRow({
  rung,
  isPeak,
  disciplineCode,
  zoneCode,
  lineage,
  showVolume,
  showDuration,
  showZones,
  warmupPiece,
  cooldownPiece,
}: {
  rung: LadderRung;
  isPeak: boolean;
  disciplineCode?: string;
  zoneCode?: string | null;
  lineage?: ResolvedLineage;
  showVolume: boolean;
  showDuration: boolean;
  showZones: boolean;
  warmupPiece?: TrainingPeaksDual | null;
  cooldownPiece?: TrainingPeaksDual | null;
}) {
  const structure = rung.structure as unknown;
  const copyDiscipline = asCopyableDiscipline(disciplineCode);

  const totalVol = fmtVolumeOrNull(knownTotalDistance(structure));
  const totalDur = fmtDurationOrNull(knownTotalDuration(structure));

  const parentVariationIndex = lineage?.parentVariationIndex ?? null;
  const notacion = coachNotation(rung.description, structure);
  const nuestraLectura = structureToPlainText(structure, rung.description);

  // Las zonas, medidas como las mide el motor (con herencia de la celda).
  const zonas = zonasDelPeldano(structure, zoneCode);

  return (
    <tr
      id={`peldano-${rung.variation_index}`}
      className={cn(
        // `group/fila` es lo que engancha los botones de copiar: sin posarse
        // encima (o llegar con el tabulador) no se pintan.
        "group/fila scroll-mt-16 transition-colors hover:bg-accent/40",
        isPeak && "bg-amber-50/50 dark:bg-amber-900/10",
      )}
    >
      {/* Nº */}
      <td className={cn(CELL, "text-center")}>
        <RungIndex n={rung.variation_index} />
      </td>

      {/* Notación — SU texto, entero, tal como lo tecleó. Envuelve en vez de
          truncar: nada de lo suyo se esconde detrás de un `title` ni de un
          scroll lateral. Nuestra lectura va en el `title`, etiquetada como
          nuestra, porque es de donde salen el volumen y las zonas. */}
      <td
        className={cn(CELL, "font-mono leading-snug text-foreground")}
        title={`Lo que hemos entendido: ${nuestraLectura}`}
      >
        <span className="whitespace-pre-wrap break-words">{notacion}</span>
        {/* Los espacios explícitos importan: sin ellos «…r=100Z1» y «pico»
            quedan pegados al copiar la fila o al leerla un lector de pantalla,
            aunque en pantalla el margen los separe. */}
        {isPeak ? (
          <>
            {" "}
            <span className="whitespace-nowrap text-xs font-medium text-amber-700 dark:text-amber-500">
              pico
            </span>
          </>
        ) : null}
        {parentVariationIndex != null ? (
          <>
            {" "}
            <a
              href={`#peldano-${parentVariationIndex}`}
              className="whitespace-nowrap text-xs text-muted-foreground underline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center hover:text-foreground hover:underline"
            >
              sale del {parentVariationIndex}
            </a>
          </>
        ) : null}
      </td>

      {/* Volumen */}
      {showVolume ? (
        <td
          className={cn(
            CELL,
            "text-right font-mono tabular-nums",
            totalVol ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {totalVol ?? "—"}
        </td>
      ) : null}

      {/* Duración */}
      {showDuration ? (
        <td
          className={cn(
            CELL,
            "text-right font-mono tabular-nums",
            totalDur ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {totalDur ?? "—"}
        </td>
      ) : null}

      {/* Zonas — el reparto de dosis DENTRO del peldaño, con la zona de la
          celda ya heredada donde él no la escribió. La celda dice UNA zona;
          esto dice de qué está hecha. Ver `zonasDelPeldano` y `ZoneSplitBar`.

          El `title` DICE DE QUIÉN ES LA ZONA. Es la misma regla que la columna
          de notación: lo suyo se pinta, y lo que hemos deducido nosotros va
          etiquetado como nuestro. Sin eso, una zona heredada se leería como si
          la hubiera escrito él. */}
      {showZones ? (
        <td className={cn(CELL, "overflow-hidden")}>
          {zonas.split ? (
            <ZoneSplitBar
              split={zonas.split}
              className="max-w-full"
              title={tituloDelReparto(zonas, zoneCode)}
            />
          ) : (
            <ZoneSplitBar className="max-w-full" />
          )}
        </td>
      ) : null}

      {/* Acciones — al posarse en la fila, no siempre. Mismo patrón que la
          rejilla (`copiar-casilla.tsx`), `focus-within` incluido. En iPad no
          hay hover: con puntero grueso se ven siempre. */}
      <td className={cn(CELL, "text-right")}>
        {copyDiscipline ? (
          <LadderCopyActions
            structure={structure}
            description={rung.description}
            disciplineCode={copyDiscipline}
            warmup={warmupPiece}
            cooldown={cooldownPiece}
            className="justify-end opacity-0 transition-opacity focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 group-hover/fila:opacity-100 pointer-coarse:opacity-100"
          />
        ) : null}
      </td>
    </tr>
  );
}

/**
 * El `title` de la celda de zonas: el reparto de siempre, y DELANTE de quién es
 * la zona cuando no la escribió él. Tres frases posibles y ninguna en color de
 * alarma: la de arriba es información, no un aviso.
 */
function tituloDelReparto(zonas: ZonasDelPeldano, zonaCelda?: string | null): string {
  const detalle = zonas.split ? describeZoneSplit(summarizeZoneSplit(zonas.split)) : "";
  if (zonas.enConflicto.length > 0) {
    return `Escribiste ${zonas.enConflicto.join(" y ")} y esta celda es ${zonaCelda}: aquí no heredamos nada, se mide por lo tuyo. ${detalle}`;
  }
  if (zonas.heredada) {
    return `${zonaCelda} la pone la celda: no la escribiste en este peldaño. ${detalle}`;
  }
  return detalle;
}

function fmtVolumeOrNull(m: number | null): string | null {
  return m == null ? null : fmtVolume(m);
}

function fmtDurationOrNull(s: number | null): string | null {
  return s == null ? null : fmtTotalDuration(s);
}

/* -------------------------------------------------------------------------- */
/* Public component                                                            */
/* -------------------------------------------------------------------------- */

const HEAD_CELL =
  "sticky top-0 z-10 border-b bg-background px-2 py-1.5 text-xs font-medium text-foreground/70";

export function BlockLadderView({
  rungs,
  disciplineCode,
  zoneCode,
  warmupPiece,
  cooldownPiece,
}: BlockLadderViewProps) {
  if (rungs.length === 0) {
    return (
      <p className="rounded-lg border border-dashed bg-muted/20 px-4 py-6 text-center text-sm italic text-muted-foreground">
        Este bloque no tiene peldaños aún.
      </p>
    );
  }

  const sorted = [...rungs].sort(
    (a, b) => a.variation_index - b.variation_index,
  );
  const peakIndex = sorted[sorted.length - 1].variation_index;

  // Una columna de cuentas solo se pinta si ALGÚN peldaño la sabe. Si ninguno,
  // sería una fila de diez «—»: el mismo vacío que una columna constante, y el
  // sitio lo necesita la notación.
  const volumenes = sorted.map((r) => knownTotalDistance(r.structure));
  const duraciones = sorted.map((r) => knownTotalDuration(r.structure));
  const zonas = sorted.map((r) => zonasDeTrabajo(r.structure, zoneCode));

  const algunVolumen = volumenes.some((v) => v != null);
  const algunaDuracion = duraciones.some((v) => v != null);

  // …y tampoco se pinta si vale LO MISMO en todas: ahí no distingue una fila de
  // otra, que es lo único que una columna hace. El dato no se pierde — sube a la
  // línea de arriba, dicho una vez.
  const volumenConstante = algunVolumen && esConstante(volumenes);
  const duracionConstante = algunaDuracion && esConstante(duraciones);
  // Multi-zona se queda SIEMPRE: los códigos pueden coincidir y las
  // proporciones de la barra no, y es la fila que más se lee.
  const zonaConstante =
    esConstante(zonas) && zonas[0] !== "" && !zonas[0].includes("+");

  const showVolume = algunVolumen && !volumenConstante;
  const showDuration = algunaDuracion && !duracionConstante;
  const showZones = !zonaConstante;

  const constantes = resumenDeLoConstante({
    volumen: volumenConstante ? fmtVolumeOrNull(volumenes[0]) : null,
    duracion: duracionConstante ? fmtDurationOrNull(duraciones[0]) : null,
    zonas: zonaConstante ? zonas[0] : null,
  });

  // Linaje por peldaño: solo el «sale del N». El badge de procedencia se
  // retiró — aquí no hay dueños (decisión del entrenador).
  const lineages = resolveLineages(
    rungs.map((r) => ({
      id: r.id,
      variation_index: r.variation_index,
      parent_workout_id: r.parent_workout_id ?? null,
      source: r.source ?? null,
    })),
  );

  const aMedias = sorted.filter((r) => cuentasIncompletas(r.structure_status));

  // LOS PELDAÑOS QUE ESCRIBEN OTRA ZONA QUE LA DE LA CELDA. Es el ÚNICO caso en
  // que la zona informa de algo (medido: 60 de 475 escaleras), y hasta hoy se
  // leía igual que «no lo dice»: los dos salían como un hueco. Se dice una vez,
  // al pie, sin color de alarma — no es un error suyo, es su catálogo diciendo
  // que ese bloque está archivado en una zona y escrito en otra.
  const enConflicto = sorted.filter(
    (r) => zonasEscritasEnConflicto(r.structure, zoneCode).length > 0,
  );
  const zonasSuyasEnConflicto = [
    ...new Set(enConflicto.flatMap((r) => zonasEscritasEnConflicto(r.structure, zoneCode))),
  ].sort();

  return (
    <div className="space-y-2">
      {/* LO QUE VALE IGUAL EN TODAS LAS FILAS, DICHO UNA VEZ. Antes eran diez
          «9 km» y diez «Z3» ocupando dos columnas que no distinguían nada. */}
      {constantes.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Igual en {sorted.length === 1 ? "el peldaño" : `los ${sorted.length} peldaños`}:{" "}
          <span className="font-mono tabular-nums text-foreground">
            {constantes.join(" · ")}
          </span>
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-md border">
        <table
          className="w-full min-w-[420px] table-fixed border-separate border-spacing-0 text-xs"
          aria-label="Tus peldaños"
        >
          {/* La notación se lleva TODO el ancho sobrante y envuelve si hace
              falta: es lo único de esta tabla que el entrenador lee de verdad,
              y era justo lo que no cabía. El `min-w` bajó de 768px a 420px al
              retirar las columnas de Continuidad y Origen — por debajo de eso
              (móvil) sigue desplazando en horizontal en vez de aplastarla. */}
          <colgroup>
            <col style={{ width: "32px" }} />
            <col />
            {showVolume ? <col style={{ width: "64px" }} /> : null}
            {showDuration ? <col style={{ width: "64px" }} /> : null}
            {/* 100px y no 88px: con 88 la barra (40px) + su hueco no dejaban
                sitio a DOS códigos, y las diez filas del bloque 165 pintaban
                «Z2+Z6» recortado a «Z…». Un peldaño multi-zona es justo el que
                más necesita leerse — medido en pantalla: 36px de texto. */}
            {showZones ? <col style={{ width: "100px" }} /> : null}
            <col style={{ width: "52px" }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className={cn(HEAD_CELL, "text-center")}>
                <span className="sr-only">Peldaño</span>
                <span aria-hidden="true">Nº</span>
              </th>
              <th scope="col" className={cn(HEAD_CELL, "text-left")}>
                Notación
              </th>
              {showVolume ? (
                <th scope="col" className={cn(HEAD_CELL, "text-right")}>
                  Volumen
                </th>
              ) : null}
              {showDuration ? (
                <th scope="col" className={cn(HEAD_CELL, "text-right")}>
                  Duración
                </th>
              ) : null}
              {showZones ? (
                <th scope="col" className={cn(HEAD_CELL, "text-left")}>
                  Zonas
                </th>
              ) : null}
              <th scope="col" className={cn(HEAD_CELL, "text-right")}>
                <span className="sr-only">Acciones</span>
                <span aria-hidden="true">·</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((rung) => (
              <LadderRungRow
                key={rung.id}
                rung={rung}
                isPeak={rung.variation_index === peakIndex}
                disciplineCode={disciplineCode}
                zoneCode={zoneCode}
                lineage={lineages.get(rung.id)}
                showVolume={showVolume}
                showDuration={showDuration}
                showZones={showZones}
                warmupPiece={warmupPiece}
                cooldownPiece={cooldownPiece}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {/* El aviso, UNA vez y sin color de alarma. Antes era una pastilla
            ámbar por fila: diez pastillas diciendo lo mismo no informan de
            nada, y en el bloque 69 llenaban la columna entera. */}
        {enConflicto.length > 0 ? (
          <span>
            {enConflicto.length === 1
              ? "En un peldaño la zona que escribiste"
              : `En ${enConflicto.length} peldaños la zona que escribiste`}{" "}
            ({zonasSuyasEnConflicto.join(" y ")}) no es la de esta celda ({zoneCode}): ahí no
            heredamos nada, se mide por lo tuyo.
          </span>
        ) : null}
        {aMedias.length > 0 ? (
          <span>
            {aMedias.length === 1
              ? "De un peldaño no sacamos las cuentas enteras: "
              : `De ${aMedias.length} peldaños no sacamos las cuentas enteras: `}
            {cuentasEnJuego(showVolume, showDuration, showZones)}. La notación que ves es
            la tuya, tal cual.
          </span>
        ) : null}
        <span className="ml-auto tabular-nums">
          {sorted.length} {sorted.length === 1 ? "peldaño" : "peldaños"}
        </span>
      </div>

      {/* Señal discreta de cobertura, ANTES de que el coach copie/exporte
          nada — no al descubrirlo después. Solo natación: es el caso
          "siempre aplica a todo el bloque" (el fichero .zwo que generamos es
          de Zwift, que no tiene modo de nado — NO es una limitación de
          TrainingPeaks, que sí modela piscina estructurada de forma nativa,
          ver docs/specs/trainingpeaks-export/formato.md §3.1; lo que no
          tenemos es una vía de auto-servicio hasta ahí, solo a mano en su
          Workout Builder). El caso "depende del contenido" (series de
          carrera/bici por distancia) ya se avisa POR PELDAÑO en el `title`
          de sus botones de copiar (`LadderCopyActions`), donde es preciso en
          vez de genérico. Tipografía + color, sin caja nueva (docs/ui-review). */}
      {disciplineCode === "natacion" ? (
        <p className="text-xs text-muted-foreground">
          En natación estos peldaños salen como texto: pégalos y estructúralos
          en TrainingPeaks.
        </p>
      ) : null}
    </div>
  );
}
