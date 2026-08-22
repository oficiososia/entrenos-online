/**
 * reparto-gimnasio.ts — EL ORDEN DE CESIÓN cuando la resistencia y el gimnasio
 * no caben en los días disponibles del atleta.
 *
 * Puro y determinista (sin DB, sin IA): lo llama la siembra de la foto
 * (`seed-plan-volume-core.ts`) una vez por microciclo. Los PARÁMETROS viven en
 * `doctrina-gimnasio.ts` (fuente única, con procedencia); aquí solo está el
 * ALGORITMO que los aplica.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EL PROBLEMA
 *
 * La agenda del atleta tiene `días × maxPorDía` huecos. La foto prescribe
 * sesiones de resistencia + sesiones de gimnasio. Cuando la suma se pasa, algo
 * tiene que ceder — y QUIÉN cede es doctrina del entrenador, no del código.
 *
 * Antes de esto cedía SIEMPRE la FRECUENCIA de resistencia, manteniendo las
 * horas: menos sesiones, más largas. El entrenador lo rechazó — «hacer menos
 * sesiones pero más largas es pésimo» — y pidió literatura. Volvió con 22
 * referencias verificadas en fuente primaria, y sus conclusiones operativas son
 * el ORDEN DE CESIÓN que implementa este fichero:
 *
 *   (a) LA FUERZA COMPARTE DÍA con una sesión de resistencia SUAVE (Z1/Z2)
 *       antes de gastar un hueco entero.        [evidencia] Doma & Deakin 2014
 *   (b) RECORTAR el gimnasio hasta el suelo de la fase, redistribuyendo el
 *       volumen (no borrándolo).                [evidencia] Lauersen 2018,
 *                                                Spiering 2021, Llanos-Lagos 2024
 *   (c) RECORTAR HORAS de resistencia un 10-20%, preservando la intensidad.
 *                                               [evidencia] Cove 2025, Frandsen 2025
 *   (d) SOLO ENTONCES bajar la frecuencia de resistencia — y con aviso.
 *
 * Y TRES PROHIBIDOS que este reparto no puede violar por construcción:
 *   · NUNCA añadir un día de entreno (`diasNecesarios ≤ diasDisponibles`
 *     siempre).                                 [evidencia] Ristolainen 2014
 *   · NUNCA llenar la semana entera aunque el atleta la ofrezca: los días
 *     declarados se capan al techo de doctrina (`diasEfectivosDeEntreno`,
 *     ≥2 días de descanso — J3 «el plan no respira», veredicto 2026-08-21).
 *                                               [evidencia] Ristolainen 2014
 *   · NUNCA alargar las sesiones supervivientes sin freno: el paso (c) existe
 *     justo para eso.                           [evidencia] Frandsen 2025
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ (a) RECUPERA HUECOS DE VERDAD
 *
 * El modelo de capacidad de esta app es `días × maxPorDía` HUECOS, y hasta
 * ahora el gimnasio gastaba uno entero (`capSessionsByDays(..., reservedSessions)`,
 * discipline-volume.ts). El paso (a) dice que una sesión de fuerza emparejada
 * con una sesión SUAVE del mismo día **no gasta hueco**: van el mismo día,
 * separadas ≥3 h (idealmente 6), la resistencia primero.
 *
 * Caso MEDIDO por el entrenador — 5 días · fase base:
 *   capacidad = 5 × 2 = 10 huecos
 *   demanda   = 10 resistencia + 3 gimnasio = 13   → sobran 3
 *   paso (a)  = 3 sesiones de fuerza comparten día con una suave
 *   resultado = 10 resistencia (INTACTA) + 3 gimnasio, 0 huecos de más
 * Los pasos (b), (c) y (d) NO llegan a ejecutarse. Es el test que fija este
 * comportamiento (`reparto-gimnasio.test.ts`).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ NO HACE ESTE MÓDULO
 *
 * NO elige el DÍA de cada sesión: eso es `scheduleWeek` (resistencia) y
 * `placeStrengthSessions` (fuerza), que ya prefieren dejar la fuerza lejos de
 * las duras y cuyo resultado audita `countPlacementBreaches`. Aquí solo se
 * decide el CONTEO y el presupuesto de horas — la coordenada que la foto
 * siembra. Las dos capas siguen midiendo lo suyo, y el aviso
 * `calendario_ajustado` sigue pudiendo dispararse si la colocación real rompe
 * algo (no se ha vaciado de sentido).
 */

import { capSessionsByDays, type Discipline } from "./discipline-volume";
import {
  crecimientoDuracionMedia,
  diasEfectivosDeEntreno,
  factorRecorteHoras,
  RECORTE_HORAS_MAX,
} from "./doctrina-gimnasio";

/** Los cuatro escalones del orden de cesión, en el orden en que se aplican. */
export type CodigoCesion =
  | "gym_comparte_dia"
  | "gym_recortado"
  | "volumen_recortado"
  | "frecuencia_recortada";

/**
 * UNA cesión aplicada a UNA semana, con la magnitud exacta de lo que se cedió.
 * Unión discriminada: cada código lleva los datos que su aviso necesita y
 * ninguno más (no hay campos "opcionales que a veces valen").
 */
export type CesionAplicada =
  | {
      codigo: "gym_comparte_dia";
      /** Sesiones de fuerza que comparten día con una de resistencia suave. */
      sesionesCompartidas: number;
    }
  | {
      codigo: "gym_recortado";
      /** Sesiones de gimnasio que pedía la doctrina para esta semana. */
      de: number;
      /** Sesiones de gimnasio que finalmente caben. */
      a: number;
    }
  | {
      codigo: "volumen_recortado";
      /** % de horas de resistencia recortado (10-20). */
      recortePct: number;
      /**
       * % que aun así crece la duración MEDIA por sesión (0 = plana). Positivo
       * significa que ni el recorte máximo pudo evitar sesiones más largas: el
       * coach tiene que verlo.
       */
      crecimientoSesionPct: number;
    }
  | {
      codigo: "frecuencia_recortada";
      /** Sesiones de resistencia que pedía la foto. */
      de: number;
      /** Sesiones de resistencia que caben en la agenda. */
      a: number;
    };

export interface RepartoSemanaInput {
  /**
   * Sesiones de resistencia por disciplina, YA escaladas por el factor de tipo
   * de semana (es lo que la foto quiere sembrar antes de mirar la agenda).
   */
  sesionesResistencia: Record<Discipline, number>;
  /** Gimnasio que pide la doctrina (`sesionesDeGymPorSemana`). */
  gymPedido: number;
  /** Suelo de gimnasio de la fase (`minimoDeGymPorSemana`). */
  gymMinimo: number;
  /**
   * Días entrenables DECLARADOS del atleta. El reparto nunca añade ninguno — y
   * desde J3 tampoco los llena porque sí: son un TECHO que el atleta ofrece,
   * capado además al techo de doctrina (`diasEfectivosDeEntreno`: con 6-7
   * declarados el reparto planifica sobre 5, garantizando ≥2 días libres).
   * El AVISO de ese recorte lo emite el caller (`seedPlanVolumeCore`,
   * `dias_entreno_recortados`), que es quien conoce el plan.
   */
  diasDisponibles: number;
  /** Tope de sesiones por día (2 normal, 1 en taper). */
  maxPorDia: number;
  /**
   * Sesiones de resistencia SUAVES (Z1/Z2) de la semana: las únicas que pueden
   * compartir día con una sesión de fuerza sin salir comprometidas (Doma &
   * Deakin 2014). El caller la estima con `sesionesSuavesEstimadas`.
   */
  sesionesCompartibles: number;
}

export interface RepartoSemana {
  /** Sesiones de resistencia por disciplina que de verdad se siembran. */
  sesionesResistencia: Record<Discipline, number>;
  /** Sesiones de gimnasio que de verdad se siembran. */
  gym: number;
  /** De ellas, cuántas comparten día con una sesión suave (no gastan hueco). */
  gymQueComparteDia: number;
  /** De ellas, cuántas ocupan un hueco entero de la agenda. */
  gymQueOcupaHueco: number;
  /**
   * Factor a aplicar a las HORAS de resistencia de la semana. `1` = sin
   * recorte (el caso normal). `<1` solo cuando hubo que bajar la frecuencia.
   */
  factorHoras: number;
  /**
   * Días de entreno que necesita este reparto: `ceil(sesiones_que_ocupan_hueco
   * / maxPorDía)`. **Invariante: siempre ≤ `min(diasDisponibles,
   * MAX_DIAS_ENTRENO_SEMANA)`** — el motor no puede resolver un desbordamiento
   * añadiendo un día, ni llenar la semana entera aunque el atleta la ofrezca
   * (Ristolainen 2014; J3 «el plan no respira»).
   */
  diasNecesarios: number;
  /** Cesiones aplicadas, EN EL ORDEN DE LA DOCTRINA. Vacío = todo cupo. */
  cesiones: CesionAplicada[];
}

/** Suma de un `Record<Discipline, number>` ignorando negativos. */
function total(counts: Record<Discipline, number>): number {
  return Object.values(counts).reduce((a: number, n) => a + Math.max(0, n), 0);
}

/**
 * Estimación PRUDENTE de cuántas sesiones de resistencia de la semana son
 * suaves (Z1/Z2) y por tanto pueden compartir día con la fuerza.
 *
 * No se inventa una fracción nueva: se usa el techo de DURAS que el propio
 * motor ya impone por agenda (`topeSesionesDurasPorAgenda`, discipline-volume.ts
 * — el `hardCap` del reparto de zonas). Si como mucho puede haber `topeDuras`
 * sesiones duras, entonces al menos `total − topeDuras` son suaves. Es una
 * COTA INFERIOR: el reparto real de zonas de una fase base tiene bastantes más
 * suaves que esto, así que el paso (a) nunca comparte de más.
 *
 * Nota de honestidad: Z3 (tempo) no cuenta como compartible (ver
 * `ZONA_MAX_COMPARTIBLE_CON_FUERZA`), y esta cota lo mete en el saco de las
 * suaves. Es el precio de estimar sin conocer el reparto de zonas, que se
 * decide después (foto-fill.ts). El error va en la dirección segura mientras
 * `topeDuras` sea generoso, y la colocación real la sigue auditando
 * `countPlacementBreaches`.
 */
export function sesionesSuavesEstimadas(
  totalSesionesResistencia: number,
  topeDuras: number,
): number {
  return Math.max(0, Math.floor(totalSesionesResistencia) - Math.max(0, Math.floor(topeDuras)));
}

/** Redondea a 1 decimal (los % de los avisos). */
function pct1(n: number): number {
  return Math.round(n * 1000) / 10;
}

/**
 * Aplica el ORDEN DE CESIÓN del entrenador a UNA semana. Puro y determinista.
 *
 * Devuelve SIEMPRE un reparto colocable: `diasNecesarios ≤ diasDisponibles`.
 * Cuando no hubo que ceder nada, `cesiones` está vacío y `factorHoras` es 1 —
 * que es lo que hace que los cuatro avisos puedan NO dispararse.
 */
export function repartirSemana(input: RepartoSemanaInput): RepartoSemana {
  // J3 · EL PLAN RESPIRA: los días declarados son un techo OFRECIDO, no una
  // cuota a llenar. Se capa aquí, estructuralmente, para que NINGÚN caller
  // pueda repartir una semana sin días de descanso (≥2, Ristolainen 2014) —
  // la regla existía escrita en doctrina-gimnasio.ts y no la llamaba nadie.
  const dias = diasEfectivosDeEntreno(
    Number.isFinite(input.diasDisponibles) ? input.diasDisponibles : 7,
  ).dias;
  const maxPorDia = Number.isFinite(input.maxPorDia) ? Math.max(1, Math.floor(input.maxPorDia)) : 2;
  const capacidad = dias * maxPorDia;

  const resistenciaPedida = { ...input.sesionesResistencia };
  const totalPedido = total(resistenciaPedida);

  const gymPedido = Number.isFinite(input.gymPedido) ? Math.max(0, Math.floor(input.gymPedido)) : 0;
  const gymMinimo = Math.min(
    gymPedido,
    Number.isFinite(input.gymMinimo) ? Math.max(0, Math.floor(input.gymMinimo)) : 0,
  );

  const cesiones: CesionAplicada[] = [];
  let gym = gymPedido;
  /** Huecos que faltan. >0 = la semana no cabe tal cual está. */
  let deficit = totalPedido + gym - capacidad;

  // ── (a) LA FUERZA COMPARTE DÍA ────────────────────────────────────────────
  // Solo lo NECESARIO: con la agenda holgada, cada sesión de fuerza se queda su
  // propio día (mejor recuperación) y este aviso NO se dispara.
  //
  // En TAPER (`maxPorDia === 1`) NO se comparte: la semana de afilamiento
  // reduce frecuencia, no multiplica sesiones por día — es la misma doctrina
  // que ya impone `maxPerDay = 1` en la siembra y en `assignStrengthSessions`.
  let gymQueComparteDia = 0;
  if (deficit > 0 && gym > 0 && maxPorDia >= 2) {
    const techo = Math.min(
      gym, // no se comparte lo que no existe
      dias, // ≤1 sesión de fuerza por día: nunca dos el mismo
      Math.max(0, Math.floor(input.sesionesCompartibles)), // hace falta una suave con la que emparejar
    );
    gymQueComparteDia = Math.max(0, Math.min(deficit, techo));
    if (gymQueComparteDia > 0) {
      deficit -= gymQueComparteDia;
      cesiones.push({ codigo: "gym_comparte_dia", sesionesCompartidas: gymQueComparteDia });
    }
  }

  let gymQueOcupaHueco = gym - gymQueComparteDia;

  // ── (b) RECORTAR EL GIMNASIO hasta el suelo de la fase ────────────────────
  // Solo libera hueco el gimnasio que OCUPA hueco: quitar una sesión que ya
  // comparte día no devuelve nada a la agenda (y sería recortar por nada).
  if (deficit > 0 && gym > gymMinimo && gymQueOcupaHueco > 0) {
    const recortable = Math.min(gym - gymMinimo, gymQueOcupaHueco, deficit);
    if (recortable > 0) {
      gym -= recortable;
      gymQueOcupaHueco -= recortable;
      deficit -= recortable;
    }
  }

  // (b-bis) SUELO DE SEGURIDAD: el gimnasio nunca se queda con TODOS los huecos
  // de la semana. Con una agenda mínima (p.ej. 1 día en taper) el suelo de fase
  // podría dejar cero huecos para la resistencia, y este plan es de un
  // triatleta: la resistencia es la sesión prioritaria. Aquí sí se baja del
  // suelo de fase, a propósito y avisado.
  if (totalPedido > 0 && gymQueOcupaHueco > Math.max(0, capacidad - 1)) {
    const excedente = gymQueOcupaHueco - Math.max(0, capacidad - 1);
    gym -= excedente;
    gymQueOcupaHueco -= excedente;
    deficit -= excedente;
  }

  if (gym < gymPedido) {
    cesiones.push({ codigo: "gym_recortado", de: gymPedido, a: gym });
  }

  // ── (c) + (d) RECORTE DE HORAS Y, SOLO ENTONCES, DE FRECUENCIA ────────────
  // El recorte de HORAS no libera huecos por sí solo (un hueco es una sesión,
  // no una hora): lo que hace es impedir que la bajada de frecuencia ALARGUE
  // las sesiones supervivientes, que es exactamente lo que el entrenador
  // rechazó. Por eso van juntos y en este orden — las horas se recortan ANTES
  // de que la frecuencia pueda hacer daño.
  let sesionesResistencia = resistenciaPedida;
  let factorHoras = 1;
  if (deficit > 0) {
    sesionesResistencia = capSessionsByDays(resistenciaPedida, dias, maxPorDia, gymQueOcupaHueco);
    const totalFinal = total(sesionesResistencia);
    if (totalFinal < totalPedido) {
      factorHoras = factorRecorteHoras(totalPedido, totalFinal);
      const crecimiento = crecimientoDuracionMedia(totalPedido, totalFinal, factorHoras);
      cesiones.push({
        codigo: "volumen_recortado",
        recortePct: pct1(1 - factorHoras),
        crecimientoSesionPct: pct1(Math.max(0, crecimiento)),
      });
      cesiones.push({ codigo: "frecuencia_recortada", de: totalPedido, a: totalFinal });
    }
  }

  const totalFinal = total(sesionesResistencia);
  const diasNecesarios =
    maxPorDia > 0 ? Math.ceil((totalFinal + gymQueOcupaHueco) / maxPorDia) : 0;

  return {
    sesionesResistencia,
    gym,
    gymQueComparteDia,
    gymQueOcupaHueco,
    factorHoras,
    diasNecesarios,
    cesiones,
  };
}

/* -------------------------------------------------------------------------- */
/* AGREGADO DE TODO EL PLAN — lo que alimenta los avisos                      */
/* -------------------------------------------------------------------------- */

/**
 * Cesiones de TODAS las semanas del plan, agregadas. Es lo que
 * `seedPlanVolumeCore` devuelve y lo que `fillFotoGridCore` traduce a avisos.
 *
 * Un aviso por CÓDIGO y por plan — la tabla `plan_warnings` tiene
 * `unique (periodization_id, code)`, así que N instancias tienen que caber en
 * UN mensaje (mismo patrón que `levelGapWarning`).
 */
export interface CesionesGimnasio {
  /** Semanas en las que alguna sesión de fuerza comparte día con una suave. */
  semanasComparteDia: number;
  /** Sesiones de fuerza que comparten día, sumadas sobre todo el plan. */
  sesionesCompartidas: number;
  /** Semanas en las que el gimnasio se recortó. */
  semanasGymRecortado: number;
  /** Sesiones de gimnasio perdidas en total. */
  sesionesGymRecortadas: number;
  /** Semanas en las que se recortaron horas de resistencia. */
  semanasVolumenRecortado: number;
  /** Recorte de horas MÁXIMO aplicado a una semana, en % (10-20). */
  recorteHorasPctMax: number;
  /** Crecimiento MÁXIMO de la duración media por sesión, en % (0 = plana). */
  crecimientoSesionPctMax: number;
  /** Semanas en las que hubo que bajar la frecuencia de resistencia. */
  semanasFrecuenciaRecortada: number;
  /** Sesiones de resistencia perdidas en total. */
  sesionesResistenciaPerdidas: number;
}

/** Acumulador vacío: todas las cuentas a 0 (ninguna cesión ⇒ ningún aviso). */
export function cesionesGimnasioVacias(): CesionesGimnasio {
  return {
    semanasComparteDia: 0,
    sesionesCompartidas: 0,
    semanasGymRecortado: 0,
    sesionesGymRecortadas: 0,
    semanasVolumenRecortado: 0,
    recorteHorasPctMax: 0,
    crecimientoSesionPctMax: 0,
    semanasFrecuenciaRecortada: 0,
    sesionesResistenciaPerdidas: 0,
  };
}

/** Acumula las cesiones de UNA semana en el agregado del plan. Muta `acc`. */
export function acumularCesiones(
  acc: CesionesGimnasio,
  cesiones: readonly CesionAplicada[],
): CesionesGimnasio {
  for (const c of cesiones) {
    switch (c.codigo) {
      case "gym_comparte_dia":
        acc.semanasComparteDia += 1;
        acc.sesionesCompartidas += c.sesionesCompartidas;
        break;
      case "gym_recortado":
        acc.semanasGymRecortado += 1;
        acc.sesionesGymRecortadas += Math.max(0, c.de - c.a);
        break;
      case "volumen_recortado":
        acc.semanasVolumenRecortado += 1;
        acc.recorteHorasPctMax = Math.max(acc.recorteHorasPctMax, c.recortePct);
        acc.crecimientoSesionPctMax = Math.max(
          acc.crecimientoSesionPctMax,
          c.crecimientoSesionPct,
        );
        break;
      case "frecuencia_recortada":
        acc.semanasFrecuenciaRecortada += 1;
        acc.sesionesResistenciaPerdidas += Math.max(0, c.de - c.a);
        break;
      default: {
        const _exhaustive: never = c;
        throw new Error(`[acumularCesiones] cesión no manejada: ${JSON.stringify(_exhaustive)}`);
      }
    }
  }
  return acc;
}

/** ¿Hubo alguna cesión en todo el plan? (`false` ⇒ ningún aviso de reparto). */
export function hayCesiones(c: CesionesGimnasio): boolean {
  return (
    c.semanasComparteDia > 0 ||
    c.semanasGymRecortado > 0 ||
    c.semanasVolumenRecortado > 0 ||
    c.semanasFrecuenciaRecortada > 0
  );
}

/** Recorte máximo de horas que la doctrina permite, en % — para los textos. */
export const RECORTE_HORAS_MAX_PCT = Math.round(RECORTE_HORAS_MAX * 100);
