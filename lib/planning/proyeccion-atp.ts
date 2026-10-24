/**
 * proyeccion-atp.ts — LA PREGUNTA DEL ENTRENADOR, contestada de una vez.
 *
 * «Este atleta está en CTL 15, la carrera es en 16 semanas y quiere llegar a
 * 60. ¿Cuánto tiene que entrenar por semana, y esa rampa es segura o le voy a
 * romper?»
 *
 * Eso es el ATP de TrainingPeaks, y hasta hoy la app no podía tener esa
 * conversación: las CUATRO piezas que la contestan estaban construidas,
 * testeadas y sin un solo camino desde la interfaz —`git grep` de cada una
 * devolvía su definición y su test, nada más—:
 *
 *   · `deriveCtlObjetivo`      (ctl-objetivo.ts)  ¿a qué CTL se puede llegar?
 *   · `computeTssInverse`      (tss-inverse.ts)   ¿cuánto TSS por semana?
 *   · `assignMicrocycleTypes`  (peak-weeks.ts)    ¿qué semanas cargan y cuáles descargan?
 *   · `computeEventWindow`     (event-windows.ts) ¿cuánto dura el afinamiento y la recuperación?
 *
 * Estaba cableada la mitad que AVISA (`rampCapPerWeek`, vía `coach-metrics` y
 * `risk-signals`: pinta en rojo una rampa que ya se ha planificado) y sin
 * cablear la que RESPONDE. Este módulo es la que responde.
 *
 * ── PURO A PROPÓSITO ────────────────────────────────────────────────────────
 * Sin DB, sin IA, sin `server-only`. Es la PIEZA COMPARTIDA: hoy la consume la
 * tarjeta de la pestaña PMC de la ficha (`/athletes/[id]/pmc`) (donde el CTL de
 * partida está a la vista y con su procedencia); mañana puede consumirla el
 * alta de plan sin duplicar una sola cuenta. Un segundo cálculo de la rampa en
 * otra pantalla sería el error que `doctrina-carga.ts` documenta haber pagado
 * cinco veces.
 *
 * ── NO INVENTA NADA ─────────────────────────────────────────────────────────
 * Todo número sale con su PROCEDENCIA (`objetivo_procedencia`), igual que
 * `ciclo-de-recuperacion.ts` obliga a que el origen viaje con el valor. Si el
 * coach no ha fijado `athlete_goal_events.target_ctl`, el objetivo es el
 * fallback conservador de D-B (+10%) y se declara COMO fallback: la pantalla
 * tiene que poder decir «esto no lo has dicho tú» en vez de enseñar un número
 * con cara de medido.
 */

import {
  computeEventWindow,
  taperWeeksForEvent,
  type EventDistance,
  type EventPriority,
  type EventWindow,
} from "./event-windows";
import {
  deriveCtlObjetivo,
  rampCapPerWeek,
  type RampDiscipline,
} from "./ctl-objetivo";
import { assignMicrocycleTypes, type MicrocycleType } from "./peak-weeks";
import { computeTssInverse } from "./tss-inverse";

/* -------------------------------------------------------------------------- */
/* Doctrina que se aplica aquí y que NO se recalibra                          */
/* -------------------------------------------------------------------------- */

/**
 * Margen por debajo del CTL actual a partir del cual el plan es de
 * MANTENIMIENTO y no de construcción.
 *
 * **DECISIÓN DEL ENTRENADOR** (sesión 2026-06-17, doctrina ATP de
 * TrainingPeaks/Friel): «margen 5% → mantenimiento solo si
 * `CTL_obj < CTL_act × 0.95` (**no** `≤`)». La regla ingenua era
 * `CTL_obj ≤ CTL_act`; el coach le puso el margen para que un objetivo que
 * apenas roza el CTL actual no se lea como offseason.
 *
 * NO vive en `doctrina-carga.ts` a propósito, y la distinción importa: aquel
 * fichero es la fuente única de lo que **el motor obedece** (cap de rampa,
 * alphas del EWMA). Este umbral hoy NO lo obedece el motor —la doctrina ATP lo
 * registra como bug doctrinal pendiente: «hoy el motor hace build normal
 * cuando CTL_obj < CTL_act»—. Meterlo allí declararía una fuente compartida
 * que no está compartida, que es exactamente la clase de mentira que este
 * repo lleva un mes pagando. Cuando el motor lo obedezca, se muda.
 *
 * `[decision-coach]` el 5%; `[heuristica]` que el régimen se parta en tres.
 */
export const MARGEN_MANTENIMIENTO = 0.95;

/**
 * Semanas mínimas para que una proyección signifique algo. Por debajo de esto
 * la EWMA del CTL (tau = 42 días) apenas se mueve y la «rampa semanal» es
 * ruido de redondeo, no una decisión de entrenamiento.
 *
 * `[heuristica]` — no hay estudio del mínimo; es el suelo por debajo del cual
 * la aritmética deja de describir el entrenamiento.
 */
export const SEMANAS_MINIMAS_PROYECCION = 2;

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Qué clase de plan pide el objetivo. NO todo plan es una rampa hacia arriba:
 * la doctrina ATP contempla explícitamente el caso «ya está más en forma de lo
 * que la prueba pide».
 */
export type RegimenAtp =
  /** El objetivo está por encima del CTL actual: hay que construir. */
  | "rampa"
  /** Objetivo dentro del margen del CTL actual: sostener, ni subir ni bajar. */
  | "sostener"
  /** Objetivo por debajo del margen: mantenimiento / transición. */
  | "mantenimiento";

/** De dónde sale el CTL objetivo. Nunca se enseña el número sin esto. */
export type ProcedenciaObjetivo =
  /** `athlete_goal_events.target_ctl` — lo fijó el entrenador. */
  | "coach"
  /** Fallback D-B (+10% conservador) porque el coach no lo ha fijado. */
  | "defecto";

export interface ProyeccionAtpInput {
  /** CTL global de hoy, calculado al vuelo (`ctlAnclaDeHoy`). */
  ctl_actual: number;
  /** `athlete_goal_events.target_ctl`. `null` = el coach no lo ha fijado. */
  ctl_objetivo_coach: number | null;
  /** Semanas enteras entre hoy y el evento. */
  semanas: number;
  /** Modalidad del atleta/evento. `running` activa el sub-cap 5 de D-B. */
  disciplina: RampDiscipline;
  prioridad: EventPriority;
  distancia: EventDistance;
  /** Edad del atleta. `null` = sin ajuste (+30% de recuperación desde 50). */
  edad_atleta: number | null;
  /**
   * N del patrón «N+1» (`athletes.recovery_cycle_weeks`, ver
   * `ciclo-de-recuperacion.ts`). `null` → 3+1, el default de
   * `assignMicrocycleTypes`.
   */
  semanas_de_carga_por_ciclo: number | null;
  /**
   * Días de afinamiento / transición que el entrenador FIJÓ para esta
   * carrera (lib/carreras/ventana-de-carrera.ts: participación → carrera).
   * null/ausente = los de la prioridad y la distancia (la tabla de siempre).
   */
  dias_afinamiento_fijados?: number | null;
  dias_transicion_fijados?: number | null;
}

export interface ProyeccionAtp {
  regimen: RegimenAtp;

  /** CTL alcanzable en `semanas` respetando el cap D-B. */
  ctl_objetivo: number;
  objetivo_procedencia: ProcedenciaObjetivo;

  /** TSS/semana que sostiene `ctl_objetivo` (con la amortización de deload). */
  tss_semanal: number;
  /** TSS/día equivalente. */
  tss_diario: number;

  /**
   * Rampa que PIDE el objetivo del coach, sin capar (CTL/semana). `null`
   * cuando no hay objetivo del coach que pedir nada.
   */
  rampa_pedida: number | null;
  /** Rampa que el cap D-B permite de verdad (CTL/semana). */
  rampa_aplicada: number;
  /** Cap híbrido D-B para este atleta: `min(0,30·CTL, 8)`, 5 en carrera. */
  cap: number;
  /** ¿Cabe la rampa pedida dentro del cap? */
  dentro_del_cap: boolean;
  /** Cuánto se pasa la rampa pedida sobre el cap (CTL/sem). `null` si cabe. */
  exceso: number | null;
  /**
   * Semanas que harían falta para llegar al objetivo del coach a rampa capada.
   * `null` si no hay objetivo del coach o si ya cabe en la ventana.
   */
  semanas_necesarias: number | null;

  /** Semanas de carga (las que quedan tras el bloque de descarga). */
  semanas_carga: number;
  /** Semanas del mesociclo de descarga (`taperWeeksForEvent`). */
  semanas_descarga: number;
  /** Tipo de cada semana de carga: CARGA / IMPACTO / REC. */
  microciclos: MicrocycleType[];
  /** Cuántas de esas semanas son de descarga dentro del ciclo (REC). */
  semanas_rec: number;

  /** Ventana del evento: afinamiento en días, recorte, recuperación, TSB. */
  ventana: EventWindow;

  /**
   * La ventana no da para carga + descarga (`taperWeeksForEvent` cae a 0 por
   * el suelo de 4 semanas de carga).
   */
  ventana_insuficiente: boolean;

  /**
   * LA CUENTA SE HA DESPLOMADO y sus cifras no describen ningún plan.
   *
   * No es un umbral sobre el CTL de partida: es el resultado mirándose a sí
   * mismo. Todo lo de esta tarjeta es proporcional al ancla —el objetivo por
   * defecto es `CTL × 1,10`, el cap es `min(0,30·CTL, 8)`— así que con un
   * ancla minúscula el redondeo se lo come todo y la tarjeta publica frases
   * que son aritmética, no entrenamiento. Medido con `ctl_actual = 0,25`:
   * «Tiene que entrenar **0 TSS** por semana», «Llega a **0**», «Rampa segura
   * **−0,03/sem**», y ni un aviso.
   *
   * La condición es la degeneración en sí, no su causa: un objetivo que
   * redondea a 0 o una carga semanal de 0 TSS no son un plan bajo ninguna
   * doctrina. Quien lo consume debe pintar un HUECO, no las cifras.
   */
  degenerada: boolean;

  /** Avisos en el idioma del entrenador, ya ordenados por gravedad. */
  avisos: AvisoProyeccion[];
}

export interface AvisoProyeccion {
  gravedad: "critico" | "aviso" | "info";
  /** Clave estable para tests y telemetría. */
  clave:
    | "sin_objetivo"
    | "rampa_excede_cap"
    | "ventana_insuficiente"
    | "ventana_corta"
    | "mantenimiento"
    | "sostener"
    | "tope_absoluto";
  texto: string;
}

/* -------------------------------------------------------------------------- */
/* Cálculo                                                                     */
/* -------------------------------------------------------------------------- */

function redondea(n: number, decimales = 1): number {
  const f = 10 ** decimales;
  return Math.round(n * f) / f;
}

/**
 * Compone las cuatro piezas y devuelve lo que el entrenador necesita leer.
 *
 * ── SOBRE LOS DOS UMBRALES DE SEGURIDAD ─────────────────────────────────────
 * Hay dos, y NO se unifican aquí:
 *
 *   · **Cap híbrido D-B** (`rampCapPerWeek`): `min(0,30·CTL, 8)`, sub-cap 5 en
 *     carrera. Es la decisión LOCKED del entrenador y la que el motor obedece
 *     al generar. Para un atleta con CTL 15,8 vale 4,7 CTL/sem.
 *   · **Tope absoluto** (`computeTssInverse.is_safe`): el 8 pelado de
 *     `RAMPA_TOPE_CTL_SEM`, sin la parte porcentual.
 *
 * El primero es SIEMPRE igual o más estricto que el segundo, así que el
 * veredicto que se enseña es el suyo. El aviso del segundo se propaga tal cual
 * cuando dispara (solo por encima de 8, o sea casos estrictamente peores): no
 * se silencia ninguno y no se inventa un tercer número. Que los dos existan es
 * un hallazgo, no un arreglo — se anota, no se resuelve aquí.
 */
export function computeProyeccionAtp(
  input: ProyeccionAtpInput,
): ProyeccionAtp {
  const {
    ctl_actual,
    ctl_objetivo_coach,
    semanas,
    disciplina,
    prioridad,
    distancia,
    edad_atleta,
    semanas_de_carga_por_ciclo,
  } = input;

  if (!Number.isFinite(ctl_actual) || ctl_actual < 0) {
    throw new Error(
      `ctl_actual debe ser un número finito no negativo (recibido: ${ctl_actual}).`,
    );
  }
  if (!Number.isFinite(semanas) || semanas <= 0) {
    throw new Error(
      `semanas debe ser > 0 (recibido: ${semanas}). Sin ventana no hay plan que proyectar.`,
    );
  }

  const avisos: AvisoProyeccion[] = [];

  /* 1. Régimen: no todo plan sube. -------------------------------------- */
  const objetivoCoachUsable =
    ctl_objetivo_coach != null && Number.isFinite(ctl_objetivo_coach);

  let regimen: RegimenAtp = "rampa";
  if (objetivoCoachUsable) {
    const objetivo = ctl_objetivo_coach as number;
    if (objetivo < ctl_actual * MARGEN_MANTENIMIENTO) regimen = "mantenimiento";
    else if (objetivo <= ctl_actual) regimen = "sostener";
  }

  /* 2. CTL objetivo alcanzable (D-B). ------------------------------------ */
  const ctlObjetivo = deriveCtlObjetivo(
    ctl_actual,
    objetivoCoachUsable ? ctl_objetivo_coach : null,
    semanas,
    disciplina,
  );
  const objetivo_procedencia: ProcedenciaObjetivo = objetivoCoachUsable
    ? "coach"
    : "defecto";

  /* 3. Rampa: la pedida, el cap, y la que de verdad se aplica. ----------- */
  const cap = rampCapPerWeek(ctl_actual, disciplina);
  const rampaPedida = objetivoCoachUsable
    ? ((ctl_objetivo_coach as number) - ctl_actual) / semanas
    : null;
  const rampaAplicada = (ctlObjetivo - ctl_actual) / semanas;

  // Bajar de CTL no lleva cap de seguridad (mismo criterio que
  // `computeRampRate`: `raw <= 0` no se capa).
  const dentro_del_cap =
    rampaPedida == null || rampaPedida <= 0 || rampaPedida <= cap + 1e-9;
  const exceso = dentro_del_cap || rampaPedida == null
    ? null
    : redondea(rampaPedida - cap, 2);

  let semanas_necesarias: number | null = null;
  if (!dentro_del_cap && rampaPedida != null && cap > 0) {
    semanas_necesarias = Math.ceil(
      ((ctl_objetivo_coach as number) - ctl_actual) / cap,
    );
  }

  /* 4. TSS semanal (cálculo inverso TP). --------------------------------- */
  const inverso = computeTssInverse({
    ctl_actual,
    ctl_objetivo: ctlObjetivo,
    weeks_total: semanas,
  });

  /* 5. Ventana del evento + reparto de semanas. -------------------------- */
  const ventanaPorDefecto = computeEventWindow({
    priority: prioridad,
    distance: distancia,
    athlete_age: edad_atleta,
  });
  // Lo decidido carrera a carrera manda sobre la tabla (14-oct-2026).
  const ventana = {
    ...ventanaPorDefecto,
    taper_days: input.dias_afinamiento_fijados ?? ventanaPorDefecto.taper_days,
    recovery_days: input.dias_transicion_fijados ?? ventanaPorDefecto.recovery_days,
  };

  const semanas_descarga = taperWeeksForEvent({
    priority: prioridad,
    distance: distancia,
    plan_weeks: semanas,
    taper_days: input.dias_afinamiento_fijados ?? null,
  });
  const semanas_carga = Math.max(0, semanas - semanas_descarga);

  // `taperWeeksForEvent` devuelve 0 para prioridad C por doctrina (train
  // through), no por falta de sitio. Solo es «ventana insuficiente» cuando el
  // evento SÍ merecía afinamiento y el suelo de carga se lo comió.
  const ventana_insuficiente = prioridad !== "C" && semanas_descarga === 0;

  const patron =
    semanas_de_carga_por_ciclo != null &&
    Number.isInteger(semanas_de_carga_por_ciclo)
      ? `${semanas_de_carga_por_ciclo}+1`
      : null;
  const microciclos = assignMicrocycleTypes(semanas_carga, patron);
  const semanas_rec = microciclos.filter((m) => m === "REC").length;

  /* 6. Avisos, en el idioma del entrenador. ------------------------------ */
  if (!dentro_del_cap && exceso != null && rampaPedida != null) {
    const cola =
      semanas_necesarias != null
        ? ` Para llegar a ${redondea(ctl_objetivo_coach as number)} sin pasarte harían falta ${semanas_necesarias} semanas.`
        : "";
    avisos.push({
      gravedad: "critico",
      clave: "rampa_excede_cap",
      texto:
        `Subir a ${redondea(ctl_objetivo_coach as number)} en ${semanas} semanas pide ` +
        `${redondea(rampaPedida, 2)} de CTL por semana y el techo seguro de este atleta es ` +
        `${redondea(cap, 2)}: te pasas ${exceso}.${cola} ` +
        `Con la rampa segura llega a ${ctlObjetivo}.`,
    });
  }

  if (inverso.warning && !inverso.is_safe) {
    avisos.push({
      gravedad: "critico",
      clave: "tope_absoluto",
      texto: inverso.warning,
    });
  }

  if (ventana_insuficiente) {
    avisos.push({
      gravedad: "critico",
      clave: "ventana_insuficiente",
      texto:
        `${semanas} semanas no dan para cargar y afinar: el bloque de descarga ` +
        `dejaría menos de 4 semanas de carga, así que el plan sale sin descarga. ` +
        `Este evento pide ${ventana.taper_days} días de afinamiento.`,
    });
  }

  if (semanas < SEMANAS_MINIMAS_PROYECCION) {
    avisos.push({
      gravedad: "aviso",
      clave: "ventana_corta",
      texto:
        `Con ${semanas} semana${semanas === 1 ? "" : "s"} la forma casi no se mueve ` +
        `(el CTL tarda 42 días en responder). La cuenta sale, pero describe más el ` +
        `descanso previo que el entrenamiento.`,
    });
  }

  if (!objetivoCoachUsable) {
    // OJO: sin nombres de pantallas ni de pestañas. Este módulo es puro y lo
    // consumen varias superficies; un texto que diga dónde pulsar solo puede
    // escribirlo quien tiene el enlace delante (y quien puede pulsarlo para
    // comprobarlo). Ya se pagó una vez un aviso que mandaba a una «pestaña
    // Carga» que no existe.
    avisos.push({
      gravedad: "aviso",
      clave: "sin_objetivo",
      texto:
        `No has fijado el CTL objetivo de este evento, así que la cuenta usa el ` +
        `default prudente (+10% sobre el actual): describe la doctrina, no lo que ` +
        `tú quieres. Fija el objetivo y esta tarjeta proyecta lo que tú pides.`,
    });
  }

  if (regimen === "mantenimiento") {
    avisos.push({
      gravedad: "info",
      clave: "mantenimiento",
      texto:
        `El objetivo (${redondea(ctl_objetivo_coach as number)}) está por debajo de la ` +
        `forma de hoy (${redondea(ctl_actual)}): esto no es un plan de construcción sino ` +
        `de mantenimiento. Estímulo mínimo para no perder forma mientras baja la fatiga.`,
    });
  } else if (regimen === "sostener") {
    avisos.push({
      gravedad: "info",
      clave: "sostener",
      texto:
        `El objetivo (${redondea(ctl_objetivo_coach as number)}) y la forma de hoy ` +
        `(${redondea(ctl_actual)}) son casi el mismo número: el plan es sostener, no subir.`,
    });
  }

  const ORDEN = { critico: 0, aviso: 1, info: 2 } as const;
  avisos.sort((a, b) => ORDEN[a.gravedad] - ORDEN[b.gravedad]);

  const tss_semanal = Math.round(inverso.tss_semanal_promedio);

  return {
    regimen,
    ctl_objetivo: ctlObjetivo,
    objetivo_procedencia,
    tss_semanal,
    tss_diario: Math.round(inverso.tss_diario_promedio),
    rampa_pedida: rampaPedida == null ? null : redondea(rampaPedida, 2),
    rampa_aplicada: redondea(rampaAplicada, 2),
    cap: redondea(cap, 2),
    dentro_del_cap,
    exceso,
    semanas_necesarias,
    semanas_carga,
    semanas_descarga,
    microciclos,
    semanas_rec,
    ventana,
    ventana_insuficiente,
    degenerada: ctlObjetivo <= 0 || tss_semanal <= 0,
    avisos,
  };
}

/**
 * Semanas enteras entre dos fechas ISO (`YYYY-MM-DD`), redondeando hacia
 * arriba: 21 días → 3 semanas, 22 días → 4. Devuelve 0 o negativo si el evento
 * ya pasó — el caller decide qué hacer con eso (no se proyecta hacia atrás).
 */
export function semanasHasta(desdeIso: string, hastaIso: string): number {
  const d0 = Date.parse(`${desdeIso}T00:00:00Z`);
  const d1 = Date.parse(`${hastaIso}T00:00:00Z`);
  if (!Number.isFinite(d0) || !Number.isFinite(d1)) return 0;
  const dias = Math.round((d1 - d0) / 86_400_000);
  return dias <= 0 ? dias : Math.ceil(dias / 7);
}
