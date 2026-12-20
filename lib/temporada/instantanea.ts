/**
 * lib/temporada/instantanea.ts — LA TEMPORADA ENTERA ANTES DE UN CAMBIO
 * (decisión 18, fase 10), lo puro: qué se guarda y qué hay que escribir para
 * volver a ella.
 *
 * ── QUÉ SE GUARDA ───────────────────────────────────────────────────────────
 * Los bloques (`mesocycles`), las semanas (`microcycles`) y las sesiones
 * PLANIFICADAS (`workout_assignments` con `status = 'planned'` y sin
 * actividad del reloj vinculada) con sus campos y los ejercicios de las de
 * gimnasio (`strength_session_items`). Lo hecho no se guarda: no se restaura
 * nunca.
 *
 * ── QUÉ SE RESTAURA (`planDeRestauracion`) ──────────────────────────────────
 * Solo se borran o se recrean sesiones planificadas. Lo que es «intocable»
 * AHORA (hecha, saltada o vinculada a una actividad, aunque eso pasara
 * después de la instantánea) se queda tal cual, y con ello su semana y su
 * bloque aunque la instantánea no los tuviera. Las actividades del reloj
 * (`intervals_activities`) no se tocan jamás.
 *
 * Las columnas que se escriben son una lista CERRADA por tabla, y de cada fila
 * solo las que trae (lo leído con `*` en ESA base): sin una columna nueva en
 * producción, ni se guarda ni se escribe.
 *
 * Lo llama `instantanea-queries.ts` (lecturas y escrituras); lo prueba
 * `instantanea.test.ts`.
 */

type Fila = Record<string, unknown>;

export const VERSION_DE_INSTANTANEA = 1;

/** Columnas de `mesocycles` que se guardan y se devuelven. */
export const COLUMNAS_DE_BLOQUE = [
  "id",
  "periodization_id",
  "phase_id",
  "order_index",
  "start_date",
  "end_date",
  "weekly_hours_target",
  "loading_pattern",
  "deload_factor",
  "coach_block_mode",
  "coach_block_objective",
  "coach_limiter_discipline",
  "coach_block_adjusted",
  "semana_tipo_propia",
  "tecnica_natacion",
] as const;

/** Columnas de `microcycles`. */
export const COLUMNAS_DE_SEMANA = [
  "id",
  "mesocycle_id",
  "week_start",
  "microcycle_type",
  "notes",
  "planned_hours_override",
  "target_tss",
  "materialized_at",
] as const;

/** Columnas de `workout_assignments` de una sesión PLANIFICADA (sin lo que rellena el atleta). */
export const COLUMNAS_DE_SESION = [
  "id",
  "microcycle_id",
  "scheduled_date",
  "scheduled_time",
  "workout_id",
  "session_id",
  "custom_description",
  "status",
  "override_warmup_session_id",
  "override_cooldown_session_id",
  "planned_tss",
  "planned_duration_s",
  "planned_distance_m",
  "generated_status",
  "is_manual_override",
  "created_at",
  "group_slot_id",
  "group_slot_revision",
  "group_application_id",
  "grupo_aviso",
  "marco_editado",
  "opcional",
] as const;

/** Columnas de `strength_session_items`. */
export const COLUMNAS_DE_EJERCICIO = [
  "assignment_id",
  "exercise_id",
  "ord",
  "sets",
  "reps",
  "duration_s",
  "pct_1rm",
  "rest_s",
  "principal",
  "note",
] as const;

export interface SesionDeInstantanea {
  fila: Fila;
  /** Los ejercicios, si es de gimnasio. */
  items: Fila[];
}

/** Lo que va en `temporada_instantaneas.contenido`. */
export interface ContenidoDeInstantanea {
  version: typeof VERSION_DE_INSTANTANEA;
  bloques: Fila[];
  semanas: Fila[];
  sesiones: SesionDeInstantanea[];
  /** Ids de lo que YA era intocable (hecho o vinculado): no se guarda, pero así se sabe qué es de después. */
  intocables: string[];
}

/** La temporada tal como está, leída de la base (todas las sesiones, hechas incluidas). */
export interface TemporadaLeida {
  bloques: Fila[];
  semanas: Fila[];
  sesiones: Fila[];
  /** Ejercicios por `assignment_id`. */
  items: Map<string, Fila[]>;
  /** Sesiones con una actividad del reloj vinculada (`intervals_activities.matched_assignment_id`). */
  vinculadas: ReadonlySet<string>;
}

export function soloColumnas(fila: Fila, columnas: readonly string[]): Fila {
  const out: Fila = {};
  for (const c of columnas) if (c in fila) out[c] = fila[c];
  return out;
}

/** ¿Hay que dejarla como está? Hecha, saltada o con actividad vinculada. PURA. */
export function esIntocable(sesion: Fila, vinculadas: ReadonlySet<string>): boolean {
  return sesion.status !== "planned" || vinculadas.has(String(sesion.id));
}

const porId = (a: Fila, b: Fila) => String(a.id).localeCompare(String(b.id));

/** La instantánea de una temporada leída: solo lo planificado. PURA. */
export function instantaneaDe(t: TemporadaLeida): ContenidoDeInstantanea {
  return {
    version: VERSION_DE_INSTANTANEA,
    bloques: t.bloques.map((b) => soloColumnas(b, COLUMNAS_DE_BLOQUE)).sort(porId),
    semanas: t.semanas.map((s) => soloColumnas(s, COLUMNAS_DE_SEMANA)).sort(porId),
    sesiones: t.sesiones
      .filter((s) => !esIntocable(s, t.vinculadas))
      .map((s) => ({
        fila: soloColumnas(s, COLUMNAS_DE_SESION),
        items: (t.items.get(String(s.id)) ?? []).map((i) => soloColumnas(i, COLUMNAS_DE_EJERCICIO)),
      }))
      .sort((a, b) => porId(a.fila, b.fila)),
    intocables: t.sesiones
      .filter((s) => esIntocable(s, t.vinculadas))
      .map((s) => String(s.id))
      .sort(),
  };
}

const conId = (f: unknown): f is Fila => !!f && typeof f === "object" && typeof (f as Fila).id === "string";

/** ¿Es `x` un contenido de instantánea que se puede usar? (lo que viene de la base se valida antes). PURA. */
export function esContenidoDeInstantanea(x: unknown): x is ContenidoDeInstantanea {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    o.version === VERSION_DE_INSTANTANEA &&
    Array.isArray(o.bloques) &&
    o.bloques.every(conId) &&
    Array.isArray(o.semanas) &&
    o.semanas.every(conId) &&
    Array.isArray(o.sesiones) &&
    o.sesiones.every((s) => !!s && typeof s === "object" && conId((s as SesionDeInstantanea).fila) && Array.isArray((s as SesionDeInstantanea).items)) &&
    Array.isArray(o.intocables) &&
    o.intocables.every((i) => typeof i === "string")
  );
}

/** Lo que hay que escribir para volver a la instantánea. */
export interface PlanDeRestauracion {
  /** Se escriben tal cual (upsert por id): las que faltan vuelven con su id, las que cambiaron vuelven a como estaban. */
  bloquesAPoner: Fila[];
  semanasAPoner: Fila[];
  sesionesAPoner: Fila[];
  /** Ejercicios de las sesiones que se recrean. */
  ejerciciosAPoner: Fila[];
  /** Sesiones planificadas que no estaban: se borran. */
  sesionesABorrar: string[];
  /** Semanas y bloques que no estaban y no guardan nada intocable. */
  semanasABorrar: string[];
  bloquesABorrar: string[];
  /** Sesiones que se dejan como están porque se hicieron o vincularon DESPUÉS de la instantánea. */
  conservadas: number;
}

/** Igualdad de las columnas que trae `antes` (las de la lista cerrada). */
function igual(antes: Fila, ahora: Fila | undefined): boolean {
  if (!ahora) return false;
  for (const [k, v] of Object.entries(antes)) {
    if (JSON.stringify(v ?? null) !== JSON.stringify(ahora[k] ?? null)) return false;
  }
  return true;
}

/**
 * Qué escribir para que la temporada vuelva a `antes` sin tocar lo hecho.
 * `planId` es una red: solo se devuelven bloques de ESA temporada. PURA.
 */
export function planDeRestauracion(antes: ContenidoDeInstantanea, ahora: TemporadaLeida, planId: string): PlanDeRestauracion {
  const bloquesAntes = antes.bloques.filter((b) => b.periodization_id === planId);
  const idsBloquesAntes = new Set(bloquesAntes.map((b) => String(b.id)));
  const semanasAntes = antes.semanas.filter((s) => idsBloquesAntes.has(String(s.mesocycle_id)));
  const idsSemanasAntes = new Set(semanasAntes.map((s) => String(s.id)));
  const sesionesAntes = antes.sesiones.filter((s) => idsSemanasAntes.has(String(s.fila.microcycle_id)));

  const bloquesAhora = new Map(ahora.bloques.map((b) => [String(b.id), soloColumnas(b, COLUMNAS_DE_BLOQUE)]));
  const semanasAhora = new Map(ahora.semanas.map((s) => [String(s.id), soloColumnas(s, COLUMNAS_DE_SEMANA)]));
  const sesionesAhora = new Map(ahora.sesiones.map((s) => [String(s.id), s]));
  const idsSesionesAntes = new Set(sesionesAntes.map((s) => String(s.fila.id)));
  const yaIntocables = new Set(antes.intocables);

  let conservadas = 0;
  const sesionesAPoner: Fila[] = [];
  const ejerciciosAPoner: Fila[] = [];
  for (const s of sesionesAntes) {
    const id = String(s.fila.id);
    const actual = sesionesAhora.get(id);
    if (actual && esIntocable(actual, ahora.vinculadas)) {
      conservadas += 1;
      continue;
    }
    if (!actual) {
      sesionesAPoner.push(s.fila);
      ejerciciosAPoner.push(...s.items.map((i) => ({ ...i, assignment_id: id })));
    } else if (!igual(s.fila, soloColumnas(actual, COLUMNAS_DE_SESION))) {
      sesionesAPoner.push(s.fila);
    }
  }

  // Lo que hay ahora y no estaba: se borra si es planificado; lo intocable se
  // queda y sujeta su semana y su bloque.
  const sesionesABorrar: string[] = [];
  const semanasSujetas = new Set<string>();
  for (const s of ahora.sesiones) {
    const id = String(s.id);
    if (esIntocable(s, ahora.vinculadas)) {
      semanasSujetas.add(String(s.microcycle_id));
      if (!idsSesionesAntes.has(id) && !yaIntocables.has(id)) conservadas += 1;
      continue;
    }
    if (!idsSesionesAntes.has(id)) sesionesABorrar.push(id);
  }

  const semanasABorrar: string[] = [];
  const bloquesSujetos = new Set<string>();
  for (const [id, s] of semanasAhora) {
    if (idsSemanasAntes.has(id)) continue;
    if (semanasSujetas.has(id)) bloquesSujetos.add(String(s.mesocycle_id));
    else semanasABorrar.push(id);
  }
  const bloquesABorrar = [...bloquesAhora.keys()].filter((id) => !idsBloquesAntes.has(id) && !bloquesSujetos.has(id));

  return {
    bloquesAPoner: bloquesAntes.filter((b) => !igual(b, bloquesAhora.get(String(b.id)))),
    semanasAPoner: semanasAntes.filter((s) => !igual(s, semanasAhora.get(String(s.id)))),
    sesionesAPoner,
    ejerciciosAPoner,
    sesionesABorrar: sesionesABorrar.sort(),
    semanasABorrar: semanasABorrar.sort(),
    bloquesABorrar: bloquesABorrar.sort(),
    conservadas,
  };
}

/** ¿No hay nada que escribir? PURA. */
export function restauracionVacia(p: PlanDeRestauracion): boolean {
  return (
    p.bloquesAPoner.length + p.semanasAPoner.length + p.sesionesAPoner.length + p.sesionesABorrar.length + p.semanasABorrar.length + p.bloquesABorrar.length ===
    0
  );
}
