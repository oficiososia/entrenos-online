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
 *  - **No admite repeticiones anidadas**: hay que aplanarlas duplicando.
 *
 * Y la intensidad va como % del umbral, nunca en absoluto: es la misma
 * doctrina que el resto del proyecto — el ritmo o los vatios los resuelve el
 * destino con los umbrales del atleta.
 *
 * ── DOS PREMISAS DE ESTE MÓDULO ERAN FALSAS (corregidas el 2026-08-29) ──────
 * Se fue a leer su foro con las preguntas del nado por delante y volvieron dos
 * desmentidos, los dos con cita del PROPIO DESARROLLADOR:
 *
 *  1. **El descanso NO es «un paso sin objetivo».** Existe una palabra suya,
 *     `intensity=rest`, y es la que hace que el reloj pare el crono:
 *
 *       *«They are not "Rest" periods. The watch displays it as an interval and
 *       tracks how far I swim during that rest.»* — un usuario, tras QUITARLA
 *       (forum.intervals.icu/t/71582)
 *
 *     Y quitarle el objetivo, que es lo que hacía este módulo a propósito, es
 *     PEOR que ponérselo: el paso se cae entero del export al reloj.
 *
 *       *«The issue is the `- 2m intensity=rest` bit. That gets left out when
 *       Intervals.icu formats the workout for the Huawei API because it does
 *       have any target (pace or HR). Add a pace target: `- 2m Z1 Pace
 *       intensity=rest`. Then it works.»* — david (forum.intervals.icu/t/120529)
 *
 *     Así que el descanso sale AHORA con su zona cuando la tiene (el `r=100Z1`
 *     del entrenador la trae) y siempre con `intensity=rest`.
 *
 *  2. **El `//` NO es sintaxis suya**: es texto tolerado que no se convierte en
 *     nada. El hueco que SÍ se convierte en la etiqueta que el atleta LEE EN EL
 *     RELOJ va **antes de la magnitud**:
 *
 *       *«Any text before the first duration becomes the cue text.»*
 *       — su guía de sintaxis, §7
 *
 *     Por eso el material y el estilo —lo único de su nado que intervals.icu no
 *     tiene campo para representar, petición abierta y sin contestar en su foro
 *     (t/130878)— pasan DELANTE: `- palas 100 mtr 98-102% Pace`. Lo que lleva
 *     cifras se queda detrás, en el `//`, porque un `c/1m30` delante de la
 *     magnitud lo leería su parser COMO la magnitud.
 *
 * NO VERIFICADO EN VIVO: las dos cosas salen de su documentación y de su foro,
 * no de una publicación nuestra comprobada — no hay cuenta con la que mirarlo
 * (ver `docs/specs/apis-integracion/conexion-nativa-icu.md` §7). El día que la
 * haya, ESTO es lo primero que hay que mirar en el reloj.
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
 *
 * **Aquí `m` significa MINUTOS**, no metros: por eso los metros se escriben
 * `mtr` en `formatDistance`. Es la razón por la que estos formateadores NO se
 * pueden fusionar con los de pantalla — el `"800 m"` de `formatVolume` querría
 * decir aquí 800 minutos.
 *
 * Uno de los NUEVE «segundos → texto» del repo; el índice de los nueve, y
 * por qué NO se fusionan, está en `lib/format.ts`.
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
 * Objetivo de un paso como rango de % del umbral (`98-102% Pace`), o cadena
 * vacía si no hay zona — que es justo lo que queremos en los descansos.
 */
function formatTarget(
  step: Step,
  discipline: DisciplineKind,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const zone = step.target?.zone;
  if (!zone) return "";

  // Pulso (revisión 2026-12): el entrenador dijo PULSO y nuestras zonas son
  // fracciones de velocidad o de FTP; mandarle `% Pace` sería cambiarle la
  // métrica. `Z2 HR` es su sintaxis para «la zona 2 de pulso del atleta», con
  // SUS zonas de pulso de intervals.icu. Aviso: su numeración (7 zonas por
  // defecto) no es la de Cejuela (8); ver docs/intervals-revision-2026-12.md.
  if (step.target?.metric === "hr") {
    const n = numerosDeZona(zone);
    return n ? `Z${n.low === n.high ? n.low : `${n.low}-Z${n.high}`} HR` : "";
  }

  const banda = bandaDeLaZona(zone, discipline, definitions);
  if (!banda) return "";
  return `${banda.low}-${banda.high}%${targetSuffix(discipline)}`;
}

/** `Z3` → 3..3; `Z3-Z4` o `Z3-4` → 3..4. `null` si no es un código de zona. */
function numerosDeZona(zone: string): { low: number; high: number } | null {
  const m = zone.trim().match(/^Z(\d)(?:\s*-\s*Z?(\d))?$/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  return { low: Math.min(a, b), high: Math.max(a, b) };
}

/**
 * La banda de una zona en % enteros del umbral, o `null`. Un RANGO de zonas
 * (`Z3-Z4`, revisión 2026-12) va del suelo de la primera al techo de la última:
 * antes no se encontraba en la tabla y el paso salía SIN objetivo.
 */
function bandaDeLaZona(
  zone: string,
  discipline: DisciplineKind,
  definitions: ZoneDefinitionsByDiscipline,
): { low: number; high: number } | null {
  const tabla = definitions.get(discipline);
  if (!tabla) return null;
  const directa = tabla.get(zone);
  if (directa) return { low: Math.round(directa.pctLow * 100), high: Math.round(directa.pctHigh * 100) };
  const n = numerosDeZona(zone);
  if (!n) return null;
  const desde = tabla.get(`Z${n.low}`);
  const hasta = tabla.get(`Z${n.high}`);
  if (!desde || !hasta) return null;
  return { low: Math.round(desde.pctLow * 100), high: Math.round(hasta.pctHigh * 100) };
}

/**
 * Una RAMPA (`4x2' progresivo PZ5 a PZ6`) en su sintaxis: `ramp 102-129%`, que
 * el reloj ejecuta subiendo el objetivo de un extremo al otro. Va del suelo de
 * la zona de salida al techo de la de llegada (o al revés si baja). Antes la
 * rampa salía como `- 2m // progresivo…`: un paso SIN objetivo, que es justo
 * el que su exportador deja fuera (ver la cabecera). Medido el 2026-12-20: las
 * 19 sesiones de bici con estructura de los últimos 90 días llevan rampa.
 */
function formatRamp(
  step: Step,
  discipline: DisciplineKind,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const from = step.ramp_from?.zone;
  const to = step.ramp_to?.zone;
  if (!from || !to) return "";
  const a = bandaDeLaZona(from, discipline, definitions);
  const b = bandaDeLaZona(to, discipline, definitions);
  if (!a || !b) return "";
  const sube = b.high >= a.high;
  const inicio = sube ? a.low : a.high;
  const fin = sube ? b.high : b.low;
  return `ramp ${inicio}-${fin}%${targetSuffix(discipline)}`;
}

/**
 * Su palabra para «esto es descanso»: lo que hace que el reloj PARE el crono en
 * vez de contar los metros del descanso como serie. Ver la cabecera para las
 * dos citas que lo sostienen.
 */
const MARCA_DESCANSO = "intensity=rest";

/**
 * La ETIQUETA que el atleta lee en el reloj. Va DELANTE de la magnitud, que es
 * el único sitio de su sintaxis que se convierte en texto visible:
 * *«Any text before the first duration becomes the cue text»* (su guía, §7).
 *
 * Lleva exactamente lo que su modelo no sabe representar y define QUÉ se nada:
 * el modo (patada, arrastre), el estilo y el material. Nada más — y con una
 * condición dura: **ni una cifra**. Un `c/1m30` delante de la magnitud lo
 * leería su parser COMO la magnitud del paso, y el entreno saldría con una
 * duración inventada. Lo que lleva números se queda en el comentario de atrás.
 */
function formatCue(step: Step): string {
  const parts: string[] = [];
  if ((step as PasoIcu).progresion) parts.push("prog");
  if (step.mode && step.mode !== "nado") parts.push(step.mode);
  if (step.stroke && step.stroke !== "crol") parts.push(step.stroke);
  if (step.equipment?.length) parts.push(step.equipment.join("+"));
  const cue = parts.join(" ").trim();
  // El candado: con una cifra dentro, esto deja de ser una etiqueta y pasa a
  // ser un riesgo de que el paso mida otra cosa. Entonces no se pone delante.
  //
  // Hoy NO salta nunca —los tres vocabularios son enums cerrados y ninguna de
  // sus palabras lleva un número, y hay un test que lo verifica sobre el
  // vocabulario entero— y aun así se queda: es una red para el día que el
  // vocabulario crezca, y lo que evita es el peor fallo posible de este
  // formato, que un paso mida algo que nadie prescribió.
  return cue && !/\d/.test(cue) ? `${cue} ` : "";
}

/**
 * Lo que va DETRÁS, en el `//`: la salida cada X, el modificador del objetivo y
 * la nota. Son las tres cosas que llevan cifras y por tanto no pueden ir de
 * etiqueta (ver `formatCue`), y las tres que su formato tampoco tipa.
 *
 * La `salida cada X` de natación es el caso puro de «no se puede representar»:
 * intervals.icu **no tiene send-off**. Lo pidieron en su foro en abril de 2024
 * (t/64938) y el hilo sigue sin una sola respuesta dos años después. Así que el
 * `C/1'15` del entrenador viaja escrito —aquí y, entero, en su notación encima
 * del separador— pero el reloj no lo puede ejecutar como ciclo.
 *
 * El `modifier` entra aquí desde el 2026-08-17: es el texto libre irreductible
 * de ciclismo que el entrenador pega a la zona (`cuesta 5-7%`, `de pie`), y
 * decide CÓMO se hace el intervalo. Va antes que la `note` porque describe el
 * esfuerzo, no una alternativa.
 */
function formatComment(step: Step): string {
  const parts: string[] = [];
  // Lo que NO cupo delante por llevar cifras sigue diciéndose aquí.
  const cue = formatCue(step);
  if (!cue) {
    if (step.mode && step.mode !== "nado") parts.push(step.mode);
    if (step.stroke && step.stroke !== "crol") parts.push(step.stroke);
    if (step.equipment?.length) parts.push(step.equipment.join("+"));
  }
  const progresion = (step as PasoIcu).progresion;
  if (progresion) parts.push(progresion);
  if (step.send_off_s) parts.push(`c/${formatDuration(step.send_off_s)}`);
  const modifier = step.target?.modifier?.trim();
  if (modifier) parts.push(modifier);
  if (step.note?.trim()) parts.push(step.note.trim());
  return parts.length > 0 ? ` // ${parts.join(" ")}` : "";
}

/** Una línea de paso: `- palas 100 mtr 98-102% Pace // c/1m30`. */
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

  // El objetivo va TAMBIÉN en los descansos que traen zona (su `r=100Z1` la
  // trae): sin objetivo, su exportador al reloj se deja el paso fuera entero.
  const target =
    step.type === "ramp"
      ? formatRamp(step, discipline, definitions) || formatTarget(step, discipline, definitions)
      : formatTarget(step, discipline, definitions);
  const descanso = step.type === "rest" ? ` ${MARCA_DESCANSO}` : "";
  const cue = formatCue(step);
  const comment = formatComment(step);

  return `- ${cue}${magnitude}${target ? ` ${target}` : ""}${descanso}${comment}`;
}

/**
 * Un paso con la PROGRESIÓN de su serie (`8x25 PROG 1-4`). El árbol la guarda
 * en la repetición (`progression`) y no en el paso, y su formato no tiene
 * dónde ponerla: hasta la revisión 2026-12 se perdía entera y al reloj llegaba
 * un `8x 25 mtr` plano. Ahora la palabra `prog` va DELANTE (es la etiqueta que
 * el atleta lee, y no lleva cifras) y el detalle (`1-4`, `Z1 a Z3`), detrás.
 */
type PasoIcu = Step & { progresion?: string };

function detalleDeProgresion(p: NonNullable<Step["progression"]>): string {
  return p.kind === "entre_zonas" && p.from_zone && p.to_zone ? `${p.from_zone} a ${p.to_zone}` : `1-${p.over_reps}`;
}

/** Los hijos de una repetición con su progresión pegada al primer esfuerzo. */
function hijosConProgresion(rep: Step): Step[] {
  const hijos = rep.children ?? [];
  if (!rep.progression) return hijos;
  const i = hijos.findIndex((c) => c.type === "interval" || c.type === "ramp");
  if (i === -1) return hijos;
  const copia = hijos.slice();
  copia[i] = { ...hijos[i]!, progresion: detalleDeProgresion(rep.progression) } as PasoIcu;
  return copia;
}

/**
 * Los pasos de unas series con sus repeticiones interiores desplegadas (un solo nivel).
 *
 * El descanso de la ÚLTIMA vuelta de una serie interior se quita cuando lo que
 * sigue es otro descanso: en `2x(3x100Z8 r=2')R=5'Z1` el `R=5'` sustituye al
 * `r=2'` de la tercera repetición, no se suma. Antes el reloj marcaba 2' + 5'
 * de pie (revisión 2026-12; está en 6 sesiones de carrera y 1 de bici reales).
 */
function desplegados(steps: ReadonlyArray<Step>): Step[] {
  return steps.flatMap((s, i) => {
    if (s.type !== "repeat") return [s];
    const reps = Math.max(1, s.reps ?? 1);
    const vuelta = desplegados(hijosConProgresion(s));
    const out = Array.from({ length: reps }, () => vuelta).flat();
    const siguiente = steps[i + 1];
    if (siguiente?.type === "rest" && out[out.length - 1]?.type === "rest") out.pop();
    return out;
  });
}

/**
 * Aplana el árbol a bloques de su formato. Su sintaxis no anida repeticiones
 * («Nested repeats are not supported», su guía), así que el bucle EXTERIOR se
 * queda como `Nx` y lo de dentro se despliega en un solo nivel:
 * `3x(2x(100 + 3x50) + 200)` es `3x` con 100·50·50·50·100·50·50·50·200. Antes
 * se desplegaba el exterior (tres veces todo, con bloques `1x` de ruido): el
 * mismo entreno, pero el reloj contaba 18 bloques en vez de 3 series. Una
 * repetición de una sola vez (`1x`) no es un bloque: sus pasos van sueltos.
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
      const hijos = hijosConProgresion(step);

      if (reps <= 1) {
        flatten(hijos, discipline, definitions, out);
        continue;
      }
      // Solo bloques dentro (`2x(8x50)`): se repiten los bloques, que quedan
      // como él los agrupó (dos `8x` seguidos), en vez de un `2x` de 16 líneas.
      if (hijos.length > 0 && hijos.every((c) => c.type === "repeat")) {
        for (let i = 0; i < reps; i++) flatten(hijos, discipline, definitions, out);
        continue;
      }
      const children = desplegados(hijos);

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
