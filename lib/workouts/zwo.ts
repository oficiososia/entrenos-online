/**
 * Generador PURO de ficheros `.zwo` (Zwift Workout) desde nuestro modelo
 * `structure`. Sin `server-only`/`use client`: es un módulo plano testeable de
 * forma aislada (y — importante en este proyecto — seguro de importar tanto
 * desde Server Components como desde código de cliente; un módulo `"use client"`
 * llamado en un Server Component revienta en runtime sin que `tsc` lo detecte).
 *
 * Contexto (ver docs/specs/trainingpeaks-export/formato.md): `.zwo` es el ÚNICO
 * fichero que TrainingPeaks acepta importar a la Workout Library sin acuerdo de
 * partner. El formato soporta de forma nativa las DOS partes que nos importan:
 * la ESTRUCTURA (intervalos + objetivos, en `<workout>`) y la DESCRIPCIÓN
 * legible (en `<description>`).
 *
 * -----------------------------------------------------------------------------
 * DECISIONES DE DISEÑO (documentadas a propósito, no obvias)
 * -----------------------------------------------------------------------------
 *
 * 1. NATACIÓN NUNCA cruza como `.zwo`. Zwift no tiene modo natación real
 *    (`sportType=swim` aparece en el 1.07% de ficheros y ninguna plataforma lo
 *    consume). `buildZwo` con `discipline === "natacion"` devuelve
 *    `{ ok: false, reason: "swim" }`, y quien compone el fichero
 *    (`lib/publish/fichero-entreno.ts`) lo manda por la forma de intervals.icu,
 *    que SÍ modela pasos por distancia con objetivo de ritmo. El nado no se
 *    queda fuera: sale por la otra puerta.
 *
 * 2. INTENSIDAD = fracción del umbral (lo que espera `.zwo` en `Power`). NO
 *    inventamos una segunda tabla de zonas: reutilizamos el `zone_code` del
 *    paso + `DEFAULT_ZONE_DEFINITIONS` (la MISMA fuente que `resolveZoneLabel`
 *    del CSV) y tomamos el PUNTO MEDIO del rango de la zona. El punto medio es
 *    coherente con TrainingPeaks, que colapsa los targets en rango a su punto
 *    medio para calcular TSS y en cualquier dispositivo que no soporte rangos
 *    (formato.md §2.3, §5). NO exportamos ritmo/potencia absolutos: TP los
 *    calcula desde el umbral del atleta en SU perfil (misma doctrina que el
 *    CSV, ver lib/export/trainingpeaks.ts).
 *
 *    Sobre carrera y la inversión ritmo↔velocidad (formato.md §3.3): NO nos
 *    afecta porque mapeamos zona→fracción directamente (zona más alta ⇒
 *    fracción más alta ⇒ más duro), y Zwift interpreta `Power` más alto como
 *    más duro. Nunca convertimos un ritmo absoluto (min/km) a velocidad, que es
 *    donde vive el riesgo de invertir el signo.
 *
 * 3. PASO SIN EQUIVALENTE LIMPIO EN `.zwo` (la decisión que pedía el encargo).
 *    `.zwo` expresa la longitud de un bloque por TIEMPO (`Duration`, segundos),
 *    no por distancia. Un `interval`/`rest` POR DISTANCIA (típico de carrera:
 *    `6x400m`, y de natación) no tiene equivalente estructurado sin inventar
 *    una velocidad para convertir metros→segundos — y esa velocidad es
 *    justamente el dato absoluto que, por doctrina, NO exportamos. Convertir
 *    sería una equivalencia FALSA que produciría un entreno con la duración
 *    equivocada sin que salte ningún error.
 *
 *    Elegimos DEGRADAR, no convertir: esos pasos no entran en `<workout>`. Y no
 *    hace falta re-escribirlos en ningún sitio, porque **ya están escritos**:
 *    desde el 2026-08-28 la `<description>` es SU NOTACIÓN ENTERA (§5), y sus
 *    `6x400` viven ahí tal y como él los escribió. Así no se pierde NADA: la
 *    parte estructurable dibuja la gráfica y va al dispositivo; la parte por
 *    distancia queda escrita para que el atleta la lea. Es lo que `.zwo`
 *    soporta de forma nativa (estructura + descripción en el mismo fichero).
 *
 *    Un `repeat` se degrada ENTERO si alguno de sus descendientes no es
 *    estructurable (no lo partimos a medias: media serie estructurada mentiría
 *    sobre el número de repeticiones y la gráfica).
 *
 * 4. COBERTURA HONESTA. Si NINGÚN paso de primer nivel es estructurable (todo
 *    por distancia / sin zona / solo notas), NO emitimos un `.zwo` con
 *    `<workout>` vacío: devolvemos `{ ok: false, reason: "no-structurable-steps" }`
 *    y la sesión va como texto. Igual si no hay `structure`
 *    (`reason: "empty"`). Un entrenador prefiere "esta sesión va como texto" a
 *    un fichero que importa mal.
 *
 * 5. `<description>` ES SU NOTACIÓN, TAL CUAL (encargo del entrenador,
 *    2026-08-28: *«la notación tal cual»*). Entra byte a byte: ni se recorta, ni
 *    se re-escribe, ni se decide aquí qué trozo es serie y qué trozo es prosa.
 *    Lo único que se le hace es quitar los espacios de los extremos.
 *
 *    Antes se le APILABA debajo un bloque generado con los pasos degradados
 *    («— Pasos sin estructura en TrainingPeaks —» + laps re-formateados). Se
 *    quitó porque con la notación entera delante eso es **decir dos veces lo
 *    mismo, y la segunda con nuestras palabras**: sus `6x400 Z4` salían tal
 *    cual arriba y re-escritos como `6x 400m @ Z4` abajo. El fichero es suyo;
 *    la voz que lleva tiene que ser la suya.
 *
 * NO VERIFICADO (formato.md §3.2): que `<name>`/`<description>` del `.zwo` se
 * mapeen de verdad a Título/Descripción en TP tras importar. Es la inferencia
 * razonable (son los únicos campos de texto del formato) pero está sin
 * confirmar con cuenta de prueba. No lo damos por hecho.
 */

import {
  DEFAULT_ZONE_DEFINITIONS,
  type ZoneDefinitionsByDiscipline,
} from "@/lib/export/trainingpeaks";
import type { DisciplineKind } from "@/lib/zones";
import type { DisciplineCode } from "@/lib/workouts/trainingpeaks-format";
import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                             */
/* -------------------------------------------------------------------------- */

/** Deporte de un `.zwo` que sí generamos (natación queda fuera, ver §1). */
export type ZwoSport = "bike" | "run";

/** Motivo por el que una sesión NO produce `.zwo` y va como texto. */
export type ZwoUnavailableReason =
  /** Natación: nunca cruza estructurada (§1). */
  | "swim"
  /** Sin `structure` (null/inválida/sin pasos). */
  | "empty"
  /** Tenía pasos pero ninguno es estructurable (todo distancia/nota) (§4). */
  | "no-structurable-steps";

/** Resultado de generar un `.zwo`. */
export type ZwoResult =
  | {
      ok: true;
      /** XML del fichero `.zwo`, listo para descargar. */
      xml: string;
      /** Nº de pasos de primer nivel que se estructuraron. */
      structuredSteps: number;
      /** Nº de pasos de primer nivel degradados a texto en la descripción. */
      degradedSteps: number;
    }
  | { ok: false; reason: ZwoUnavailableReason };

/** Entrada de `buildZwo`: metadatos + pasos ya aplanados en orden. */
export interface ZwoBuildInput {
  /** Título de la sesión → `<name>`. */
  name: string;
  /** SU notación, tal cual → `<description>`, sin tocar (§5). */
  description?: string | null;
  /** Disciplina (natación se rechaza con `reason: "swim"`). */
  discipline: DisciplineCode;
  /**
   * Pasos de primer nivel EN ORDEN. Para una sesión con segmentos
   * (calentamiento/principal/vuelta a la calma) el llamador los aplana en un
   * único array antes de llamar (así el primer/último paso globales deciden
   * `<Warmup>`/`<Cooldown>`).
   */
  steps: Step[];
  /** Override de definiciones de zona (por defecto, las estándar). */
  definitions?: ZoneDefinitionsByDiscipline;
}

/* -------------------------------------------------------------------------- */
/* Constantes de mapeo                                                        */
/* -------------------------------------------------------------------------- */

const AUTHOR = "Entrenos Online";

/**
 * Intensidad por defecto de un `rest` SIN zona explícita: punto medio de Z1
 * (recuperación). `.zwo` exige un número en `Power`/`OffPower`; un descanso es
 * rodaje suave, así que Z1 es una elección defendible y NO una segunda tabla
 * (sale de `DEFAULT_ZONE_DEFINITIONS`). Los descansos CON zona usan la suya.
 */
const RECOVERY_ZONE = "Z1";

/** natación/ciclismo/carrera → deporte `.zwo` (o null si no cruza). */
function sportFor(discipline: DisciplineCode): ZwoSport | null {
  switch (discipline) {
    case "ciclismo":
      return "bike";
    case "carrera":
      return "run";
    case "natacion":
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers de intensidad (zona → fracción del umbral)                         */
/* -------------------------------------------------------------------------- */

/** Redondea a 3 decimales (evita ruido de coma flotante en el XML/tests). */
function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Formatea una fracción de FTP para `.zwo` (`0.995`, `0.8`, `1`). */
function formatPower(fraction: number): string {
  return String(round3(fraction));
}

/**
 * Fracción del umbral (punto medio del rango de la zona) para un `zone_code`.
 * `null` si no hay zona o no existe definición: el llamador decide degradar.
 * Reutiliza `DEFAULT_ZONE_DEFINITIONS` — NO define una segunda tabla de zonas.
 */
function zonePower(
  zone: string | undefined,
  kind: DisciplineKind,
  defs: ZoneDefinitionsByDiscipline,
): number | null {
  if (!zone) return null;
  const def = defs.get(kind)?.get(zone);
  if (!def) return null;
  return round3((def.pctLow + def.pctHigh) / 2);
}

/** Intensidad de un `rest`: su zona, o el suelo de recuperación (Z1). */
function restPower(
  step: Step,
  kind: DisciplineKind,
  defs: ZoneDefinitionsByDiscipline,
): number {
  return (
    zonePower(step.target?.zone, kind, defs) ??
    zonePower(RECOVERY_ZONE, kind, defs) ??
    0.6
  );
}

/** ¿El paso mide por TIEMPO (única longitud que `.zwo` sabe estructurar)? */
function isDurationBased(step: Step): boolean {
  return typeof step.duration_s === "number" && step.duration_s > 0;
}

/* -------------------------------------------------------------------------- */
/* ¿Es estructurable un paso? (recursivo)                                     */
/* -------------------------------------------------------------------------- */

/**
 * ¿Se puede expresar este paso como estructura `.zwo` sin inventar nada?
 * - `interval`: por tiempo Y con intensidad de zona resoluble.
 * - `rest`: por tiempo (la intensidad cae al suelo de recuperación).
 * - `ramp`: por tiempo Y con ambas zonas (inicio/fin) resolubles.
 * - `repeat`: con `reps` y TODOS los hijos estructurables (todo o nada, §3).
 */
function canStructure(
  step: Step,
  kind: DisciplineKind,
  defs: ZoneDefinitionsByDiscipline,
): boolean {
  switch (step.type) {
    case "interval":
      return isDurationBased(step) && zonePower(step.target?.zone, kind, defs) !== null;
    case "rest":
      return isDurationBased(step);
    case "ramp":
      return (
        isDurationBased(step) &&
        zonePower(step.ramp_from?.zone, kind, defs) !== null &&
        zonePower(step.ramp_to?.zone, kind, defs) !== null
      );
    case "repeat": {
      const children = step.children ?? [];
      return (
        (step.reps ?? 0) >= 1 &&
        children.length > 0 &&
        children.every((c) => canStructure(c, kind, defs))
      );
    }
    default:
      return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Emisión de bloques `.zwo`                                                  */
/* -------------------------------------------------------------------------- */

const INDENT = "        "; // 8 espacios: los bloques van dentro de <workout>.

/** `<SteadyState Duration="S" Power="P"/>`. */
function steadyState(durationS: number, power: number): string {
  return `${INDENT}<SteadyState Duration="${Math.round(durationS)}" Power="${formatPower(power)}"/>`;
}

/** `<Ramp|Warmup|Cooldown Duration PowerLow PowerHigh/>` (start=Low, end=High). */
function rampBlock(tag: "Ramp" | "Warmup" | "Cooldown", durationS: number, from: number, to: number): string {
  return `${INDENT}<${tag} Duration="${Math.round(durationS)}" PowerLow="${formatPower(from)}" PowerHigh="${formatPower(to)}"/>`;
}

/** `<IntervalsT Repeat OnDuration OffDuration OnPower OffPower/>`. */
function intervalsT(reps: number, onS: number, offS: number, onPower: number, offPower: number): string {
  return (
    `${INDENT}<IntervalsT Repeat="${reps}" OnDuration="${Math.round(onS)}" OffDuration="${Math.round(offS)}"` +
    ` OnPower="${formatPower(onPower)}" OffPower="${formatPower(offPower)}"/>`
  );
}

/**
 * Emite las líneas XML de UN paso YA validado como estructurable. `isFirst`/
 * `isLast` (solo top-level) deciden `<Warmup>`/`<Cooldown>` para las rampas.
 */
function emitStructured(
  step: Step,
  kind: DisciplineKind,
  defs: ZoneDefinitionsByDiscipline,
  isFirst: boolean,
  isLast: boolean,
): string[] {
  switch (step.type) {
    case "interval": {
      const power = zonePower(step.target?.zone, kind, defs)!;
      return [steadyState(step.duration_s!, power)];
    }
    case "rest":
      return [steadyState(step.duration_s!, restPower(step, kind, defs))];
    case "ramp": {
      const from = zonePower(step.ramp_from?.zone, kind, defs)!;
      const to = zonePower(step.ramp_to?.zone, kind, defs)!;
      // <Warmup> solo si es el PRIMER paso y sube; <Cooldown> solo si es el
      // ÚLTIMO y baja (regla de TP: un único warm-up primero / cool-down
      // último; en medio se convertiría en rampa escalonada — formato.md §3.2).
      const tag: "Ramp" | "Warmup" | "Cooldown" =
        isFirst && to > from ? "Warmup" : isLast && to < from ? "Cooldown" : "Ramp";
      return [rampBlock(tag, step.duration_s!, from, to)];
    }
    case "repeat": {
      const children = step.children ?? [];
      const reps = step.reps ?? 1;

      // Caso canónico [interval, rest] por tiempo → <IntervalsT>.
      if (
        children.length === 2 &&
        children[0].type === "interval" &&
        children[1].type === "rest" &&
        isDurationBased(children[0]) &&
        isDurationBased(children[1])
      ) {
        const onPower = zonePower(children[0].target?.zone, kind, defs)!;
        const offPower = restPower(children[1], kind, defs);
        return [intervalsT(reps, children[0].duration_s!, children[1].duration_s!, onPower, offPower)];
      }

      // Resto: EXPANDIR (repetir los hijos `reps` veces, en secuencia). Los
      // hijos nunca son primero/último top-level → nunca Warmup/Cooldown.
      const lines: string[] = [];
      for (let r = 0; r < reps; r++) {
        for (const child of children) {
          lines.push(...emitStructured(child, kind, defs, false, false));
        }
      }
      return lines;
    }
    default:
      return [];
  }
}

/* -------------------------------------------------------------------------- */
/* XML (escape + ensamblado)                                                  */
/* -------------------------------------------------------------------------- */

/** Escapa texto para XML (contenido y atributos). */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Nombre de fichero seguro a partir del título (`.zwo`). */
export function zwoFilename(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // quita diacriticos combinantes
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60);
  return `${slug || "entreno"}.zwo`;
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Genera un `.zwo` a partir de pasos ya aplanados. Ver decisiones de diseño en
 * la cabecera del módulo. Devuelve `ok: false` (con motivo) cuando la sesión
 * debe ir como texto en vez de como fichero.
 */
export function buildZwo(input: ZwoBuildInput): ZwoResult {
  const { name, description, discipline, steps } = input;
  const defs = input.definitions ?? DEFAULT_ZONE_DEFINITIONS;

  const sport = sportFor(discipline);
  if (sport === null) return { ok: false, reason: "swim" };
  if (!steps || steps.length === 0) return { ok: false, reason: "empty" };

  // `kind` para la tabla de zonas: la disciplina ya no es natación aquí.
  const kind = discipline as DisciplineKind;

  const blockLines: string[] = [];
  const degraded: Step[] = [];
  let structuredCount = 0;

  steps.forEach((step, i) => {
    if (canStructure(step, kind, defs)) {
      blockLines.push(
        ...emitStructured(step, kind, defs, i === 0, i === steps.length - 1),
      );
      structuredCount++;
    } else {
      degraded.push(step);
    }
  });

  // §4: sin NADA estructurable, no emitimos `<workout>` vacío → va como texto.
  if (structuredCount === 0) return { ok: false, reason: "no-structurable-steps" };

  // <description> = SU NOTACIÓN, TAL CUAL. Ver §5 de la cabecera: aquí no se
  // añade, no se recorta y no se re-escribe nada.
  const fullDescription = (description ?? "").trim();

  const xml = [
    "<workout_file>",
    `    <author>${escapeXml(AUTHOR)}</author>`,
    `    <name>${escapeXml(name)}</name>`,
    `    <description>${escapeXml(fullDescription)}</description>`,
    `    <sportType>${sport}</sportType>`,
    "    <tags/>",
    "    <workout>",
    ...blockLines,
    "    </workout>",
    "</workout_file>",
    "",
  ].join("\n");

  return { ok: true, xml, structuredSteps: structuredCount, degradedSteps: degraded.length };
}

/**
 * Genera un `.zwo` desde una `structure` cruda (jsonb de un workout suelto).
 * Valida la estructura; si es null/inválida/sin pasos → `reason: "empty"`.
 */
export function workoutStructureToZwo(
  structure: unknown,
  meta: { name: string; description?: string | null; discipline: DisciplineCode },
  definitions?: ZoneDefinitionsByDiscipline,
): ZwoResult {
  if (!isValidStructure(structure)) {
    // natación con estructura inválida sigue siendo "swim" para la UI: da igual,
    // el mensaje correcto es el de natación. Priorizamos ese.
    if (meta.discipline === "natacion") return { ok: false, reason: "swim" };
    return { ok: false, reason: "empty" };
  }
  const s = structure as WorkoutStructure;
  return buildZwo({
    name: meta.name,
    description: meta.description,
    discipline: meta.discipline,
    steps: s.steps,
    definitions,
  });
}
