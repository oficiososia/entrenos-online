/**
 * doctrina-gimnasio.ts — FUENTE ÚNICA de los parámetros de doctrina del
 * REPARTO DEL GIMNASIO.
 *
 * Puro. Sin DB, sin IA, sin `server-only`: lo importan la siembra de la foto
 * (`seed-plan-volume-core.ts`), el reparto (`reparto-gimnasio.ts`) y sus tests.
 * Mismo patrón —y misma razón de existir— que `lib/planning/doctrina-carga.ts`:
 * un único sitio donde tocar los números, con su procedencia al lado, para que
 * no vuelvan a vivir copiados en cinco ficheros en desacuerdo.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LA DOCTRINA, DICTADA POR EL ENTRENADOR (2026-08-16)
 *
 *   «La idea es que se puede ajustar la carga de gimnasio en función de las
 *    horas: pues uno, dos o tres días máximo de gym a la semana, y en función
 *    de la parte de la temporada.»
 *
 * DOS DIALES, los dos suyos:
 *   1. HORAS disponibles del atleta (`athletes.weekly_hours_target`) → un TOPE
 *      de 1, 2 o 3 días de gimnasio.
 *   2. FASE de la temporada → la dosis que pide esa parte del macrociclo.
 * La sesión de la semana es el MÍNIMO de los dos: el dial de horas es un techo,
 * no un objetivo («uno, dos o tres días máximo»).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ ES DECISIÓN DEL ENTRENADOR Y QUÉ NO
 *
 * Las TABLAS son suyas. Aquí se proponen valores derivados de su propio
 * documento (`docs/metodologias/fuerza-resistencia.md`) y de la literatura que
 * él pidió verificar; **no los calibra este código**. Cada bloque marca:
 *   · `[evidencia]`  — medido en fuente primaria, con cita.
 *   · `[heuristica]` — marco doctrinal o juicio de ingeniería, declarado.
 *   · `[PROPUESTA]`  — número que el entrenador debe confirmar o mover.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * LO QUE ESTA DOCTRINA SUSTITUYE (y por qué)
 *
 * La solución anterior al desbordamiento —cuando resistencia + gimnasio no caben
 * en los días disponibles, BAJAR LA FRECUENCIA de resistencia manteniendo las
 * horas— la rechazó el entrenador: «hacer menos sesiones pero más largas es
 * pésimo». La premisa "mantener las horas a toda costa" queda RETIRADA: es la
 * asunción peor sostenida de la literatura revisada (Cove 2025, revisión de 44
 * estudios: el volumen semanal NO se asoció con VO₂máx ni con el rendimiento en
 * contrarreloj en ciclistas entrenados). El orden de cesión vive en
 * `reparto-gimnasio.ts`; los parámetros que lo gobiernan, aquí.
 */

import type { PlanPhase } from "./discipline-volume";
import { isDeloadMicrocycleType } from "./microcycle-type-factors";
import { zoneNumber } from "@/lib/zones";

/* -------------------------------------------------------------------------- */
/* 1. DIAL «FASE DE LA TEMPORADA» — sesiones de gimnasio por fase             */
/* -------------------------------------------------------------------------- */

/**
 * Sesiones de fuerza por semana que pide cada fase del plan, ANTES del dial de
 * horas y del recorte de semana de descarga.
 *
 * DERIVADA (no inventada) de `docs/metodologias/fuerza-resistencia.md`, tabla
 * «Sesiones de fuerza por semana y fase (lo que el plan reparte)» y del mapeo
 * fase-de-fuerza → fase-del-plan de ese mismo documento:
 *
 *   | Fase de fuerza            | Fase del plan            | Sesiones/sem |
 *   | Adaptación Anatómica (AA) | base (inicio)            | 2-3          |
 *   | Fuerza Máxima (MxS)       | base tardía / build      | 2            |
 *   | Conversión / Potencia     | build tardía / pico      | 1-2          |
 *   | Mantenimiento             | pico / competición       | 1            |
 *
 * De las bandas del documento se toma:
 *   base        → 3  (techo de «2-3»: es la fase con más margen de tiempo y la
 *                     que construye la base de fuerza; el dial de HORAS la baja
 *                     sola cuando el atleta no tiene semana para ello).
 *   build       → 2  (valor único del documento).
 *   peak        → 1  (dictado del entrenador 2026-08-16: «en mantenimiento/pico,
 *                     1». El documento da «1-2»; él elige el suelo.)
 *   taper       → 1  (documento: «competición / taper → 1, carga alta, volumen
 *                     mínimo». Regla crítica del taper: NO se baja la carga, se
 *                     baja el volumen y la frecuencia.)
 *   maintenance → 1  (dictado del entrenador: «en mantenimiento […] 1». Coincide
 *                     con el valor que ya usaba el motor —MAINTENANCE_GYM_SESSIONS,
 *                     strength-volume.ts— así que aquí no cambia nada.)
 *   transition  → 1  (documento: «transición / off → 1-2 (AA / regeneración)».
 *                     Se toma el SUELO: es el bloque de descanso de la temporada
 *                     y el motor no debe cargarlo por su cuenta. `[PROPUESTA]`)
 *
 * `[evidencia]` para el EFECTO de la fuerza (Llanos-Lagos 2024/2025, Vikmoen
 * 2016, Rønnestad & Mujika 2014) y para el mínimo de mantenimiento (Spiering
 * 2021). `[heuristica]` para el modelo de 4 fases (Bompa/Friel): el propio
 * documento del entrenador lo declara marco doctrinal de autor, no validado
 * como tal en ensayos.
 */
export const GYM_SESIONES_POR_FASE: Record<PlanPhase, number> = {
  base: 3,
  build: 2,
  peak: 1,
  taper: 1,
  maintenance: 1,
  transition: 1,
};

/**
 * SUELO de sesiones de gimnasio por fase: hasta dónde puede recortar el paso
 * (b) del orden de cesión sin dejar de ser entrenamiento de fuerza.
 *
 * `[evidencia]` Spiering et al. 2021 (*J Strength Cond Res* 35(5):1449-1458,
 * DOI 10.1519/JSC.0000000000003937): **1 sesión/semana conserva fuerza y masa
 * hasta 32 semanas** siempre que se mantenga la CARGA RELATIVA. Por eso el
 * suelo es 1 y no 0 en toda fase en la que el atleta hace gimnasio: bajar de
 * ahí ya no es "recortar", es abandonar la cualidad.
 *
 * En `transition` (bloque de descanso post-temporada) el suelo también es 1:
 * el documento del entrenador mantiene 1-2 de AA/regeneración.
 */
export const GYM_MINIMO_POR_FASE: Record<PlanPhase, number> = {
  base: 1,
  build: 1,
  peak: 1,
  taper: 1,
  maintenance: 1,
  transition: 1,
};

/* -------------------------------------------------------------------------- */
/* 2. DIAL «HORAS DISPONIBLES» — el techo de 1, 2 o 3 días                    */
/* -------------------------------------------------------------------------- */

/** Tope absoluto de sesiones de gimnasio por semana. Palabra literal del
 *  entrenador: «uno, dos o **tres días máximo** de gym a la semana». */
export const GYM_TOPE_ABSOLUTO = 3;

/**
 * Escalones del dial de HORAS: `horasMin` = horas semanales objetivo a partir
 * de las cuales el atleta puede sostener `sesiones` días de gimnasio.
 *
 * `[PROPUESTA — LA CALIBRA EL ENTRENADOR]`. Ningún ensayo fija "cuántas horas
 * hacen falta para tres días de gimnasio": la literatura mide el EFECTO de la
 * fuerza, no su encaje en una agenda. Estos tres escalones se proponen desde
 * DOS anclas que sí son suyas:
 *
 *  1. Su documento, §Casos límite: «**Poco tiempo: 2 sesiones pesadas/semana ya
 *     dan beneficio**; en pico, 1 de mantenimiento». Es decir, 2 es la
 *     respuesta correcta para el atleta con poca semana — no 1 ni 3.
 *  2. El coste real en tiempo. Una sesión de fuerza máxima (3-6 x 3-6 con
 *     descansos de 2-2,5 min, `STRENGTH_LADDER` en strength-volume.ts) ronda
 *     los 45'. Tres sesiones = ~2,25 h/semana; sobre un presupuesto de 6 h eso
 *     es el **37% de la semana** en el gimnasio para un deportista de
 *     resistencia. Sobre 10 h es el 22%, y sobre 14 h el 16%.
 *
 * Los cortes propuestos (5 h y 10 h) dejan el gimnasio por debajo de ~1/4 de la
 * semana en todos los tramos. **Si el entrenador prefiere otros, se cambian
 * AQUÍ y en ningún otro sitio.**
 *
 * Orden: descendente por `horasMin` (`topeGymPorHoras` recorre y devuelve el
 * primero que encaja).
 */
export const GYM_TOPE_POR_HORAS: ReadonlyArray<{ horasMin: number; sesiones: number }> = [
  { horasMin: 10, sesiones: 3 },
  { horasMin: 5, sesiones: 2 },
  { horasMin: 0, sesiones: 1 },
];

/**
 * Techo de sesiones de gimnasio que permiten las horas semanales del atleta.
 *
 * Horas desconocidas (`null`/`0`/no finito) → se devuelve el techo del escalón
 * MÁS BAJO (1). No es un castigo: es el mismo criterio prudente que ya usa el
 * motor para el presupuesto de horas (`fallbackWeeklyHours`, discipline-volume.ts
 * — «si no sabemos las horas, quedarse corto no lesiona a nadie; pasarse sí»), y
 * el plan lo AVISA por su canal (`horas_asumidas`).
 */
export function topeGymPorHoras(horasSemanales: number | null | undefined): number {
  if (horasSemanales == null || !Number.isFinite(horasSemanales) || horasSemanales <= 0) {
    return GYM_TOPE_POR_HORAS[GYM_TOPE_POR_HORAS.length - 1]!.sesiones;
  }
  for (const escalon of GYM_TOPE_POR_HORAS) {
    if (horasSemanales >= escalon.horasMin) return escalon.sesiones;
  }
  return GYM_TOPE_POR_HORAS[GYM_TOPE_POR_HORAS.length - 1]!.sesiones;
}

/* -------------------------------------------------------------------------- */
/* 3. LA FUNCIÓN DE DOCTRINA — los dos diales, en un sitio                    */
/* -------------------------------------------------------------------------- */

export interface SesionesDeGymInput {
  /** `athletes.weekly_hours_target`. `null` = no declaradas (dial prudente). */
  horasSemanales: number | null | undefined;
  /** Fase del plan del mesociclo al que pertenece la semana. */
  fase: PlanPhase;
  /** `athletes.includes_gym`. `false` → 0 sesiones, sin más preguntas. */
  incluyeGym: boolean;
  /**
   * `microcycles.microcycle_type` (REC / RECU / AJUSTE → −1 sesión; CARGA /
   * IMPACTO → sin cambio). Clasificación delegada en `isDeloadMicrocycleType`
   * (FUENTE ÚNICA, microcycle-type-factors.ts).
   */
  tipoMicrociclo?: string | null;
}

/**
 * **LA función de doctrina del gimnasio**: cuántos días de gimnasio lleva esta
 * semana, según los DOS diales del entrenador (horas disponibles y fase de la
 * temporada) y el tipo de microciclo.
 *
 *   sesiones = min( tabla[fase] , tope_por_horas(horas) )  −  descarga(tipo)
 *
 * Nunca negativa, nunca por encima de `GYM_TOPE_ABSOLUTO` (3).
 * Con `incluyeGym = false` → **0** (el interruptor del coach manda sobre todo).
 *
 * @example
 * sesionesDeGymPorSemana({ horasSemanales: 14, fase: "base",  incluyeGym: true })  // 3
 * sesionesDeGymPorSemana({ horasSemanales: 6,  fase: "base",  incluyeGym: true })  // 2 (dial de horas)
 * sesionesDeGymPorSemana({ horasSemanales: 4,  fase: "base",  incluyeGym: true })  // 1 (dial de horas)
 * sesionesDeGymPorSemana({ horasSemanales: 14, fase: "peak",  incluyeGym: true })  // 1 (dial de fase)
 * sesionesDeGymPorSemana({ horasSemanales: 14, fase: "base",  incluyeGym: true, tipoMicrociclo: "REC" }) // 2
 * sesionesDeGymPorSemana({ horasSemanales: 14, fase: "base",  incluyeGym: false }) // 0
 */
export function sesionesDeGymPorSemana(input: SesionesDeGymInput): number {
  if (!input.incluyeGym) return 0;
  const porFase = GYM_SESIONES_POR_FASE[input.fase] ?? 1;
  const porHoras = topeGymPorHoras(input.horasSemanales);
  const base = Math.min(porFase, porHoras, GYM_TOPE_ABSOLUTO);
  const descarga = isDeloadMicrocycleType(input.tipoMicrociclo) ? 1 : 0;
  return Math.max(0, base - descarga);
}

/**
 * Suelo de gimnasio de esta semana: hasta dónde puede recortar el paso (b) del
 * orden de cesión. Nunca por encima de lo que ya pide la semana (una semana de
 * descarga que solo lleva 1 sesión no puede tener un suelo de 1 y un techo de
 * 0 a la vez), y **0 cuando el atleta no hace gimnasio**.
 */
export function minimoDeGymPorSemana(input: SesionesDeGymInput): number {
  if (!input.incluyeGym) return 0;
  const pedidas = sesionesDeGymPorSemana(input);
  return Math.min(pedidas, GYM_MINIMO_POR_FASE[input.fase] ?? 1);
}

/* -------------------------------------------------------------------------- */
/* 4. COMPARTIR DÍA — cuándo la fuerza NO gasta un hueco entero               */
/* -------------------------------------------------------------------------- */

/**
 * Zona de resistencia MÁS ALTA que puede compartir día con una sesión de fuerza
 * pesada sin salir comprometida.
 *
 * `[evidencia]` **Doma & Deakin 2014** (n=15 corredores entrenados, medido):
 * **6 h después** de una sesión de fuerza pesada, una sesión de resistencia por
 * **DEBAJO del umbral (Z1/Z2) sale intacta**; una por **ENCIMA** (umbral /
 * VO₂máx) sale **comprometida**. De ahí el corte exacto en Z2.
 *
 * Es el mismo eje que ya vigila `countPlacementBreaches.strengthWithHard`
 * (session-scheduler.ts) por el lado contrario: aquella cuenta fuerza junto a
 * una DURA (Z4+) como regla ROTA; esta declara fuerza junto a una SUAVE (Z1/Z2)
 * como emparejamiento LEGÍTIMO. Entre medias queda Z3 (tempo): ni una cosa ni
 * la otra — no se empareja a propósito (el estudio solo mide "por debajo" y
 * "por encima" del umbral, y Z3 está justo en el borde).
 */
export const ZONA_MAX_COMPARTIBLE_CON_FUERZA = 2;

/**
 * ¿Esta zona de resistencia puede compartir día con una sesión de fuerza?
 * Lee el código con `zoneNumber` de `@/lib/zones` (fuente única): un rango
 * `"Z1-Z2"` se lee por su extremo ALTO, igual que `isHardZone`. Un código no
 * reconocible devuelve `false` (prudente: no se empareja lo que no se entiende).
 */
export function esZonaCompartibleConFuerza(zona: string): boolean {
  const n = zoneNumber(zona);
  return n != null && n <= ZONA_MAX_COMPARTIBLE_CON_FUERZA;
}

/**
 * Separación MÍNIMA, en horas, entre la sesión de fuerza y la de resistencia
 * cuando comparten día.
 *
 * `[evidencia]` **Schumann 2022**: la interferencia sobre la fuerza explosiva
 * **desaparece a ≥3 h** de separación.
 */
export const SEPARACION_MINIMA_H = 3;

/**
 * Separación PREFERIDA, en horas. `[evidencia]` **Robineau 2016** (ya citado en
 * `placeStrengthSessions`, strength-volume.ts): **<6 h degrada la adaptación,
 * ≥6 h la preserva**. Es la misma cifra que usa el aviso `calendario_ajustado`.
 */
export const SEPARACION_PREFERIDA_H = 6;

/*
 * ORDEN DENTRO DEL DÍA cuando fuerza y resistencia lo comparten: **la
 * resistencia primero**, por ser la sesión prioritaria del triatleta (dictado
 * del entrenador 2026-08-16).
 *
 * ⚠️ NO contradice a su documento: `fuerza-resistencia.md` dice «si han de ir en
 * la MISMA SESIÓN, haz la fuerza antes que la resistencia (Eddens et al. 2018)»
 * — eso es para sesiones PEGADAS, sin separación. Aquí hablamos del mismo DÍA
 * con ≥3-6 h de por medio, que es el caso que este reparto crea. Dos reglas
 * distintas para dos situaciones distintas.
 *
 * NO es una constante porque el modelo de datos NO tiene hora del día
 * (`workout_assignments.scheduled_date` es una fecha), así que esto no se puede
 * imponer en el calendario. Viaja al coach en el TEXTO del aviso
 * `gym_comparte_dia` (`gymSharedDayWarning`, plan-warnings.ts), que es donde sí
 * es accionable — ahí es donde vive la regla, no aquí.
 */

/* -------------------------------------------------------------------------- */
/* 5. RECORTE DE HORAS — lo que evita que la sesión se alargue                */
/* -------------------------------------------------------------------------- */

/**
 * Recorte MÍNIMO de horas de resistencia cuando hay que bajar la frecuencia.
 * `[heuristica]` de la banda «10-20%» que fijó el entrenador (2026-08-16:
 * «antes de bajar frecuencia de resistencia, se recortan horas (10-20%)
 * preservando intensidad»).
 */
export const RECORTE_HORAS_MIN = 0.10;

/** Recorte MÁXIMO de horas de resistencia. Mismo origen que `RECORTE_HORAS_MIN`. */
export const RECORTE_HORAS_MAX = 0.20;

/**
 * Crecimiento MÁXIMO tolerado de la duración de una sesión.
 *
 * `[evidencia]` **Frandsen 2025** (n=5.205): superar en más de un **+10%** la
 * sesión de carrera más larga de los últimos 30 días se asocia a un HR de
 * lesión de **1,64**. Es el número que convierte «hacer menos sesiones pero más
 * largas» de opinión en riesgo medido, y por eso el recorte de horas de arriba
 * existe: sin él, bajar la frecuencia manteniendo el presupuesto ALARGA cada
 * sesión superviviente.
 *
 * Aquí se usa como OBJETIVO del recorte (ver `factorRecorteHoras`), no como cap
 * sobre el histórico real de 30 días del atleta — eso último necesita el
 * histórico de actividades y es un arco aparte.
 */
export const TOPE_CRECIMIENTO_SESION = 0.10;

/**
 * Factor de horas a aplicar cuando la frecuencia de resistencia baja de
 * `sesionesAntes` a `sesionesDespues`.
 *
 * Se elige para que la duración MEDIA por sesión no crezca más del
 * `TOPE_CRECIMIENTO_SESION`, dentro de la banda de recorte que fijó el
 * entrenador:
 *
 *   f = clamp( (1 + TOPE) · sesionesDespues / sesionesAntes ,
 *              1 − RECORTE_HORAS_MAX , 1 − RECORTE_HORAS_MIN )
 *
 * Sin recorte de frecuencia (`sesionesDespues >= sesionesAntes`) devuelve **1**:
 * el recorte de horas NO se aplica porque sí — solo acompaña a la bajada de
 * frecuencia. Esa es la razón de que el aviso `volumen_recortado` pueda no
 * dispararse nunca en un plan que cabe.
 *
 * @example
 * factorRecorteHoras(10, 10) // 1     (no baja la frecuencia → no se toca nada)
 * factorRecorteHoras(10, 9)  // 0.90  (recorte mínimo; media por sesión plana)
 * factorRecorteHoras(9, 6)   // 0.80  (recorte máximo; aun así la media sube)
 */
export function factorRecorteHoras(sesionesAntes: number, sesionesDespues: number): number {
  if (!Number.isFinite(sesionesAntes) || !Number.isFinite(sesionesDespues)) return 1;
  if (sesionesAntes <= 0 || sesionesDespues >= sesionesAntes) return 1;
  const objetivo = (1 + TOPE_CRECIMIENTO_SESION) * (sesionesDespues / sesionesAntes);
  return Math.min(1 - RECORTE_HORAS_MIN, Math.max(1 - RECORTE_HORAS_MAX, objetivo));
}

/**
 * Crecimiento RELATIVO de la duración media por sesión tras aplicar el recorte
 * de frecuencia y el de horas. `0` = plana; `0.14` = +14%.
 *
 * Es el dato honesto del aviso: cuando la agenda aprieta tanto que ni el
 * recorte máximo del 20% mantiene la media, el coach debe verlo — el motor NO
 * puede resolverlo solo sin añadir un día, que está PROHIBIDO
 * (`MAX_DIAS_ENTRENO_SEMANA`).
 */
export function crecimientoDuracionMedia(
  sesionesAntes: number,
  sesionesDespues: number,
  factorHoras: number,
): number {
  if (sesionesDespues <= 0 || sesionesAntes <= 0) return 0;
  return factorHoras * (sesionesAntes / sesionesDespues) - 1;
}

/* -------------------------------------------------------------------------- */
/* 6. LOS PROHIBIDOS                                                          */
/* -------------------------------------------------------------------------- */

/**
 * PARÁMETRO DE DOCTRINA · días de ENTRENO máximos por semana. **Valor inicial
 * 5 — a calibrar solo por el coach.** Prohíbe DOS cosas, en dos direcciones:
 *
 *   1. Resolver un desbordamiento añadiendo un 6º día que el atleta no tiene
 *      (el prohibido de siempre del reparto del gimnasio).
 *   2. Leer «días disponibles» como «días que hay que llenar» (J3, veredicto
 *      del juez entrenador 2026-08-21: 7,0 días de 7 ocupados en cinco planes,
 *      también en las semanas REC). Los días DISPONIBLES del atleta son un
 *      TECHO que él ofrece, no una cuota a agotar: el motor planifica sobre
 *      `min(declarados, este techo)` — ver `diasEfectivosDeEntreno` — y cuando
 *      recorta lo AVISA (`dias_entreno_recortados`), nunca en silencio.
 *
 * `[evidencia]` **Ristolainen 2014**: menos de 2 días de descanso a la semana
 * multiplica por **5,2** el riesgo de lesión (IC 95% 1,89-14,06).
 */
export const MAX_DIAS_ENTRENO_SEMANA = 5;

/** Días de descanso mínimos por semana. Mismo origen: Ristolainen 2014.
 * **A calibrar solo por el coach** (con `MAX_DIAS_ENTRENO_SEMANA`: 7−5=2). */
export const MIN_DIAS_DESCANSO_SEMANA = 2;

/**
 * ¿Este número de días de entreno deja los días de descanso que pide la
 * doctrina? Puro; la usan los tests como guardarraíl del reparto.
 */
export function respetaDiasDeDescanso(diasDeEntreno: number): boolean {
  return 7 - diasDeEntreno >= MIN_DIAS_DESCANSO_SEMANA;
}

/** Resultado de aplicar el techo de doctrina a los días declarados. */
export interface DiasEfectivos {
  /** Días de entreno que el plan USA: `min(declarados, techo)`. */
  dias: number;
  /** true ⇔ el techo de doctrina recortó lo declarado (7→5, 6→5). */
  recortadoPorDoctrina: boolean;
}

/**
 * Días de entreno EFECTIVOS de la semana: los declarados por el atleta, capados
 * al techo de doctrina. Es el cableado del hallazgo J3 («el plan no respira»):
 * esta regla existía escrita aquí arriba y no la llamaba nadie — cuarta
 * aparición del patrón «motor que nadie llama» en este proyecto.
 *
 * `techo` admite override (mismo patrón que `resolverHorizonte`,
 * doctrina-horizonte.ts: el parámetro existe para el día en que el coach quiera
 * calibrarlo por atleta o por plan; hoy ningún caller lo pasa y manda la
 * doctrina). Un override basura (0, negativo, decimal, NaN) cae al default.
 *
 * PREGUNTA ABIERTA AL COACH (J3, semanas REC): el juez señala que también las
 * semanas de descarga salían 7/7. Este techo general ya las arregla (≥2 días
 * libres también en REC), pero ¿la semana REC merece un techo MENOR aún
 * (p. ej. 4 días)? No se inventa aquí: se deja el techo único hasta que él
 * lo dicte.
 *
 * Puro y determinista. Declarados fuera de [0,7] se sanean igual que en
 * `repartirSemana`.
 */
export function diasEfectivosDeEntreno(
  diasDeclarados: number,
  techo: number = MAX_DIAS_ENTRENO_SEMANA,
): DiasEfectivos {
  const declarados = Number.isFinite(diasDeclarados)
    ? Math.max(0, Math.min(7, Math.floor(diasDeclarados)))
    : 7;
  const techoUsable =
    Number.isFinite(techo) && Number.isInteger(techo) && techo >= 1
      ? techo
      : MAX_DIAS_ENTRENO_SEMANA;
  const dias = Math.min(declarados, techoUsable);
  return { dias, recortadoPorDoctrina: dias < declarados };
}

/* -------------------------------------------------------------------------- */
/* 7. LO QUE NO SE RECORTA NUNCA                                              */
/* -------------------------------------------------------------------------- */

/**
 * Intensidad relativa MÍNIMA (% de 1RM) que hace efecto. Es lo que **no** se
 * recorta cuando se recorta el gimnasio: la dosis-respuesta preventiva de
 * Lauersen 2018 es sobre **VOLUMEN**, y en los dos metaanálisis mayores (n=652
 * y n=894) las **sesiones/semana NO fueron moderador** del efecto — se puede
 * quitar una sesión y redistribuir su volumen; no se puede bajar la carga.
 *
 * `[evidencia]` **Llanos-Lagos 2024** (*Sports Medicine* 54(7):1801-1833, DOI
 * 10.1007/s40279-024-02018-z): las cargas submáximas (40-79% 1RM) **no dan
 * efecto significativo**; el efecto está en ≥80% 1RM. Coincide con la «regla
 * crítica del taper» del documento del entrenador: al acercarse la carrera NO
 * se baja la carga, se baja el volumen y la frecuencia.
 *
 * La escalera del entrenador (`STRENGTH_LADDER`, strength-volume.ts) llega
 * exactamente a 80% en su peldaño alto, así que este suelo NO obliga a tocarla.
 */
export const INTENSIDAD_MINIMA_PCT_1RM = 80;
