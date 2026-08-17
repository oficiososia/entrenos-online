/**
 * Nuestro árbol de `Step` → el mini-lenguaje de entrenos de intervals.icu.
 * PURO (sin red, sin BD).
 *
 * Por qué existe, si ya mandamos `.zwo`: porque el `.zwo` **no puede llevar
 * natación ni carrera por distancia**. Nació para Zwift (bici indoor) y una
 * serie de `24x800m` o un `4x100 c/1'30"` se degradan a texto plano — en el
 * plan real del Ironman eso son 74 sesiones de nado y 19 de carrera de calidad
 * que no llegan al reloj.
 *
 * El mini-lenguaje de intervals.icu SÍ admite distancia con objetivo de ritmo,
 * así que por aquí cruzan estructuradas. Es lo único que esta vía hace y
 * TrainingPeaks no.
 *
 * Reglas de su sintaxis (verificadas en su foro y en ejemplos de su staff):
 *  - Cada paso es una línea que empieza por `-`.
 *  - Tiempo: `20m`, `30s`. **`m` son MINUTOS**, no metros — la confusión más
 *    cara de todo el formato.
 *  - Distancia: `mtr`, `km`, `yrd`. Usamos `mtr` para no dar lugar a dudas.
 *  - Repeticiones: `Nx` en su propia línea, y debajo los pasos del bloque.
 *  - Descanso: un paso SIN objetivo (`- 30s`). Si le pones target de ritmo
 *    —aunque sea 0%— los Garmin lo cuentan como nado y no paran el crono.
 *  - **No admite repeticiones anidadas**: hay que aplanarlas duplicando.
 *
 * Y la intensidad va como % del umbral, nunca en absoluto: es la misma
 * doctrina que el resto del proyecto — el ritmo o los vatios los resuelve el
 * destino con los umbrales del atleta.
 */

import {
  DEFAULT_ZONE_DEFINITIONS,
  type ZoneDefinitionsByDiscipline,
} from "@/lib/export/trainingpeaks";
import type { DisciplineKind } from "@/lib/zones";
import type { Step } from "@/lib/workouts/structure";

/** Magnitud del objetivo según disciplina, en su vocabulario. */
function targetSuffix(discipline: DisciplineKind): string {
  // En bici el % se interpreta sobre el FTP y no lleva sufijo; en nado y
  // carrera hay que decir `Pace` o lo tomaría por potencia.
  return discipline === "ciclismo" ? "" : " Pace";
}

/**
 * Duración en su formato: `30s`, `20m`, `1m30`, `1h`. El mixto `1m30` está en
 * su documentación y es como lo escribe un entrenador — mejor que `90s` para
 * lo que el atleta acaba leyendo en el reloj.
 */
function formatDuration(seconds: number): string {
  if (seconds >= 3600 && seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds < 60) return `${seconds}s`;
  if (seconds % 60 === 0) return `${seconds / 60}m`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}m${String(rest).padStart(2, "0")}`;
}

/** Distancia en su formato. `mtr` explícito: `m` son minutos en su sintaxis. */
function formatDistance(meters: number): string {
  return `${meters} mtr`;
}

/**
 * Objetivo de un paso como rango de % del umbral (`94-105% Pace`), o cadena
 * vacía si no hay zona — que es justo lo que queremos en los descansos.
 */
function formatTarget(
  step: Step,
  discipline: DisciplineKind,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const zone = step.target?.zone;
  if (!zone) return "";

  const def = definitions.get(discipline)?.get(zone);
  if (!def) return "";

  const low = Math.round(def.pctLow * 100);
  const high = Math.round(def.pctHigh * 100);
  return `${low}-${high}%${targetSuffix(discipline)}`;
}

/**
 * Comentario del paso con lo que su modelo NO sabe representar: estilo,
 * material y la salida cada X de natación. Va como texto —ellos no tienen
 * campos tipados para esto, es una petición abierta en su foro— pero al menos
 * el atleta lo lee en el reloj.
 *
 * El `modifier` del objetivo entra aquí desde el 2026-08-17. Es el texto libre
 * irreductible de ciclismo que el entrenador pega a la zona (`cuesta 5-7%`,
 * `de pie`, `en llano`): decide CÓMO se hace el intervalo. TrainingPeaks ya lo
 * imprimía (`formatTarget` de `trainingpeaks-format.ts`) y esta vía no —medido
 * con su `10x1’ cuesta 5-7% PZ6 r’=1’ PZ2`, que llegaba al reloj como diez
 * minutos sueltos en Z6 sin la cuesta. Va antes que la `note` porque describe
 * el esfuerzo, no una alternativa.
 */
function formatComment(step: Step): string {
  const parts: string[] = [];
  if (step.mode && step.mode !== "nado") parts.push(step.mode);
  if (step.stroke && step.stroke !== "crol") parts.push(step.stroke);
  if (step.equipment?.length) parts.push(step.equipment.join("+"));
  if (step.send_off_s) parts.push(`c/${formatDuration(step.send_off_s)}`);
  const modifier = step.target?.modifier?.trim();
  if (modifier) parts.push(modifier);
  if (step.note?.trim()) parts.push(step.note.trim());
  return parts.length > 0 ? ` // ${parts.join(" ")}` : "";
}

/** Una línea de paso: `- 100 mtr 94-105% Pace // palas c/1m30`. */
function formatStep(
  step: Step,
  discipline: DisciplineKind,
  definitions: ZoneDefinitionsByDiscipline,
): string | null {
  const magnitude =
    step.distance_m != null && step.distance_m > 0
      ? formatDistance(step.distance_m)
      : step.duration_s != null && step.duration_s > 0
        ? formatDuration(step.duration_s)
        : null;

  // Sin magnitud no hay paso posible: su parser necesita duración o distancia.
  if (!magnitude) return null;

  // Los descansos van SIN objetivo a propósito (ver cabecera).
  const target = step.type === "rest" ? "" : formatTarget(step, discipline, definitions);
  const comment = formatComment(step);

  return `- ${magnitude}${target ? ` ${target}` : ""}${comment}`;
}

/**
 * Aplana el árbol a bloques de su formato. Su sintaxis no anida
 * repeticiones, así que un `2x(8x50)` se expande a dos bloques `8x`
 * consecutivos — que es exactamente lo que su desarrollador recomienda hacer
 * a mano.
 */
function flatten(
  steps: ReadonlyArray<Step>,
  discipline: DisciplineKind,
  definitions: ZoneDefinitionsByDiscipline,
  out: string[],
): void {
  for (const step of steps) {
    if (step.type === "repeat") {
      const reps = step.reps ?? 1;
      const children = step.children ?? [];
      const hasNestedRepeat = children.some((c) => c.type === "repeat");

      if (hasNestedRepeat) {
        // Anidado: expandimos el bucle exterior repitiendo su contenido.
        for (let i = 0; i < reps; i++) {
          flatten(children, discipline, definitions, out);
        }
        continue;
      }

      const lines = children
        .map((c) => formatStep(c, discipline, definitions))
        .filter((l): l is string => l !== null);
      if (lines.length === 0) continue;

      // Un bloque repetido: `3x` y debajo sus pasos, separado por líneas en
      // blanco para que su parser lo lea como bloque.
      out.push("", `${reps}x`, ...lines, "");
      continue;
    }

    // `ramp` cae aquí y se trata como un paso normal: su rampa se expresa con
    // otra sintaxis (`Ramp`) que hoy no generamos — mejor un paso con su zona
    // que un paso mal formado.
    const line = formatStep(step, discipline, definitions);
    if (line) out.push(line);
  }
}

/**
 * Pega el contexto de ejecución del entreno ENTERO (`subiendo puerto`) al
 * primer paso, como comentario suyo.
 *
 * DÓNDE CABE, y por qué ahí. Su mini-lenguaje no tiene una ranura de texto
 * libre a nivel de entreno: la `description` del evento **es** el entreno
 * cuando publicamos por esta vía (su parser lee los pasos de ahí, ver
 * `icu-payload.ts`), así que una línea suelta al principio no sería una nota,
 * sería un paso mal formado. El único hueco de texto libre que su formato
 * documenta —y que esta casa ya usa en producción para el material de
 * natación— es el comentario `//` de un paso. Así que el contexto del entreno
 * viaja en el comentario del PRIMER paso: no es su sitio natural, pero es el
 * único sitio donde el atleta lo lee y donde su parser no se atraganta.
 *
 * Se elige el primer paso a propósito: es lo que el atleta ve antes de
 * empezar. Si el primer paso ya trae comentario, el contexto se antepone.
 */
function pegarContextoAlPrimerPaso(lineas: string[], contexto: string): void {
  const i = lineas.findIndex((l) => l.startsWith("- "));
  if (i === -1) return;
  const linea = lineas[i]!;
  lineas[i] = linea.includes(" // ")
    ? linea.replace(" // ", ` // ${contexto} `)
    : `${linea} // ${contexto}`;
}

/**
 * Estructura → texto del mini-lenguaje de intervals.icu, o `null` si no queda
 * ningún paso expresable (y entonces el llamante manda solo la descripción).
 */
export function stepsToIcuWorkoutText(input: {
  steps: ReadonlyArray<Step>;
  discipline: DisciplineKind;
  definitions?: ZoneDefinitionsByDiscipline;
  /**
   * Contexto de ejecución del entreno entero (`workouts.execution_notes`, o lo
   * que `contextoDeEjecucion` deriva de la descripción). Sin esto el atleta
   * recibía `6x8'` en Z4 sin saber que era subiendo un puerto. Ver
   * `pegarContextoAlPrimerPaso` para dónde acaba y por qué.
   */
  contexto?: string | null;
}): string | null {
  const { steps, discipline, definitions = DEFAULT_ZONE_DEFINITIONS, contexto } = input;

  const out: string[] = [];
  flatten(steps, discipline, definitions, out);

  const c = contexto?.trim();
  // No se repite lo que ya esté escrito (p.ej. si el mismo texto vino además
  // como `note` de un paso y `formatComment` ya lo imprimió).
  if (c && !out.join("\n").toLowerCase().includes(c.toLowerCase())) {
    pegarContextoAlPrimerPaso(out, c);
  }

  // Limpia líneas en blanco duplicadas o en los extremos.
  const text = out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text.length > 0 ? text : null;
}
