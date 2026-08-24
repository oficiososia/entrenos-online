/**
 * VOLUMEN entre NIVELES de una misma familia — eje NUEVO y DISTINTO del de
 * `lib/workouts/hardness.ts`. Ver engram (proyecto entrenos-online, topic_key
 * `motor/eje-volumen-entre-niveles`) para el encargo completo y la tabla de
 * antes/después.
 *
 * ## Por qué existe (y por qué no es "hardness.ts con un término más")
 *
 * `measureHardness` (density/continuity) se calibró contra 163 escaleras
 * reales del coach ASUMIENDO volumen constante DENTRO de una celda — es su
 * propia regla de diseño (ver el docblock de hardness.ts) y ahí funciona: es
 * la herramienta correcta para comparar VARIACIONES (`variation_index`) de un
 * mismo nivel — el eje que ya usan `lib/library/ladder-health.ts` /
 * `workout_blocks.hardness_span`. El fallo diagnosticado (engram
 * research/metrica-de-dureza-v2) no es que le falte un término: es que se
 * estaba usando FUERA de su dominio, para comparar ENTRE NIVELES
 * (`workout_blocks.level_id`) de una misma `family_id` — donde el volumen SÍ
 * cambia a propósito, porque es el objeto mismo de la comparación. Ahí
 * density/continuity se INVIERTEN (más piezas ⇒ 1/pieces BAJA) en vez de
 * ordenar. Este módulo es el eje que faltaba para ESE dominio distinto.
 *
 * `hardness.ts` NO SE TOCA aquí: ni se importa su fórmula, ni se cambia una
 * sola línea del fichero. Ver "el obstáculo" más abajo.
 *
 * ## La LENTE (elección, no la verdad)
 *
 * Igual que hardness.ts, esto mide la PRESCRIPCIÓN tal como está escrita
 * (trabajo + descanso en `structure`), no fisiología. La literatura (engram
 * research/literatura-cuantificacion-dureza) confirma que VO2max, FC y
 * lactato ORDENAN DISTINTO las mismas sesiones (Fleckenstein et al. 2025,
 * Front Sports Act Living 6:1507957) — no existe un índice validado de
 * "dificultad" universal entre esas tres lentes fisiológicas. Se usa la
 * lente MECÁNICA/PRESCRIPTIVA porque el catálogo son prescripciones
 * zona-relativas, no telemetría de un atleta real (por construcción: la
 * natación no se convierte a tiempo porque exigiría su ritmo, que el
 * catálogo NO fija a propósito — mismo motivo que hardness.ts).
 *
 * ## Los DOS términos
 *
 * 1. TRABAJO (`workAmount`) — equivalente a `measureHardness().zoneSeconds`
 *    (excluye descanso por construcción; ver el test de paridad más abajo).
 *    Desgorces et al. 2020 (PLoS One 15(8):e0237027) PROHÍBE usar duración de
 *    SESIÓN (trabajo+descanso) como término de volumen: 5 sesiones a fallo,
 *    misma velocidad, distinta densidad — los índices dosis=intensidad×
 *    duración puntuaron MÁS BAJO la sesión más densa (agota antes, acumula
 *    menos) pese a FC/lactato más altos. Aplicado aquí: `8x50 Z6 r=10"` NO
 *    debe puntuar por duración total de sesión (sería MENOR que r=30", al
 *    revés de Raimundo 2022). `workAmount`, al excluir el descanso, no tiene
 *    ese problema — pero tampoco DIFERENCIA r=10" de r=30" por sí solo (los
 *    empata en volumen, correctamente). De ahí el segundo término.
 * 2. DESCANSO (`avgRestSeconds` → `restComponent`) — término aparte, NO
 *    LINEAL, con techo. Seiler & Hetlelid 2005 (MSSE 37(9):1601-1607): de
 *    r=1' a r=2' cambia el rendimiento sostenible (P=.02); de r=2' a r=4' NO
 *    cambia nada — la sensibilidad al descanso SATURA. Precedente TRIMPc
 *    (García-Ramos et al. 2015, Eur J Sport Sci 15(2):85-93): pesar trabajo y
 *    descanso POR SEPARADO y combinar — no fundirlos en un único número.
 *    Ancla de calibración en natación (Raimundo et al. 2022, Front Physiol
 *    13:952818): descanso 18s→9s cambia el tiempo-a-fallo 856s→301s (2,8×) —
 *    confirma que el descanso, en nado, mueve la aguja MUCHO más que en
 *    protocolos de carrera de minutos.
 *
 * ## El obstáculo que había que resolver ANTES de poder pesar el descanso
 *
 * `flatten()` de hardness.ts DESCARTA la duración real del descanso
 * CROSS-UNIT: en natación el trabajo va en metros y la salida `c/` (o un
 * `rest` en segundos) no se puede sumar a una unidad de metros — hardness.ts
 * la sustituye por `amount:0`, que es CORRECTO para su propósito (solo
 * necesita saber que la racha se corta, ver `densityReliable`). Para este eje
 * nuevo, esa duración descartada es exactamente la señal de descanso que
 * hace falta retener.
 *
 * Este módulo NO toca hardness.ts para resolverlo. Implementa su PROPIO
 * recorrido (`flattenRetainingRest`), un ESPEJO deliberado del `flatten()` de
 * hardness.ts — misma herencia de zona de la celda, mismo guard de
 * unanimidad, mismo umbral de "paso mudo grande es recuperación" — importado
 * donde hardness.ts lo EXPORTA (`inferTargetZone`, `DEFAULT_WORK_TOLERANCE`,
 * `MUTE_RECOVERY_SCALE_RATIO`: comparten valor automáticamente si el coach
 * los recalibra) y REIMPLEMENTADO donde no (`canInheritZone`,
 * `collectMuteRecovery`, `dominantUnit`: no exportados). La diferencia es una
 * sola línea de comportamiento: donde hardness.ts empuja `amount:0` para un
 * hueco cross-unit, aquí se retiene la duración real cuando es expresable en
 * SEGUNDOS.
 *
 * Por qué duplicar ~40 líneas en vez de extraer `flatten()` a un módulo
 * compartido (que el encargo permitía si hacía falta): "`hardness.ts` NO SE
 * TOCA" es la regla más dura del encargo — cero riesgo de tocar un fichero
 * calibrado contra 163 escaleras reales gana a la duplicación. La red contra
 * el drift es el test de PARIDAD (`level-volume.test.ts`):
 * `measureLevelVolume(s, opts).workAmount === measureHardness(s, opts).zoneSeconds`
 * para el MISMO structure+opts, verificado contra estructuras reales del
 * catálogo — si hardness.ts cambia su semántica de zona/herencia sin que
 * este fichero se actualice, ese test lo detecta.
 *
 * NOTA sobre qué cuenta como "segundos de descanso retenidos": el
 * `send_off_s` de natación es tiempo de CICLO (nado + espera hasta la
 * siguiente salida), no un descanso puro ya aislado — aislarlo exigiría el
 * ritmo del atleta, que el catálogo no fija a propósito (mismo motivo por el
 * que hardness.ts nunca convierte metros a tiempo). Se usa el send-off TAL
 * CUAL, como PROXY: dentro de una misma familia/zona (intensidad relativa
 * ~constante entre niveles), un send-off más corto es mecánicamente menos
 * descanso, en el mismo orden que el descanso aislado — la cadena de
 * aceptación (family_id d7b4c012, ver el test del listón) lo confirma
 * empíricamente sobre datos reales. Cuando `unit==="m"` y el "descanso" viene
 * en METROS (p.ej. un `rest` de "50 fácil" entre repeticiones) NO se cuenta
 * como descanso-tiempo — mezclar metros de nado suave con segundos de pausa
 * confundiría magnitudes distintas; queda aparte, solo informativo, en
 * `sameUnitRecoveryAmount`.
 *
 * ## Normalización — techo de la PROPIA familia (NeWER), no una escala universal
 *
 * Desgorces (idea NeWER) expresa la carga como % del agotamiento PARA ESA
 * CONSTRUCCIÓN concreta, no contra una escala absoluta. Aquí: `workRel =
 * workAmount / techo del grupo` (el mayor `workAmount` medible del grupo que
 * el caller pasa a `rankLevelVolume` — típicamente los niveles 1..10 de una
 * `family_id`, pero la función no asume esa forma: ver el test que la aplica
 * a variaciones dentro de un mismo block). Es un dispositivo de ordenación
 * INTRA-grupo a propósito: el mismo `workAmount` absoluto puede dar un
 * `workRel` distinto en otra familia — no se compara entre familias, ni se
 * pretende que lo haga.
 *
 * ## El peso — DOCTRINA, no decidida por este módulo
 *
 * Cuánto pesa el volumen frente al descanso es una decisión del entrenador,
 * no de este código. `DEFAULT_LEVEL_VOLUME_WEIGHTS` (50/50) y
 * `REST_SATURATION_TAU_S` (60s) son PROPUESTAS DE PARTIDA — a diferencia de
 * `DEFAULT_HARDNESS_WEIGHTS` (0,3/0,7 en hardness.ts), que sí se contrastó
 * barriendo contra 163 escaleras reales, aquí NO existe todavía un corpus
 * equivalente de "orden correcto entre niveles" contra el que calibrar.
 * Quedan como PARÁMETROS NOMBRADOS, documentados, en un único sitio — el
 * coach los ajusta; este código no los esconde dentro de una fórmula.
 *
 * Garantía matemática que SÍ vale para cualquier valor de esos parámetros
 * (con `weights.rest > 0` y `restSaturationTauS > 0`, condición leve): si
 * `workAmount` es no-decreciente a lo largo de una escalera y el descanso
 * retenido es ESTRICTAMENTE decreciente en cada paso, `levelVolume` sale
 * ESTRICTAMENTE creciente — la combinación de un término no-decreciente con
 * uno estrictamente creciente (ambos con peso positivo) no puede empatar. Es
 * el caso de la cadena Z3 524-532 (ver el test del listón): el resultado no
 * depende de haber acertado el tau o el peso "correctos".
 *
 * ## Lo que este eje NO arregla (y no debe fingir que arregla)
 *
 * - Contenido literalmente duplicado (dos `workouts` con la MISMA
 *   `structure`, p.ej. el par #2700/#2701 del nivel N8 de la familia
 *   d7b4c012) sigue empatando — CORRECTAMENTE, porque SON iguales. No es un
 *   fallo de la métrica; es un problema de datos (contenido duplicado en el
 *   catálogo) que ninguna métrica puede ni debe disimular.
 * - Un `structure` que perdió información de descanso en el parseo (p.ej.
 *   `workout_blocks.id=21`, ciclismo Z4 N10: `6x8' PZ4, subiendo puerto` está
 *   guardado como `repeat(reps=6) > interval(duration_s=480)` SIN ningún
 *   paso `rest` entre repeticiones — verificado en la `structure` real) sigue
 *   midiendo cero huecos de descanso, porque la información nunca llegó a
 *   este código. Es un HUECO DEL PARSER (`lib/workouts/parser.ts`), no de
 *   este eje ni de hardness.ts — ninguno de los dos puede recuperar una
 *   duración que el árbol nunca tuvo.
 * - El calentamiento autorregulado (`prog 1-N` sin zona destino; doctrina
 *   `doctrina/progresion-autorregulada-calentamiento`) no debe sumar
 *   volumen. Este módulo hereda la MISMA exclusión que hardness.ts: un paso
 *   mudo (sin `target.zone`) solo entra como trabajo si hereda la zona de la
 *   celda por UNANIMIDAD (`canInheritZone`) y no es "paso mudo grande"
 *   (`collectMuteRecovery`) — no hay ningún camino nuevo para que un
 *   calentamiento autorregulado cuente como trabajo que hardness.ts no
 *   tuviera ya. Sigue sin existir un marcador de schema dedicado para esa
 *   categoría (fuera del alcance de este módulo; ver la doctrina).
 */

import {
  inferTargetZone,
  DEFAULT_WORK_TOLERANCE,
  MUTE_RECOVERY_SCALE_RATIO,
  RAMPA_REPARTO_UNIFORME,
  tramosDeRampa,
} from "@/lib/workouts/hardness";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Espejo MÍNIMO del recorrido de hardness.ts (ver docblock: por qué duplicar) */
/* -------------------------------------------------------------------------- */

/** "Z4" → 4. Idéntica a la de hardness.ts (no exportada allí). */
function zoneRank(zone: string): number | null {
  const m = /^Z(\d+)$/i.exec(zone.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * ¿En qué unidad está escrito el entreno? Copia funcional de la
 * `dominantUnit` de hardness.ts (no exportada allí) — el trabajo decide, los
 * descansos no votan. Ver hardness.ts para el porqué completo.
 */
function dominantUnit(steps: readonly Step[]): "s" | "m" | null {
  const tally = (workOnly: boolean) => {
    let s = 0;
    let m = 0;
    const visit = (list: readonly Step[], mult: number) => {
      for (const st of list) {
        const k = st.type === "repeat" ? Math.max(1, st.reps ?? 1) : 1;
        if (st.children) visit(st.children, mult * k);
        if (workOnly && st.type === "rest") continue;
        s += (st.duration_s ?? 0) * mult;
        m += (st.distance_m ?? 0) * mult;
      }
    };
    visit(steps, 1);
    return { s, m };
  };

  let { s, m } = tally(true);
  if (s === 0 && m === 0) ({ s, m } = tally(false));
  if (s === 0 && m === 0) return null;
  return m > 0 && s === 0 ? "m" : s > 0 && m === 0 ? "s" : m > s ? "m" : "s";
}

/**
 * Guard de unanimidad para la herencia de zona de la celda. Copia funcional
 * de la `canInheritZone` de hardness.ts (no exportada allí) — ver ese fichero
 * para las 4 reglas completas (P0-5, 2026-08-05).
 */
function canInheritZone(steps: readonly Step[], declaredZone: string | undefined): boolean {
  if (!declaredZone) return false;
  const declaredRank = zoneRank(declaredZone);
  if (declaredRank === null) return false;
  let unanimous = true;
  const visit = (list: readonly Step[]) => {
    for (const s of list) {
      if (!unanimous) return;
      if (s.type !== "rest") {
        const z = s.target?.zone;
        if (typeof z === "string" && zoneRank(z) !== declaredRank) {
          unanimous = false;
          return;
        }
      }
      if (s.children) visit(s.children);
    }
  };
  visit(steps);
  return unanimous;
}

/** Dosis de un paso HOJA en la unidad dominante. Idéntica a la de hardness.ts. */
function leafAmount(s: Step, unit: "s" | "m"): number {
  return (unit === "s" ? s.duration_s : s.distance_m) ?? 0;
}

/**
 * Pasos mudos que, pese a la herencia, son recuperación por ESCALA (el
 * refinamiento de 2026-08-06: un paso `ratio` veces o más grande que la mayor
 * pieza etiquetada de su grupo es rodaje, no trabajo). Copia funcional de la
 * `collectMuteRecovery` de hardness.ts (no exportada allí).
 */
function collectMuteRecovery(
  steps: readonly Step[],
  unit: "s" | "m",
  declaredRank: number,
  ratio: number,
): ReadonlySet<Step> {
  const out = new Set<Step>();
  if (!Number.isFinite(ratio) || ratio <= 0) return out;

  const maxLabeled = (list: readonly Step[]): number => {
    let max = 0;
    for (const s of list) {
      if (s.children && s.children.length > 0) {
        max = Math.max(max, maxLabeled(s.children));
        continue;
      }
      if (s.type === "rest") continue;
      const z = s.target?.zone;
      if (typeof z !== "string" || zoneRank(z) !== declaredRank) continue;
      max = Math.max(max, leafAmount(s, unit));
    }
    return max;
  };

  const walk = (group: readonly Step[], inheritedScale: number) => {
    const local = maxLabeled(group);
    const scale = local > 0 ? local : inheritedScale;
    for (const s of group) {
      if (s.children && s.children.length > 0) {
        walk(s.children, scale);
        continue;
      }
      if (s.type === "rest" || typeof s.target?.zone === "string") continue;
      const amount = leafAmount(s, unit);
      if (scale > 0 && amount >= scale * ratio) out.add(s);
    }
  };
  walk(steps, 0);
  return out;
}

const EMPTY_STEP_SET: ReadonlySet<Step> = new Set<Step>();

/** Tramo plano, como el `FlatSegment` de hardness.ts pero RETENIENDO segundos. */
interface FlatVolumeSegment {
  inZone: boolean;
  amount: number;
  crossUnit?: boolean;
  /**
   * Segundos de descanso retenidos de este hueco cross-unit — LA diferencia
   * con el `flatten()` de hardness.ts, que aquí siempre sería 0. Presente
   * solo cuando `crossUnit` es true y esa duración es expresable en segundos
   * (ver docblock del módulo, nota "qué cuenta como segundos retenidos").
   */
  retainedSeconds?: number;
}

/**
 * ESPEJO de `flatten()` (hardness.ts) que además retiene los segundos de
 * descanso que aquel descarta. Misma estructura, mismo orden de reglas —
 * comparar ambas si se toca una de las dos. Ver el docblock del módulo para
 * el porqué de la duplicación y la red de seguridad (test de paridad).
 */
function flattenRetainingRest(
  steps: readonly Step[],
  targetZone: string,
  unit: "s" | "m",
  out: FlatVolumeSegment[],
  workTolerance: number,
  inheritZone: boolean,
  muteRecovery: ReadonlySet<Step>,
  descansoAbiertoS?: number,
): void {
  const targetRankGlobal = zoneRank(targetZone);
  /** Espejo de `clasificarPorRango` de hardness.ts (solo la parte de `inZone`). */
  const enZonaPorRango = (rango: number): boolean =>
    targetRankGlobal !== null &&
    rango <= targetRankGlobal &&
    targetRankGlobal - rango <= workTolerance;

  for (const s of steps) {
    if (s.type === "repeat" && s.children) {
      const reps = Math.max(1, s.reps ?? 1);
      for (let i = 0; i < reps; i++)
        flattenRetainingRest(s.children, targetZone, unit, out, workTolerance, inheritZone, muteRecovery, descansoAbiertoS);
      continue;
    }
    if (s.children && s.children.length > 0) {
      flattenRetainingRest(s.children, targetZone, unit, out, workTolerance, inheritZone, muteRecovery, descansoAbiertoS);
      continue;
    }

    const amount = unit === "s" ? (s.duration_s ?? 0) : (s.distance_m ?? 0);
    const otherUnitAmount = unit === "s" ? (s.distance_m ?? 0) : (s.duration_s ?? 0);
    // Espejo de hardness.ts (2026-08-24): el DESCANSO SIN MEDIDA (`r’:bajada`)
    // corta la racha. Aquí además retiene sus segundos cuando se han podido
    // DERIVAR de `PlannedDuration` (`lib/workouts/descanso-derivado.ts`): es
    // exactamente la señal de descanso que este eje busca.
    if (s.type === "rest" && amount <= 0 && otherUnitAmount <= 0) {
      const retainedSeconds = unit === "s" && descansoAbiertoS != null ? descansoAbiertoS : 0;
      if (unit === "s" && descansoAbiertoS != null && descansoAbiertoS > 0) {
        out.push({ inZone: false, amount: descansoAbiertoS });
      } else {
        out.push({ inZone: false, amount: 0, crossUnit: true, retainedSeconds });
      }
      continue;
    }
    // Espejo de hardness.ts (2026-08-24): LA RAMPA SE REPARTE ENTRE LAS ZONAS
    // QUE ATRAVIESA. Sin esto el `workAmount` de un `8’ progresivos PZ3 a PZ6`
    // seguiría contando los 8’ enteros como zona de la celda y el test de
    // PARIDAD con `measureHardness().zoneSeconds` lo cazaría.
    let rampaEmitida = false;
    if (s.type === "ramp" && amount > 0) {
      const de = zoneRank(s.ramp_from?.zone ?? "");
      const a = zoneRank(s.ramp_to?.zone ?? "");
      const unica = de !== null && a !== null ? null : (de ?? a);
      if (de !== null && a !== null) {
        for (const t of tramosDeRampa(amount, de, a, RAMPA_REPARTO_UNIFORME)) {
          out.push({ inZone: enZonaPorRango(t.rango), amount: t.dosis });
        }
        rampaEmitida = true;
      } else if (unica !== null) {
        out.push({ inZone: enZonaPorRango(unica), amount });
        rampaEmitida = true;
      }
      if (rampaEmitida) {
        // Espejo de hardness.ts: el parser puede colgar un `send_off_s` de una
        // rampa, y esa salida corta la racha (y aquí retiene sus segundos).
        if (typeof s.send_off_s === "number" && s.send_off_s > 0) {
          out.push({ inZone: false, amount: 0, crossUnit: true, retainedSeconds: s.send_off_s });
        }
        continue;
      }
    }
    if (amount <= 0) {
      if (otherUnitAmount > 0) {
        // Espejo de hardness.ts: corta la racha, no suma dosis en `unit`. A
        // DIFERENCIA de hardness.ts, retenemos `otherUnitAmount` cuando esa
        // otra unidad ES tiempo (unit==="m" ⇒ otherUnitAmount = duration_s).
        // Si unit==="s", otherUnitAmount es distance_m: no es tiempo, no se
        // retiene como descanso (ver docblock).
        const retainedSeconds = unit === "m" ? otherUnitAmount : 0;
        out.push({ inZone: false, amount: 0, crossUnit: true, retainedSeconds });
      }
      continue;
    }

    const zone = s.target?.zone;
    const targetRank = zoneRank(targetZone);
    const segRank = typeof zone === "string" ? zoneRank(zone) : null;
    const inZone =
      s.type !== "rest" &&
      (typeof zone !== "string"
        ? inheritZone && !muteRecovery.has(s)
        : segRank !== null &&
          targetRank !== null &&
          segRank <= targetRank &&
          targetRank - segRank <= workTolerance);
    out.push({ inZone, amount });

    if (typeof s.send_off_s === "number" && s.send_off_s > 0) {
      // Espejo de hardness.ts (P0-1): la salida `c/` corta la racha. AQUÍ
      // además se retiene el propio send_off_s como proxy de descanso — ver
      // la nota "qué cuenta como segundos retenidos" en el docblock del
      // módulo (es tiempo de CICLO, no descanso puro aislado, a propósito).
      out.push({ inZone: false, amount: 0, crossUnit: true, retainedSeconds: s.send_off_s });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Capa 1 — medida PURA de un workout (sin grupo, sin normalizar)             */
/* -------------------------------------------------------------------------- */

export interface LevelVolumeMetrics {
  /** false si la estructura no permite medir — mismos motivos que measureHardness(). */
  measurable: boolean;
  unit: "s" | "m" | null;
  /**
   * Trabajo en la zona objetivo, en `unit`. Debe coincidir EXACTAMENTE con
   * `measureHardness(structure, opts).zoneSeconds` para el mismo
   * structure+opts — ver el test de paridad.
   */
  workAmount: number;
  /**
   * Media, en SEGUNDOS, de los huecos de descanso con señal de tiempo
   * disponible: descanso mismo-unidad cuando `unit==="s"` (ya fiable en
   * hardness.ts) + descanso cross-unit retenido (send-off, `rest` en la
   * unidad no dominante cuando esa unidad ES tiempo). 0 tanto si el entreno
   * es genuinamente continuo (un solo tramo, nada que promediar) como si el
   * descanso existe pero el parser no lo capturó como paso — `restGapCount`
   * distingue "sin huecos" (0) de "huecos medidos" (>0); no distingue las dos
   * lecturas de "0 huecos" entre sí, ver docblock §Lo que este eje NO arregla.
   */
  avgRestSeconds: number;
  /** Nº de huecos que entraron en `avgRestSeconds`. 0 = sin señal de descanso en segundos. */
  restGapCount: number;
  /**
   * INFORMATIVO — NO alimenta `avgRestSeconds` ni la puntuación final.
   * Recuperación en la MISMA unidad que `unit` (p.ej. metros de nado suave
   * entre repeticiones). Cuando `unit==="m"` esto es DISTANCIA, no tiempo —
   * ver docblock §El obstáculo. Cuando `unit==="s"` ya está incluida dentro
   * de `avgRestSeconds` (coincide con `measureHardness().recoverySeconds`).
   */
  sameUnitRecoveryAmount: number;
}

const EMPTY_LEVEL_VOLUME_METRICS: LevelVolumeMetrics = {
  measurable: false,
  unit: null,
  workAmount: 0,
  avgRestSeconds: 0,
  restGapCount: 0,
  sameUnitRecoveryAmount: 0,
};

/**
 * Mide el trabajo y el descanso retenido de UN workout. Pura, sin I/O, sin
 * normalizar contra ningún grupo — eso es `rankLevelVolume`.
 *
 * Mismos `opts` que `measureHardness` a propósito (mismo `targetZone`/
 * `cellZone`/`workTolerance`/`muteRecoveryScaleRatio`): un caller que ya
 * calcula hardness para una fila puede pasar los mismos opts aquí y obtener
 * una medida de "qué cuenta como trabajo" consistente entre los dos ejes.
 */
export function measureLevelVolume(
  structure: WorkoutStructure | null | undefined,
  opts?: {
    targetZone?: string;
    cellZone?: string;
    workTolerance?: number;
    muteRecoveryScaleRatio?: number;
    /**
     * Duración DERIVADA de un descanso sin medida (`r’:bajada`), en segundos.
     * Mismo campo y mismo significado que en `measureHardness` — es un dato
     * despejado de `PlannedDuration`, no escrito por él. Ver
     * `lib/workouts/descanso-derivado.ts`.
     */
    descansoAbiertoS?: number;
  },
): LevelVolumeMetrics {
  if (!structure || !Array.isArray(structure.steps) || structure.steps.length === 0) {
    return EMPTY_LEVEL_VOLUME_METRICS;
  }

  const targetZone = opts?.targetZone ?? inferTargetZone(structure) ?? opts?.cellZone ?? null;
  if (!targetZone) return EMPTY_LEVEL_VOLUME_METRICS;

  const unit = dominantUnit(structure.steps);
  if (!unit) return EMPTY_LEVEL_VOLUME_METRICS;

  const declaredZone = opts?.cellZone ?? opts?.targetZone;
  const inheritZone = canInheritZone(structure.steps, declaredZone);
  const declaredRank = declaredZone ? zoneRank(declaredZone) : null;

  const muteRecovery: ReadonlySet<Step> =
    inheritZone && declaredRank !== null
      ? collectMuteRecovery(
          structure.steps,
          unit,
          declaredRank,
          opts?.muteRecoveryScaleRatio ?? MUTE_RECOVERY_SCALE_RATIO,
        )
      : EMPTY_STEP_SET;

  const flat: FlatVolumeSegment[] = [];
  flattenRetainingRest(
    structure.steps,
    targetZone,
    unit,
    flat,
    opts?.workTolerance ?? DEFAULT_WORK_TOLERANCE,
    inheritZone,
    muteRecovery,
    opts?.descansoAbiertoS,
  );
  if (flat.length === 0) return EMPTY_LEVEL_VOLUME_METRICS;

  let workAmount = 0;
  let sameUnitRecoveryAmount = 0;
  const restGaps: number[] = [];
  for (const seg of flat) {
    if (seg.crossUnit) {
      if (seg.retainedSeconds && seg.retainedSeconds > 0) restGaps.push(seg.retainedSeconds);
      continue;
    }
    if (seg.inZone) {
      workAmount += seg.amount;
    } else {
      sameUnitRecoveryAmount += seg.amount;
      if (unit === "s" && seg.amount > 0) restGaps.push(seg.amount);
    }
  }

  if (workAmount <= 0) return EMPTY_LEVEL_VOLUME_METRICS;

  const avgRestSeconds =
    restGaps.length > 0 ? restGaps.reduce((a, b) => a + b, 0) / restGaps.length : 0;

  return {
    measurable: true,
    unit,
    workAmount,
    avgRestSeconds,
    restGapCount: restGaps.length,
    sameUnitRecoveryAmount,
  };
}

/* -------------------------------------------------------------------------- */
/* Capa 2 — ranking normalizado de un GRUPO (los niveles de una family_id,    */
/* o cualquier otro agrupamiento comparable — ver el test del bloque 21)      */
/* -------------------------------------------------------------------------- */

export interface LevelVolumeWeights {
  work: number;
  rest: number;
}

/**
 * PROPUESTA DE PARTIDA — PENDIENTE DE CALIBRAR POR EL COACH. 50/50: ni el
 * volumen ni el descanso dominan a priori. Ver docblock del módulo, §El peso.
 */
export const DEFAULT_LEVEL_VOLUME_WEIGHTS: LevelVolumeWeights = {
  work: 0.5,
  rest: 0.5,
};

/**
 * PROPUESTA DE PARTIDA — PENDIENTE DE CALIBRAR POR EL COACH. Constante de
 * saturación (segundos) de `restComponent = exp(-avgRestSeconds / tau)`: a
 * `tau` segundos de descanso, el componente ya cayó a `1/e≈0,368`; el grueso
 * de la caída ocurre en la ventana [0, 2·tau] y por encima de ~4·tau el
 * componente ya casi no se mueve — la forma cualitativa que pide Seiler &
 * Hetlelid 2005 (cambio grande de 1' a 2', nulo de 2' a 4'). 60s sitúa esa
 * ventana de máxima sensibilidad en [0,120]s, que es donde caen los send-off
 * reales de la cadena Z3 524-532 (65s-120s) — un punto de partida razonable
 * para ESE rango, no una calibración: no hay (todavía) un corpus de "orden
 * correcto entre niveles" equivalente a las 163 escaleras de hardness.ts
 * contra el que barrer este valor. Ver docblock del módulo, §El peso.
 */
export const REST_SATURATION_TAU_S = 60;

/**
 * exp(-avgRestSeconds/tau): 1 = sin descanso (o sin señal de descanso — ver
 * la nota de `avgRestSeconds`), decae hacia 0 cuanto más descanso, con
 * saturación (Seiler). `tau<=0` es un caso degenerado (desactiva la curva):
 * cualquier descanso medido colapsa el componente a 0, ninguno lo deja en 1.
 */
function restComponentOf(avgRestSeconds: number, tau: number): number {
  if (!(avgRestSeconds > 0)) return 1;
  if (!(tau > 0)) return 0;
  return Math.exp(-avgRestSeconds / tau);
}

export interface LevelVolumeEntry<K> {
  key: K;
  metrics: LevelVolumeMetrics;
}

export interface RankedLevelVolume<K> {
  key: K;
  measurable: boolean;
  /**
   * `workAmount / techo del grupo` — NeWER: ratio al techo de la PROPIA
   * familia, no una escala universal. `null` si no medible o si el grupo no
   * tiene techo (ningún miembro medible).
   */
  workRel: number | null;
  /** `exp(-avgRestSeconds/tau)`. `null` si no medible. */
  restComponent: number | null;
  /**
   * Combinado: `(workRel·weights.work + restComponent·weights.rest) /
   * (weights.work+weights.rest)`. `null` si no medible.
   */
  levelVolume: number | null;
}

/**
 * Normaliza y combina un GRUPO de `measureLevelVolume(...)` ya calculados.
 * El caller decide qué es "el grupo" — típicamente los `workout_blocks` de
 * una `family_id` ordenados por `level_id` (el dominio para el que se diseñó
 * este eje), pero la función es agnóstica: también sirve para las
 * `workouts.variation_index` de UN block (ver el test del bloque 21), porque
 * el techo se calcula del propio array recibido, no de una tabla.
 *
 * No lanza con arrays vacíos o sin ningún medible: devuelve todo `null`.
 */
export function rankLevelVolume<K>(
  entries: readonly LevelVolumeEntry<K>[],
  opts?: { weights?: LevelVolumeWeights; restSaturationTauS?: number },
): RankedLevelVolume<K>[] {
  const weights = opts?.weights ?? DEFAULT_LEVEL_VOLUME_WEIGHTS;
  const tau = opts?.restSaturationTauS ?? REST_SATURATION_TAU_S;
  const wSum = weights.work + weights.rest;

  let ceiling = 0;
  for (const e of entries) {
    if (e.metrics.measurable && e.metrics.workAmount > ceiling) ceiling = e.metrics.workAmount;
  }

  return entries.map(({ key, metrics }) => {
    if (!metrics.measurable || ceiling <= 0 || wSum <= 0) {
      return { key, measurable: false, workRel: null, restComponent: null, levelVolume: null };
    }
    const workRel = metrics.workAmount / ceiling;
    const restComponent = restComponentOf(metrics.avgRestSeconds, tau);
    const levelVolume = (workRel * weights.work + restComponent * weights.rest) / wSum;
    return { key, measurable: true, workRel, restComponent, levelVolume };
  });
}
