/**
 * materializacion-automatica.ts — PASO 3 de R2: que la semana entrante del
 * horizonte se rellene, AVISANDO antes.
 *
 * ── DESDE FUNCIONA-3: AVISA, Y SOLO ESCRIBE SI ÉL LO PIDE ───────────────────
 * «Que avise automático, pero que no se haga automático sin aviso» (el
 * dueño). Al abrir el plan solo corre `detectarSemanasDelHorizonte`, que LEE;
 * la pantalla lo convertía en un aviso «Las semanas del … están vacías —
 * Rellenar · Ahora no» (en la pantalla del plan, retirada el 15-oct-2026: hoy
 * sin llamante, ver materializacion-actions.ts)
 * y únicamente «Rellenar» llama a `materializarSemanasDelHorizonte`, con las
 * semanas que él vio (`soloEstas`) y envuelto en el lote de «Deshacer»
 * (lotes-deshacer.ts). La guarda de las semanas del entrenador sigue en el
 * motor. Lo que sigue describe el diseño original («sin que pulse nada»): sus
 * razones (por qué no es un cron, el sello como testigo) siguen valiendo para
 * el clic.
 *
 * Con el horizonte encendido (`doctrina-horizonte.ts`) el motor deja de escribir
 * el plan entero el día 1: solo escribe el calendario de las semanas DENTRO del
 * horizonte (hoy y las N−1 siguientes). El resto se queda como intención
 * («Prevista»). Eso abre un hueco nuevo que antes no existía: **alguien tiene
 * que materializar la semana entrante cuando le llega el turno**. Si nadie lo
 * hace, el atleta se queda sin entrenos — la casilla `hueco_en_curso`, la más
 * grave del modelo (`plan-temporal-state.ts`).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ ESTO **NO** ES UN CRON — no lo "arregles" reintroduciendo la clave
 * ─────────────────────────────────────────────────────────────────────────────
 * La respuesta obvia («una tarea programada de Vercel que barra los planes cada
 * noche») NO SE PUEDE ESCRIBIR EN ESTE REPO, y no por gusto:
 *
 *  1. Un cron NO TIENE SESIÓN. No hay `auth.uid()`, así que la RLS de
 *     `microcycles` / `workout_assignments` no deja leer ni escribir NADA.
 *  2. La única forma de saltarse la RLS sin sesión sería la clave de servicio, y
 *     la clave de servicio ESTÁ PROHIBIDA en el runtime: lo fija el test
 *     guardián `lib/supabase/no-service-role-in-runtime.test.ts`. Se sacó a
 *     propósito en 56b327a, **no está configurada en Vercel**, y un cliente
 *     creado con ella reventaría en producción con "supabaseKey is required".
 *  3. La otra salida sería una función SECURITY DEFINER en
 *     `supabase/migrations/` — el patrón que este repo sí usa. Pero
 *     materializar una semana son ~1.900 líneas de TypeScript
 *     (`assignCatalogWorkouts` + `assignStrengthSessions` + resolución de
 *     catálogo, niveles, ficha del atleta, PATH B…). Eso no cabe en una función
 *     SQL, y reescribirlo en PL/pgSQL sería mantener el motor dos veces.
 *
 * Así que la materialización corre **EN EL CONTEXTO DE SESIÓN DEL ENTRENADOR,
 * AL ABRIR EL PLAN**. Desde su punto de vista es automático (no pulsa nada);
 * desde el punto de vista de la arquitectura es una escritura más del coach
 * sobre sus propias filas, con su RLS de siempre y sin una sola clave nueva.
 *
 * El precio, dicho en voz alta: si NADIE abre el plan, no se materializa. Es
 * exactamente lo que ya advierte `doctrina-horizonte.ts` al explicar por qué el
 * interruptor es una variable de entorno y no un checkbox («con el horizonte
 * encendido, NO abrir la app tiene consecuencias que hoy no tiene»). La red de
 * seguridad de ese precio ya existe y es visible: `hueco_en_curso` /
 * `hueco_vivido` (`ESTADOS_SEMANA_ANOMALOS`), que la pantalla pinta en rojo.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PROPONE, NO PISA — y aun así ESCRIBE. Cómo se sostienen las dos cosas
 * ─────────────────────────────────────────────────────────────────────────────
 * El principio rector del núcleo es «propone, no pisa» (ver `calendar-drift.ts`).
 * Esto lo tensiona: escribe sin preguntar. Lo que lo hace legítimo es que
 * **solo escribe donde NO HAY NADA** y que **DEJA RASTRO**:
 *
 *   · Nunca toca una semana con entrenos — ni vivida, ni en curso, ni futura.
 *     No hay ni un borrado en este camino: si hay algo escrito, se aparta.
 *   · Nunca desmaterializa: el horizonte es un SUELO
 *     (`horizonte-materializacion.ts`), y aquí solo se AÑADE.
 *   · Cuando materializa algo lo DICE, por el canal de avisos que el coach ya
 *     lee: `plan_warnings` código `semanas_materializadas`
 *     («Se han puesto los entrenos de la semana del 24 ago»), más un recuadro
 *     en la propia página. Automático sin rastro sería una sorpresa; con rastro
 *     es un ayudante.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DOS PESTAÑAS ABIERTAS — el sello como TESTIGO
 * ─────────────────────────────────────────────────────────────────────────────
 * Dos pestañas del mismo plan disparan esto a la vez. Sin protección, las dos
 * pasarían la misma semana por el motor y el atleta acabaría con el doble de
 * entrenos.
 *
 * La protección NO es un lock nuevo: es una escritura CONDICIONAL sobre el sello
 * que ya existe (`microcycles.materialized_at`, migración
 * 20260820214439). Antes de tocar nada:
 *
 *     UPDATE microcycles SET materialized_at = now()
 *      WHERE id = ANY(candidatas) AND materialized_at IS NULL
 *  RETURNING id, week_start
 *
 * Postgres serializa las dos UPDATE sobre la misma fila: la segunda espera, y
 * al desbloquearse re-evalúa el `WHERE` sobre la versión ya actualizada, que
 * ya no cumple `IS NULL`. **Las filas devueltas son el testigo**: quien las
 * recibe materializa; quien recibe cero, no hace nada. Atómico, sin tabla de
 * locks y sin ventana entre "comprobar" y "actuar".
 *
 * Si la derivación falla DESPUÉS de reclamar, el sello se SUELTA (vuelve a
 * NULL) para que el siguiente intento pueda cogerlo: dejarlo sellado y vacío
 * condenaría esa semana a `hueco_en_curso` para siempre.
 *
 * PURO ARRIBA, IMPURO ABAJO: la decisión (`decidirSemanasAMaterializar`) no sabe
 * de Supabase ni del reloj; el orquestador es el único que habla con la BD y
 * NUNCA lanza.
 */

import type { Horizonte } from "./doctrina-horizonte";
import { resolverHorizonte } from "./doctrina-horizonte";
import { horizonteActivoDelPlan } from "./horizonte-del-plan";
import { estaDentroDelHorizonte } from "./horizonte-materializacion";
import { derivarCalendarioDeSemanas } from "./calendar-drift";
import { appendPlanWarning, semanasMaterializadasWarning } from "./plan-warnings";
import type { SupabaseLike as SeedSupabaseLike } from "./seed-plan-volume-core";
import { todayIso } from "./utils";

/* -------------------------------------------------------------------------- */
/* LA DECISIÓN — pura                                                          */
/* -------------------------------------------------------------------------- */

/** Una semana del plan con lo justo para decidir si le toca materializarse. */
export interface SemanaMaterializable {
  id: string;
  /** Lunes ISO, `YYYY-MM-DD` (contrato de `microcycles.week_start`). */
  week_start: string;
  /** `microcycles.materialized_at`. `null` = el motor nunca pasó por aquí. */
  materialized_at: string | null;
  /**
   * Nº de `workout_assignments` de la semana. Binario en la práctica: solo se
   * mira si es > 0. El llamador solo necesita un recuento REAL para las semanas
   * que caen dentro del horizonte (las demás quedan descartadas por fecha antes
   * de mirarlo), lo que le permite pedir a la BD dos o tres semanas en vez del
   * plan entero.
   */
  entrenos: number;
}

export interface DecisionMaterializacion {
  /** Las que hay que materializar AHORA. Es el ALCANCE, y sale solo de aquí. */
  aMaterializar: string[];
  /** `week_start` de esas mismas, en el orden de `aMaterializar`. El rastro. */
  weekStarts: string[];
  /** Dentro del horizonte pero YA con entrenos: no se tocan (ni una escritura). */
  yaConEntrenos: string[];
  /**
   * Dentro del horizonte, sin entrenos, pero YA SELLADAS: el motor pasó y no
   * dejó nada (catálogo sin cubrir, fallo, plan sin foto). NO se reintenta —
   * si no, cada apertura de la página relanzaría el motor entero contra una
   * semana que ya se sabe que no da nada. Queda visible como `hueco_en_curso` /
   * `hueco_vivido`, que es el sitio donde el coach debe verlo.
   */
  selladasSinEntrenos: string[];
  /** Fuera del horizonte (futuro lejano o ya vivido): se quedan como están. */
  fueraDelHorizonte: string[];
  /** El horizonte aplicado, CON su origen. Se devuelve para poder decirlo. */
  horizonte: Horizonte;
}

/**
 * ¿Qué semanas de este plan hay que materializar AHORA MISMO? PURA: `today` se
 * inyecta, no hay reloj propio ni consulta ninguna.
 *
 * Una semana entra si y solo si cumple LAS TRES:
 *   1. cae DENTRO del horizonte — `offsetSemanas ∈ [0, N−1]`, lo mismo que ya
 *      decide `estaDentroDelHorizonte`. Esto ya excluye lo VIVIDO (offset < 0),
 *      que jamás se toca;
 *   2. no tiene NI UN entreno escrito — así la semana en curso que ya tiene
 *      calendario (el caso normal) queda fuera, y la que el coach escribió a
 *      mano también;
 *   3. no está sellada — el motor no pasó nunca por ella.
 *
 * Las tres condiciones son de EXCLUSIÓN, así que el resultado es siempre un
 * subconjunto del horizonte y jamás puede ampliar el alcance.
 */
export function decidirSemanasAMaterializar(
  semanas: readonly SemanaMaterializable[],
  opciones: { horizonte: Horizonte; today?: string },
): DecisionMaterializacion {
  const today = opciones.today ?? todayIso();
  const { horizonte } = opciones;

  const aMaterializar: string[] = [];
  const weekStarts: string[] = [];
  const yaConEntrenos: string[] = [];
  const selladasSinEntrenos: string[] = [];
  const fueraDelHorizonte: string[] = [];

  for (const s of semanas) {
    if (!estaDentroDelHorizonte(s.week_start, horizonte.semanas, today)) {
      fueraDelHorizonte.push(s.id);
      continue;
    }
    // Un recuento imposible (negativo, NaN) se trata como 0 — mismo criterio
    // que `estadoDeSemana`: no puede ascender una semana a "ya tiene entrenos",
    // pero tampoco puede impedir que se materialice.
    const conEntrenos = Number.isFinite(s.entrenos) && s.entrenos > 0;
    if (conEntrenos) {
      yaConEntrenos.push(s.id);
      continue;
    }
    if (s.materialized_at != null) {
      selladasSinEntrenos.push(s.id);
      continue;
    }
    aMaterializar.push(s.id);
    weekStarts.push(s.week_start);
  }

  return {
    aMaterializar,
    weekStarts,
    yaConEntrenos,
    selladasSinEntrenos,
    fueraDelHorizonte,
    horizonte,
  };
}

/* -------------------------------------------------------------------------- */
/* EL ORQUESTADOR — impuro, y NUNCA lanza                                      */
/* -------------------------------------------------------------------------- */

/**
 * Por qué esta ejecución no materializó nada. Es para el LOG, no para el coach:
 * "no había nada que hacer" es el caso normal y no se le enseña.
 */
export type MotivoSinMaterializar =
  /** El interruptor está apagado. Comportamiento de hoy, bit a bit. */
  | "apagado"
  /** Ninguna semana cumple las tres condiciones. El caso normal. */
  | "sin_candidatas"
  /** Otra pestaña (u otra petición) se llevó el testigo primero. */
  | "otra_ejecucion"
  /** Algo falló. El plan se sigue viendo igual; solo se pierde la materialización. */
  | "error";

export interface ResultadoMaterializacion {
  /** Ids que ESTA ejecución ha materializado. Vacío = no se tocó nada. */
  materializadas: string[];
  /** `week_start` de esas semanas, ordenadas. Es lo que se le enseña al coach. */
  weekStarts: string[];
  /** Sesiones creadas por el motor. */
  created: number;
  /** `null` cuando sí se materializó algo. */
  motivo: MotivoSinMaterializar | null;
}

const NADA = (motivo: MotivoSinMaterializar): ResultadoMaterializacion => ({
  materializadas: [],
  weekStarts: [],
  created: 0,
  motivo,
});

/** Lo mínimo que hace falta del cliente. `rpc` porque el motor siembra horas. */
export type MaterializacionSupabase = SeedSupabaseLike;

/**
 * MATERIALIZA las semanas que acaban de entrar en el horizonte. Se llama al
 * ABRIR el plan, desde una server action, con la sesión del entrenador.
 *
 * CONTRATO DURO — esta función es un EXTRA y jamás puede tumbar la página:
 *   · NO LANZA nunca. Cualquier fallo (lectura, reclamo, motor) sale como
 *     `motivo: "error"` y queda en el log del servidor.
 *   · Con el interruptor APAGADO no hace ni una consulta y devuelve `"apagado"`.
 *   · No borra ni desmaterializa nada: solo escribe donde no había nada.
 *   · Es IDEMPOTENTE: la segunda ejecución no encuentra candidatas (las semanas
 *     ya tienen entrenos y sello) y devuelve `"sin_candidatas"`.
 *
 * @param today Se inyecta para poder testear sin congelar el reloj.
 * @param env   Para poder probar el interruptor sin tocar `process.env` global.
 */
/** Lo que el aviso necesita: qué semanas del horizonte están por rellenar. */
export interface SemanasPorRellenar {
  ids: string[];
  /** `week_start` de esas semanas, en el mismo orden. */
  weekStarts: string[];
  /** `null` si hay candidatas; si no, por qué no las hay. */
  motivo: MotivoSinMaterializar | null;
}

const NINGUNA = (motivo: MotivoSinMaterializar): SemanasPorRellenar => ({ ids: [], weekStarts: [], motivo });

/**
 * QUÉ SEMANAS DEL HORIZONTE ESTÁN POR RELLENAR — SOLO LEE, nunca escribe.
 *
 * «Que avise automático, pero que no se haga automático sin aviso» (el dueño,
 * Funciona-3): al abrir el plan, esto es lo ÚNICO que corre. La pantalla lo
 * convierte en un aviso («Las semanas del 19 y 26 oct están vacías — Rellenar ·
 * Ahora no») y solo al pulsar «Rellenar» se llama a
 * `materializarSemanasDelHorizonte`. Mismas tres condiciones de siempre
 * (`decidirSemanasAMaterializar`). NUNCA LANZA.
 */
export async function detectarSemanasDelHorizonte(
  supabase: MaterializacionSupabase,
  periodizationId: string,
  opciones?: { today?: string; env?: Record<string, string | undefined> },
): Promise<SemanasPorRellenar> {
  if (!(await horizonteActivoDelPlan(supabase, periodizationId, opciones?.env ?? process.env))) {
    return NINGUNA("apagado");
  }
  const today = opciones?.today ?? todayIso();
  try {
    const decision = await decidirDesdeLaBD(supabase, periodizationId, today);
    if ("motivo" in decision) return NINGUNA(decision.motivo);
    if (decision.aMaterializar.length === 0) return NINGUNA("sin_candidatas");
    return { ids: decision.aMaterializar, weekStarts: decision.weekStarts, motivo: null };
  } catch (err) {
    console.error("[detectarSemanasDelHorizonte] excepción:", err);
    return NINGUNA("error");
  }
}

/** Pasos 1-4 de siempre: semanas del plan → horizonte → recuento → decisión. Solo lee. */
async function decidirDesdeLaBD(
  supabase: MaterializacionSupabase,
  periodizationId: string,
  today: string,
): Promise<DecisionMaterializacion | { motivo: MotivoSinMaterializar }> {
  const horizonte = resolverHorizonte();

  // 1. Las semanas del plan. Dos consultas encadenadas (mesociclos → semanas)
  //    en vez de un join filtrado, igual que `fillFotoGridCore`.
  const { data: mesos, error: mesoErr } = await supabase
    .from("mesocycles")
    .select("id")
    .eq("periodization_id", periodizationId);
  if (mesoErr) {
    console.error("[materializacion] mesocycles:", mesoErr.message);
    return { motivo: "error" };
  }
  const mesoIds = ((mesos ?? []) as Array<{ id: string }>).map((m) => m.id);
  if (mesoIds.length === 0) return { motivo: "sin_candidatas" };

  const { data: micros, error: microErr } = await supabase
    .from("microcycles")
    .select("id, week_start, materialized_at")
    .in("mesocycle_id", mesoIds);
  if (microErr) {
    console.error("[materializacion] microcycles:", microErr.message);
    return { motivo: "error" };
  }
  const microRows = ((micros ?? []) as Array<{
    id: string;
    week_start: string;
    materialized_at: string | null;
  }>).filter((m) => m.id != null && m.week_start != null);

  // 2. PREFILTRO POR FECHA (puro) antes de contar entrenos: dos o tres semanas,
  //    lejos del tope de 1.000 filas de PostgREST.
  const enHorizonte = microRows.filter((m) =>
    estaDentroDelHorizonte(m.week_start, horizonte.semanas, today),
  );
  if (enHorizonte.length === 0) return { motivo: "sin_candidatas" };
  // Las ya selladas no se deciden ni se cuentan: el motor ya pasó.
  const sinSello = enHorizonte.filter((m) => m.materialized_at == null);
  if (sinSello.length === 0) return { motivo: "sin_candidatas" };

  // 3. ¿Tienen entrenos? Cualquier asignación cuenta, sea del motor o del
  //    coach. Sin recuento, nada: asumir «vacío» sería sembrar encima de lo suyo.
  const { data: asigs, error: asigErr } = await supabase
    .from("workout_assignments")
    .select("microcycle_id")
    .in("microcycle_id", sinSello.map((m) => m.id));
  if (asigErr) {
    console.error("[materializacion] workout_assignments:", asigErr.message);
    return { motivo: "error" };
  }
  const entrenosPorSemana = new Map<string, number>();
  for (const r of (asigs ?? []) as Array<{ microcycle_id: string | null }>) {
    if (r.microcycle_id == null) continue;
    entrenosPorSemana.set(r.microcycle_id, (entrenosPorSemana.get(r.microcycle_id) ?? 0) + 1);
  }

  // 4. LA DECISIÓN (pura).
  return decidirSemanasAMaterializar(
    sinSello.map((m) => ({
      id: m.id,
      week_start: m.week_start,
      materialized_at: m.materialized_at,
      entrenos: entrenosPorSemana.get(m.id) ?? 0,
    })),
    { horizonte, today },
  );
}

export async function materializarSemanasDelHorizonte(
  supabase: MaterializacionSupabase,
  periodizationId: string,
  coachId: string,
  opciones?: {
    today?: string;
    env?: Record<string, string | undefined>;
    /**
     * Las semanas que el entrenador ha pedido rellenar desde el aviso. Se
     * INTERSECTAN con las candidatas de ahora: una semana que ya no está vacía
     * (o ya no está en el horizonte) no se toca aunque viniera en la petición.
     * Ausente = todas las candidatas.
     */
    soloEstas?: readonly string[];
  },
): Promise<ResultadoMaterializacion> {
  // 0. EL INTERRUPTOR. Apagado (el default) esto no existe: ni una escritura, y
  //    la única consulta es la marca POR PLAN (`horizonteActivoDelPlan`: una
  //    fila de `periodizations`; sin la columna, apagado). El comportamiento de
  //    la página es bit a bit el de hoy.
  if (!(await horizonteActivoDelPlan(supabase, periodizationId, opciones?.env ?? process.env))) {
    return NADA("apagado");
  }

  const today = opciones?.today ?? todayIso();

  try {
    const horizonte = resolverHorizonte();
    const decidida = await decidirDesdeLaBD(supabase, periodizationId, today);
    if ("motivo" in decidida) return NADA(decidida.motivo);
    const pedidas = opciones?.soloEstas ? new Set(opciones.soloEstas) : null;
    const decision = pedidas
      ? { ...decidida, aMaterializar: decidida.aMaterializar.filter((id) => pedidas.has(id)) }
      : decidida;
    if (decision.aMaterializar.length === 0) return NADA("sin_candidatas");

    // 5. EL TESTIGO. Reclamo atómico del sello: quien recibe filas, materializa.
    const reclamadas = await reclamarSemanas(supabase, decision.aMaterializar);
    if (reclamadas == null) return NADA("error");
    if (reclamadas.length === 0) {
      // Otra pestaña llegó antes. Correcto y silencioso: ella pondrá el aviso.
      console.info(
        `[materializarSemanasDelHorizonte] ${periodizationId}: el testigo se lo llevó otra ejecución`,
      );
      return NADA("otra_ejecucion");
    }

    const ids = reclamadas.map((r) => r.id);
    const weekStarts = reclamadas
      .map((r) => r.week_start)
      .filter((w): w is string => w != null)
      .sort();

    // 6. EL MOTOR. El MISMO cableado que "Actualizar las sesiones del
    //    calendario" (volumen, niveles, ficha del atleta, PATH B y fuerza), con
    //    el alcance inyectado: `derivarCalendarioDeSemanas`. NO recalcula la
    //    foto — la intención de estas semanas ya está decidida; lo único que
    //    falta es escribir el calendario.
    const derivado = await derivarCalendarioDeSemanas(supabase, periodizationId, coachId, ids);
    if (!derivado.ok) {
      console.error("[materializarSemanasDelHorizonte] derivarCalendarioDeSemanas:", derivado.error);
      // SOLTAR EL TESTIGO: sellada y vacía es `hueco_en_curso` para siempre.
      await soltarSemanas(supabase, ids);
      return NADA("error");
    }

    // 7. EL RASTRO. Es lo que compensa que esto sea automático: el coach abre el
    //    plan y LEE que se le han puesto entrenos, con las fechas. Va por el
    //    canal que ya lee (`plan_warnings`, banda bajo la cabecera sticky).
    //    No fatal: si el aviso no se puede escribir, los entrenos ya están.
    const aviso = semanasMaterializadasWarning(weekStarts);
    if (aviso) {
      const wErr = await appendPlanWarning(supabase, periodizationId, aviso);
      if (wErr) console.error("[materializarSemanasDelHorizonte] plan_warnings:", wErr);
    }

    console.info(
      `[materializarSemanasDelHorizonte] ${periodizationId}: ${ids.length} semana(s) materializada(s) (${weekStarts.join(", ")}) · ${derivado.created} sesiones · horizonte ${horizonte.semanas} (${horizonte.origen})`,
    );

    return { materializadas: ids, weekStarts, created: derivado.created, motivo: null };
  } catch (err) {
    // El contrato: la materialización es un extra. Que se caiga NO puede
    // impedir que el coach vea su plan.
    console.error("[materializarSemanasDelHorizonte] excepción:", err);
    return NADA("error");
  }
}

/* -------------------------------------------------------------------------- */
/* El testigo: reclamar y soltar                                               */
/* -------------------------------------------------------------------------- */

/**
 * Reclama el sello de las semanas dadas y devuelve SOLO las que consiguió.
 *
 * `UPDATE … WHERE id IN (…) AND materialized_at IS NULL RETURNING id, week_start`.
 * La condición `IS NULL` dentro del propio UPDATE es lo que lo hace atómico: no
 * hay ventana entre comprobar y escribir, así que dos peticiones simultáneas no
 * pueden llevarse la misma fila (ver § DOS PESTAÑAS de la cabecera).
 *
 * Devuelve `null` si la escritura falló (≠ `[]`, que significa "no había nada
 * que reclamar" y es un resultado legítimo).
 */
async function reclamarSemanas(
  supabase: MaterializacionSupabase,
  ids: readonly string[],
): Promise<Array<{ id: string; week_start: string | null }> | null> {
  const { data, error } = await supabase
    .from("microcycles")
    .update({ materialized_at: new Date().toISOString() })
    .in("id", ids)
    .is("materialized_at", null)
    .select("id, week_start");
  if (error) {
    console.error("[materializarSemanasDelHorizonte] reclamo del sello:", error.message);
    return null;
  }
  return (data ?? []) as Array<{ id: string; week_start: string | null }>;
}

/**
 * Devuelve el sello a NULL tras un fallo del motor. Solo sobre las semanas que
 * ESTA ejecución reclamó, así que no puede desellar el trabajo de nadie más.
 *
 * No propaga errores: es limpieza de un camino que ya iba mal.
 */
async function soltarSemanas(
  supabase: MaterializacionSupabase,
  ids: readonly string[],
): Promise<void> {
  try {
    const { error } = await supabase
      .from("microcycles")
      .update({ materialized_at: null })
      .in("id", ids);
    if (error) {
      console.error("[materializarSemanasDelHorizonte] no se pudo soltar el testigo:", error.message);
    }
  } catch (err) {
    console.error("[materializarSemanasDelHorizonte] no se pudo soltar el testigo:", err);
  }
}
