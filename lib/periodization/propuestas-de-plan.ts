/**
 * propuestas-de-plan.ts — LAS MISMAS PROPUESTAS QUE EL COPILOTO, PERO DESDE UN BOTÓN.
 *
 * Tres capacidades de periodización llevaban construidas y funcionando desde
 * hace meses con una ÚNICA puerta de entrada: escribirle al copiloto. Las tools
 * `adjust_global_volume`, `set_inverse` y `shape_foto_distribution`
 * (lib/ai/tools.ts) calculan una propuesta Modo B —no escriben nada— que el
 * coach acepta desde una card del hilo del chat. Si no abría el chat, no había
 * forma de llegar a ellas.
 *
 * Este módulo calcula EXACTAMENTE la misma propuesta, con la misma forma de
 * salida (la que ya consumen `global-volume-adjust-card.tsx`,
 * `inverse-toggle-card.tsx` y `foto-proposal-card.tsx`), para que un botón de la
 * Foto pueda ofrecerla sin pasar por el modelo. La ACEPTACIÓN sigue siendo la
 * de siempre: `applyGlobalVolumeAdjustment`, `setPeriodizationInverse` y
 * `upsertMicrocycleZoneTargets` en foto-actions.ts. Aquí NO se escribe nada.
 *
 * QUÉ SE REUSA (y por qué no hay doctrina duplicada):
 *   - `invertIntensityArc` / `rebalanceZoneTargets` / `renormalizeTo100`
 *     (foto-copilot-helpers.ts) — toda la matemática de zonas.
 *   - `motorPhaseFromTrainingPhaseCode` + `fourPhaseFromMotorPhase`
 *     (phase-map.ts) — el diccionario de fases, FUENTE ÚNICA. La tool tiene su
 *     propio `fotoPhaseFromTrainingPhaseCode` inline, pero colapsa exactamente
 *     igual (taper→race, transicion→base); aquí se compone de la fuente única
 *     en vez de copiar el diccionario.
 *   - `plannedEcoFromZonePct` (planning/eco-load.ts) — el ECO planificado.
 *
 * QUÉ SÍ SE REESCRIBE, y la salvaguarda: el cap de rampa (`CAP_RAMPA_PCT`) y la
 * resolución de alcance viven hoy dentro de `lib/ai/tools.ts`, que este trabajo
 * no puede tocar. Son la ÚNICA copia de un valor de doctrina. Para que las dos
 * no se separen en silencio —el defecto que ya costó caro: una copia de hace
 * seis semanas del suelo de zona resucitando VO₂— el test colocado LEE el
 * literal de lib/ai/tools.ts y falla si dejan de coincidir.
 *
 * Recibe el cliente de Supabase por parámetro (mismo patrón que
 * materialize-composed-mesocycle.ts y seed-zone-targets.ts): sin "server-only",
 * testeable y reutilizable desde la action, desde un harness o desde un test.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  invertIntensityArc,
  rebalanceZoneTargets,
  renormalizeTo100,
  type MetaPhase,
  type PhaseTargets,
  type ZoneTargets,
} from "./foto-copilot-helpers";
import {
  fourPhaseFromMotorPhase,
  motorPhaseFromTrainingPhaseCode,
} from "./phase-map";
import { plannedEcoFromZonePct } from "@/lib/planning/eco-load";

/* -------------------------------------------------------------------------- */
/* Doctrina: cap de rampa                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Techo del %+ que se puede subir de una vez (cap de rampa D-B, 30% relativo).
 * [heuristica de practitioner, no evidencia sólida] — lo declara así la propia
 * tool y la propuesta lo repite al coach cuando recorta lo que pidió. Bajar
 * volumen NO se capa (mismo criterio que `computeRampRate`: raw<=0 no se capa).
 *
 * ES UN PARÁMETRO DE DOCTRINA, no una constante de ingeniería: se expone con su
 * procedencia y lo recalibra el entrenador, no este código.
 *
 * FUENTE COMPARTIDA: el mismo 30 vive en `GLOBAL_VOLUME_RAMP_CAP_PCT`
 * (lib/ai/tools.ts). El test colocado compara ambos literales.
 */
export const CAP_RAMPA_PCT = 30;

/* -------------------------------------------------------------------------- */
/* Esqueleto del plan (lo comparten las tres propuestas)                       */
/* -------------------------------------------------------------------------- */

export interface SemanaDelPlan {
  microcycleId: string;
  /** Lunes ISO. */
  weekStart: string;
  /** `training_phases.code` crudo (español), tal cual está en la base. */
  phaseCode: string | null;
  /** Meta-fase de 4 valores de la Foto. */
  fase: MetaPhase;
}

export interface EsqueletoDelPlan {
  planId: string;
  /** Semanas en orden cronológico. */
  semanas: SemanaDelPlan[];
  /** Meta-fases realmente presentes, en orden base→build→peak→race. */
  fasesPresentes: MetaPhase[];
  inversaActiva: boolean;
}

export type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };

const ORDEN_DE_FASES: MetaPhase[] = ["base", "build", "peak", "race"];

/**
 * PostgREST corta en 1.000 filas (`db_max_rows`) y `.limit(20000)` NO lo
 * levanta: hay que paginar con `.range()`. Un plan de dos temporadas pasa de
 * 100 semanas × 8 zonas y se comería el corte en silencio.
 */
const TAMANO_DE_PAGINA = 1000;

/** Etiquetas de fase en la palabra del entrenador (no el código interno). */
export const ETIQUETA_DE_FASE: Record<MetaPhase, string> = {
  base: "base",
  build: "construcción",
  peak: "pico",
  race: "competición",
};

/**
 * Carga las semanas del plan en orden, con su fase real.
 *
 * CUATRO CONSULTAS PLANAS, NO UNA ANIDADA. La forma natural aquí sería un
 * único `periodizations → mesocycles → training_phases + microcycles`, y así
 * es como lo hace la tool del copiloto. Pero bajo RLS ese anidamiento de tres
 * niveles arrastra el problema abierto de las policies `SECURITY DEFINER` sin
 * inlinear (~2,2 s por filtro, que se multiplica por nivel): medido en vivo, la
 * versión anidada no llegaba a resolver en la pantalla de la Foto — el mismo
 * síntoma que ya tiene el panel de modos de bloque, que usa esa forma. Cuatro
 * `.eq()`/`.in()` planos con el cruce hecho aquí tardan lo que tarda una
 * consulta normal. Con servicio directo la anidada tarda 205 ms; el coste es
 * todo de RLS.
 *
 * Un fallo de consulta se devuelve COMO FALLO: nunca como "no hay datos" (el
 * defecto de la casa — una consulta rota mostrada como un plan vacío manda al
 * coach a rellenar algo que ya estaba lleno).
 */
export async function cargarEsqueletoDelPlan(
  supabase: SupabaseClient,
  planId: string,
): Promise<Resultado<EsqueletoDelPlan>> {
  // 1) El plan (para el flag de la inversa y para saber que existe).
  const { data: plan, error: errPlan } = await supabase
    .from("periodizations")
    .select("id, is_inverse_active")
    .eq("id", planId)
    .maybeSingle();
  if (errPlan) {
    return { ok: false, error: `No hemos podido leer el plan: ${errPlan.message}` };
  }
  if (!plan) return { ok: false, error: "Este plan ya no existe." };
  const inversaActiva = Boolean((plan as { is_inverse_active: boolean | null }).is_inverse_active);

  // 2) Sus bloques.
  const { data: mesosRaw, error: errMesos } = await supabase
    .from("mesocycles")
    .select("id, order_index, phase_id")
    .eq("periodization_id", planId)
    .order("order_index", { ascending: true })
    .range(0, TAMANO_DE_PAGINA - 1);
  if (errMesos) {
    return { ok: false, error: `No hemos podido leer los bloques: ${errMesos.message}` };
  }
  const mesos = (mesosRaw ?? []) as Array<{
    id: string;
    order_index: number | null;
    phase_id: number | null;
  }>;
  if (mesos.length === 0) {
    return {
      ok: true,
      valor: { planId, semanas: [], fasesPresentes: [], inversaActiva },
    };
  }

  // 3) El código de fase de cada bloque (catálogo pequeño, sin filtro).
  const { data: fasesRaw, error: errFases } = await supabase
    .from("training_phases")
    .select("id, code");
  if (errFases) {
    return { ok: false, error: `No hemos podido leer las fases: ${errFases.message}` };
  }
  const codigoPorFaseId = new Map<number, string>(
    ((fasesRaw ?? []) as Array<{ id: number; code: string }>).map((f) => [f.id, f.code]),
  );

  // 4) Las semanas de esos bloques.
  const mesoIds = mesos.map((m) => m.id);
  const micros: Array<{ id: string; week_start: string | null; mesocycle_id: string }> = [];
  for (let desde = 0; ; desde += TAMANO_DE_PAGINA) {
    const { data, error } = await supabase
      .from("microcycles")
      .select("id, week_start, mesocycle_id")
      .in("mesocycle_id", mesoIds)
      .range(desde, desde + TAMANO_DE_PAGINA - 1);
    if (error) {
      return { ok: false, error: `No hemos podido leer las semanas: ${error.message}` };
    }
    const pagina = (data ?? []) as typeof micros;
    micros.push(...pagina);
    if (pagina.length < TAMANO_DE_PAGINA) break;
  }

  const faseDeMeso = new Map<string, string | null>(
    mesos.map((m) => [m.id, m.phase_id != null ? (codigoPorFaseId.get(m.phase_id) ?? null) : null]),
  );

  const semanas: SemanaDelPlan[] = micros
    .filter((mc): mc is { id: string; week_start: string; mesocycle_id: string } =>
      mc.week_start != null,
    )
    .map((mc) => {
      const phaseCode = faseDeMeso.get(mc.mesocycle_id) ?? null;
      return {
        microcycleId: mc.id,
        weekStart: mc.week_start,
        phaseCode,
        fase: fourPhaseFromMotorPhase(motorPhaseFromTrainingPhaseCode(phaseCode)),
      };
    })
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  const presentes = new Set(semanas.map((s) => s.fase));

  return {
    ok: true,
    valor: {
      planId,
      semanas,
      fasesPresentes: ORDEN_DE_FASES.filter((f) => presentes.has(f)),
      inversaActiva,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Lecturas paginadas (PostgREST corta en 1.000 filas)                         */
/* -------------------------------------------------------------------------- */

/**
 * Lee TODAS las filas de una tabla acotada a unos microciclos, paginando con
 * `.range()`. `.limit(20000)` no levanta el corte de `db_max_rows`: un plan
 * largo devolvía las primeras 1.000 filas y las demás desaparecían sin ruido.
 * Un fallo se propaga; nunca se convierte en lista vacía.
 */
async function leerPorMicrociclos<T>(
  supabase: SupabaseClient,
  tabla: string,
  columnas: string,
  microcycleIds: string[],
): Promise<Resultado<T[]>> {
  if (microcycleIds.length === 0) return { ok: true, valor: [] };

  const filas: T[] = [];
  for (let desde = 0; ; desde += TAMANO_DE_PAGINA) {
    const { data, error } = await supabase
      .from(tabla)
      .select(columnas)
      .in("microcycle_id", microcycleIds)
      .range(desde, desde + TAMANO_DE_PAGINA - 1);
    if (error) {
      return { ok: false, error: `No hemos podido leer ${tabla}: ${error.message}` };
    }
    const pagina = (data ?? []) as unknown as T[];
    filas.push(...pagina);
    if (pagina.length < TAMANO_DE_PAGINA) break;
  }
  return { ok: true, valor: filas };
}

interface FilaDeTargetDeZona {
  microcycle_id: string;
  zone_code: string;
  target_pct: number;
}

interface FilaDeVolumen {
  microcycle_id: string;
  discipline_id: number;
  planned_duration_s: number | null;
  planned_sessions_count: number | null;
  is_manual_override: boolean;
}

/** % por zona de cada microciclo, indexado por microcycle_id. */
export async function cargarTargetsDeZona(
  supabase: SupabaseClient,
  microcycleIds: string[],
): Promise<Resultado<Map<string, ZoneTargets>>> {
  const filas = await leerPorMicrociclos<FilaDeTargetDeZona>(
    supabase,
    "microcycle_zone_targets",
    "microcycle_id, zone_code, target_pct",
    microcycleIds,
  );
  if (!filas.ok) return filas;

  const porMicro = new Map<string, ZoneTargets>();
  for (const f of filas.valor) {
    const actual = porMicro.get(f.microcycle_id) ?? {};
    actual[f.zone_code] = Number(f.target_pct);
    porMicro.set(f.microcycle_id, actual);
  }
  return { ok: true, valor: porMicro };
}

/* -------------------------------------------------------------------------- */
/* Qué se puede hacer HOY con este plan (para no ofrecer botones muertos)      */
/* -------------------------------------------------------------------------- */

export interface EstadoDeCapacidad {
  disponible: boolean;
  /** Por qué no se puede, en la palabra del entrenador. `null` si se puede. */
  motivo: string | null;
}

export interface CapacidadesDelPlan {
  /** Semanas del plan (0 = plan sin macrociclo todavía). */
  semanas: number;
  inversaActiva: boolean;
  volumenGlobal: EstadoDeCapacidad;
  formaDeZonas: EstadoDeCapacidad;
  inversa: EstadoDeCapacidad;
}

const SIN_SEMANAS = "Este plan todavía no tiene semanas. Genera el macrociclo primero.";
const SIN_ZONAS =
  "Las semanas todavía no tienen repartido el % por zona. Asigna una metodología al plan y usa «Rellenar foto».";
const SIN_HORAS =
  "Las semanas todavía no tienen horas planificadas. Usa «Rellenar foto» y vuelve.";
const UNA_SOLA_FASE =
  "El plan tiene una sola fase. Invertir el arco necesita al menos dos fases con repartos distintos.";

/**
 * Mira, SIN escribir nada, qué se puede hacer hoy con este plan. Lo usa la
 * barra de la Foto para no ofrecer un control que ya se sabe que no puede
 * funcionar: en vez de un botón que falla al pulsarlo, el hueco lo ocupa la
 * frase que dice qué falta.
 */
export async function leerCapacidadesDelPlan(
  supabase: SupabaseClient,
  planId: string,
): Promise<Resultado<CapacidadesDelPlan>> {
  const esqueleto = await cargarEsqueletoDelPlan(supabase, planId);
  if (!esqueleto.ok) return esqueleto;
  const { semanas, fasesPresentes, inversaActiva } = esqueleto.valor;

  if (semanas.length === 0) {
    return {
      ok: true,
      valor: {
        semanas: 0,
        inversaActiva,
        volumenGlobal: { disponible: false, motivo: SIN_SEMANAS },
        formaDeZonas: { disponible: false, motivo: SIN_SEMANAS },
        inversa: { disponible: false, motivo: SIN_SEMANAS },
      },
    };
  }

  const microIds = semanas.map((s) => s.microcycleId);

  const zonas = await cargarTargetsDeZona(supabase, microIds);
  if (!zonas.ok) return zonas;
  const hayZonas = zonas.valor.size > 0;

  const volumen = await leerPorMicrociclos<FilaDeVolumen>(
    supabase,
    "microcycle_plan_volume",
    "microcycle_id, discipline_id, planned_duration_s, planned_sessions_count, is_manual_override",
    microIds,
  );
  if (!volumen.ok) return volumen;
  const hayHoras = volumen.valor.some((f) => (f.planned_duration_s ?? 0) > 0);
  const todoBloqueado =
    volumen.valor.length > 0 && volumen.valor.every((f) => f.is_manual_override);

  // Fases con reparto REAL sembrado — invertir un arco necesita dos perfiles
  // que comparar, no dos etiquetas de fase.
  const fasesConReparto = new Set(
    semanas.filter((s) => zonas.valor.has(s.microcycleId)).map((s) => s.fase),
  );

  return {
    ok: true,
    valor: {
      semanas: semanas.length,
      inversaActiva,
      volumenGlobal: !hayHoras
        ? { disponible: false, motivo: SIN_HORAS }
        : todoBloqueado
          ? {
              disponible: false,
              motivo:
                "Todas las semanas tienen las horas editadas a mano y el motor nunca las pisa. Edítalas en la celda que quieras cambiar.",
            }
          : { disponible: true, motivo: null },
      formaDeZonas: hayZonas
        ? { disponible: true, motivo: null }
        : { disponible: false, motivo: SIN_ZONAS },
      inversa: !hayZonas
        ? { disponible: false, motivo: SIN_ZONAS }
        : fasesConReparto.size <= 1
          ? {
              disponible: false,
              motivo:
                fasesPresentes.length <= 1
                  ? UNA_SOLA_FASE
                  : "Solo una fase tiene el % por zona repartido. Usa «Rellenar foto» para que las demás lo tengan.",
            }
          : { disponible: true, motivo: null },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 1) Periodización inversa                                                    */
/* -------------------------------------------------------------------------- */

/** Espeja el output de la tool `set_inverse` — lo consume `InverseToggleCard`. */
export interface PropuestaDeInversa {
  periodization_id: string;
  kind: "set_inverse";
  enabled: boolean;
  currently_active: boolean;
  proposed: Array<{ microcycleId: string; targets: ZoneTargets }>;
  microcycles_affected: number;
  summary: string;
  rationale: string;
  caveats: string[];
}

/**
 * Resumen legible antes→después de un reparto por zona, ordenado por código.
 * Ej: "Z1 18->24, Z2 52->58, Z4 20->12". Formato exacto que parsean las cards
 * (`parseSummary` en inverse-toggle-card.tsx / foto-proposal-card.tsx): si
 * cambia aquí, la barra de la card deja de dibujarse.
 */
export function resumirDeltaDeZonas(antes: ZoneTargets, despues: ZoneTargets): string {
  const zonas = [...new Set([...Object.keys(antes), ...Object.keys(despues)])].sort();
  const trozos: string[] = [];
  for (const z of zonas) {
    const a = Math.round(antes[z] ?? 0);
    const d = Math.round(despues[z] ?? 0);
    if (a === 0 && d === 0) continue;
    trozos.push(a === d ? `${z} ${d}` : `${z} ${a}->${d}`);
  }
  return trozos.join(", ");
}

/** Perfil representativo por fase: el de la primera semana de cada fase con reparto. */
function perfilPorFase(
  semanas: SemanaDelPlan[],
  targets: Map<string, ZoneTargets>,
): PhaseTargets {
  const porFase: PhaseTargets = {};
  for (const s of semanas) {
    const t = targets.get(s.microcycleId);
    if (!t || Object.keys(t).length === 0) continue;
    if (!porFase[s.fase]) porFase[s.fase] = t;
  }
  return porFase;
}

/**
 * PROPONE activar o desactivar la periodización inversa. Misma inversión de
 * arco que la tool `set_inverse` (y que `shape_foto_distribution` con
 * operation="invert"): `invertIntensityArc` reasigna los perfiles entre fases,
 * NUNCA reordena mesociclos ni microciclos.
 *
 * Al DESACTIVAR se vuelve a invertir el arco actual: invertir dos veces
 * devuelve la forma original salvo redondeos, y es la única manera determinista
 * de deshacer sin haber guardado un snapshot previo. El aviso lo declara.
 */
export async function proponerInversa(
  supabase: SupabaseClient,
  planId: string,
  activar: boolean,
): Promise<Resultado<PropuestaDeInversa>> {
  const esqueleto = await cargarEsqueletoDelPlan(supabase, planId);
  if (!esqueleto.ok) return esqueleto;
  const { semanas, inversaActiva } = esqueleto.valor;

  if (inversaActiva === activar) {
    return {
      ok: false,
      error: activar
        ? "La periodización inversa ya está activa en este plan."
        : "La periodización inversa ya está desactivada en este plan.",
    };
  }
  if (semanas.length === 0) return { ok: false, error: SIN_SEMANAS };

  const targets = await cargarTargetsDeZona(
    supabase,
    semanas.map((s) => s.microcycleId),
  );
  if (!targets.ok) return targets;
  if (targets.valor.size === 0) return { ok: false, error: SIN_ZONAS };

  const porFase = perfilPorFase(semanas, targets.valor);
  const presentes = ORDEN_DE_FASES.filter((f) => porFase[f] != null);
  if (presentes.length <= 1) return { ok: false, error: UNA_SOLA_FASE };

  const invertido = invertIntensityArc(porFase);

  const proposed = semanas
    .filter((s) => invertido[s.fase] != null)
    .map((s) => ({
      microcycleId: s.microcycleId,
      targets: renormalizeTo100(invertido[s.fase]!),
    }));

  const summary = presentes
    .map((f) => `${ETIQUETA_DE_FASE[f]}: ${resumirDeltaDeZonas(porFase[f]!, invertido[f]!)}`)
    .join(" | ");

  return {
    ok: true,
    valor: {
      periodization_id: planId,
      kind: "set_inverse",
      enabled: activar,
      currently_active: inversaActiva,
      proposed,
      microcycles_affected: proposed.length,
      summary,
      rationale: activar
        ? "Has pedido invertir el arco de intensidad del plan desde la Foto: la fase base pasa a llevar el perfil más intenso y la de competición el más suave."
        : "Has pedido volver al arco estándar desde la Foto: el perfil más suave vuelve a la base y el más intenso a la competición.",
      caveats: [
        activar
          ? "Periodización inversa = igual de efectiva que la tradicional (revisión sistemática González-Ravé 2022), no superior; es una opción con su propio perfil de adaptación."
          : "Al desactivar se vuelve a invertir el arco actual para recuperar el gradiente estándar; si has editado alguna celda a mano desde que se activó, esas no se revierten.",
        "Reponderar el gradiente entre fases: NUNCA reordena mesociclos ni microciclos.",
        "Mientras la inversa esté activa, los modos de bloque y los diales quedan bloqueados: los dos mecanismos mueven el mismo gradiente y no se combinan.",
      ],
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 2) Forma del % de zona                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Las formas que el coach puede pedir sobre el reparto por zona. Son las mismas
 * de la tool `shape_foto_distribution` MENOS `invert` (que tiene su propio
 * control, la periodización inversa, con su flag persistido) y menos `custom`
 * (que necesita elegir zonas una a una: eso ya se hace en la celda).
 */
export const FORMAS_DE_ZONA = [
  "polarize",
  "pyramidalize",
  "emphasize_threshold",
  "more_base_volume",
  "reduce_peak_intensity",
] as const;

export type FormaDeZona = (typeof FORMAS_DE_ZONA)[number];

export function esFormaDeZona(v: string): v is FormaDeZona {
  return (FORMAS_DE_ZONA as readonly string[]).includes(v);
}

/** Espeja el output de `shape_foto_distribution` — lo consume `FotoProposalCard`. */
export interface PropuestaDeFormaDeZonas {
  periodization_id: string;
  level: "macro" | "meso";
  phase: MetaPhase | null;
  operation: FormaDeZona;
  proposed: Array<{ microcycleId: string; targets: ZoneTargets }>;
  microcycles_affected: number;
  summary: string;
  rationale: string;
  caveats: string[];
}

/**
 * Reponderación por forma. Es la MISMA tabla de énfasis/desénfasis que la tool
 * `shape_foto_distribution` pasa a `rebalanceZoneTargets`; toda la matemática
 * (el boost por media, el recorte proporcional, la renormalización a 100) vive
 * en foto-copilot-helpers.ts y no se toca aquí.
 */
function reponderar(actual: ZoneTargets, forma: FormaDeZona, fuerza: number): ZoneTargets {
  switch (forma) {
    case "polarize":
      return rebalanceZoneTargets(actual, {
        emphasize: ["Z1", "Z2", "Z5", "Z6", "Z7", "Z8"],
        deemphasize: ["Z3", "Z4"],
        strength: fuerza,
      });
    case "pyramidalize":
      return rebalanceZoneTargets(actual, {
        emphasize: ["Z1", "Z2"],
        deemphasize: ["Z5", "Z6", "Z7", "Z8"],
        strength: fuerza,
      });
    case "emphasize_threshold":
      return rebalanceZoneTargets(actual, { emphasize: ["Z3", "Z4"], strength: fuerza });
    case "more_base_volume":
      return rebalanceZoneTargets(actual, { emphasize: ["Z1", "Z2"], strength: fuerza });
    case "reduce_peak_intensity":
      return rebalanceZoneTargets(actual, {
        deemphasize: ["Z5", "Z6", "Z7", "Z8"],
        strength: fuerza,
      });
  }
}

/** Fuerza por defecto del ajuste (0..1). La misma que la tool: 0.3. */
export const FUERZA_POR_DEFECTO = 0.3;

export async function proponerFormaDeZonas(
  supabase: SupabaseClient,
  planId: string,
  opciones: { forma: FormaDeZona; fase?: MetaPhase | null; fuerza?: number },
): Promise<Resultado<PropuestaDeFormaDeZonas>> {
  const esqueleto = await cargarEsqueletoDelPlan(supabase, planId);
  if (!esqueleto.ok) return esqueleto;
  const { semanas } = esqueleto.valor;
  if (semanas.length === 0) return { ok: false, error: SIN_SEMANAS };

  const fase = opciones.fase ?? null;
  const fuerza = opciones.fuerza ?? FUERZA_POR_DEFECTO;

  const targets = await cargarTargetsDeZona(
    supabase,
    semanas.map((s) => s.microcycleId),
  );
  if (!targets.ok) return targets;
  if (targets.valor.size === 0) return { ok: false, error: SIN_ZONAS };

  const enAlcance = fase ? semanas.filter((s) => s.fase === fase) : semanas;
  if (enAlcance.length === 0) {
    return {
      ok: false,
      error: `Este plan no tiene ninguna semana en fase ${ETIQUETA_DE_FASE[fase!]}.`,
    };
  }

  const proposed: Array<{ microcycleId: string; targets: ZoneTargets }> = [];
  const antesPorFase: Partial<Record<MetaPhase, ZoneTargets>> = {};
  const despuesPorFase: Partial<Record<MetaPhase, ZoneTargets>> = {};

  for (const s of enAlcance) {
    const antes = targets.valor.get(s.microcycleId);
    if (!antes || Object.keys(antes).length === 0) continue;
    const despues = reponderar(antes, opciones.forma, fuerza);
    proposed.push({ microcycleId: s.microcycleId, targets: despues });
    if (!antesPorFase[s.fase]) {
      antesPorFase[s.fase] = antes;
      despuesPorFase[s.fase] = despues;
    }
  }

  if (proposed.length === 0) {
    return {
      ok: false,
      error:
        "Ninguna de las semanas del alcance tiene el % por zona repartido; no hay nada que reformar.",
    };
  }

  const summary =
    ORDEN_DE_FASES.filter((f) => antesPorFase[f] && despuesPorFase[f])
      .map((f) => `${ETIQUETA_DE_FASE[f]}: ${resumirDeltaDeZonas(antesPorFase[f]!, despuesPorFase[f]!)}`)
      .join(" | ") || "Sin cambios apreciables por fase.";

  const caveats: string[] = [];
  if (opciones.forma === "emphasize_threshold") {
    caveats.push(
      "El trabajo de umbral (Z3-Z4) es heurística de entrenador con evidencia baja; vigila no dejar la fase anclada ahí sin querer.",
    );
  }
  caveats.push(
    "Los % parten de la metodología del atleta y se renormalizan a 100; revisa que respeten sus restricciones (tope de sesiones duras por semana) antes de confirmar.",
  );
  caveats.push(
    "Las semanas cuyo % editaste a mano se conservan: el motor no las vuelve a tocar.",
  );

  return {
    ok: true,
    valor: {
      periodization_id: planId,
      level: fase ? "meso" : "macro",
      phase: fase,
      operation: opciones.forma,
      proposed,
      microcycles_affected: proposed.length,
      summary,
      rationale: fase
        ? `Reforma del reparto por zona de la fase ${ETIQUETA_DE_FASE[fase]}, pedida desde la Foto.`
        : "Reforma del reparto por zona de todo el plan, pedida desde la Foto.",
      caveats,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 3) Volumen global                                                           */
/* -------------------------------------------------------------------------- */

export type AlcanceDeVolumen = "remaining_weeks" | "phase" | "date_range";

/**
 * Resuelve qué semanas entran en el alcance pedido. Espeja
 * `resolveGlobalVolumeScope` (lib/ai/tools.ts) incluida su decisión de caer a
 * la última semana cuando el plan entero ya pasó: dejar la propuesta vacía sin
 * explicación es peor.
 *
 * `hoy` se inyecta para poder testear "las semanas que quedan" de forma
 * determinista.
 */
export function resolverAlcanceDeVolumen(
  alcance: AlcanceDeVolumen,
  semanas: SemanaDelPlan[],
  opts: { fase?: MetaPhase; desde?: string; hasta?: string; hoy: Date },
): Resultado<SemanaDelPlan[]> {
  if (alcance === "remaining_weeks") {
    const hoyIso = opts.hoy.toISOString().slice(0, 10);
    const quedan = semanas.filter((s) => s.weekStart >= hoyIso);
    return { ok: true, valor: quedan.length > 0 ? quedan : semanas.slice(-1) };
  }
  if (alcance === "phase") {
    if (!opts.fase) return { ok: false, error: "Falta decir a qué fase se aplica." };
    return { ok: true, valor: semanas.filter((s) => s.fase === opts.fase) };
  }
  if (!opts.desde || !opts.hasta) {
    return { ok: false, error: "Falta el rango de fechas (desde y hasta)." };
  }
  if (opts.desde > opts.hasta) {
    return { ok: false, error: "La fecha de inicio tiene que ser anterior a la de fin." };
  }
  return {
    ok: true,
    valor: semanas.filter((s) => s.weekStart >= opts.desde! && s.weekStart <= opts.hasta!),
  };
}

export interface CambioDeVolumen {
  disciplineCode: string;
  before_duration_s: number | null;
  after_duration_s: number | null;
  before_sessions: number | null;
  eco_before: number | null;
  eco_after: number | null;
  delta_eco: number | null;
}

export interface SemanaPropuestaDeVolumen {
  microcycleId: string;
  week_start: string;
  changes: CambioDeVolumen[];
  total_before_s: number;
  total_after_s: number;
  skipped: boolean;
  skipped_reason?: "manual_override" | "no_volume";
}

/** Espeja el output de `adjust_global_volume` — lo consume `GlobalVolumeAdjustCard`. */
export interface PropuestaDeVolumenGlobal {
  periodization_id: string;
  kind: "adjust_global_volume";
  scope: AlcanceDeVolumen;
  phase: string | null;
  date_range: { from?: string; to?: string } | null;
  discipline_code: string | null;
  delta_pct_requested: number;
  delta_pct_applied: number;
  clipped: boolean;
  proposed: SemanaPropuestaDeVolumen[];
  weeks_affected: number;
  weeks_locked: number;
  summary: string;
  impact: string;
  rationale: string;
  caveats: string[];
}

const ETIQUETA_DE_DISCIPLINA: Record<string, string> = {
  natacion: "natación",
  ciclismo: "ciclismo",
  carrera: "carrera",
};

function conSigno(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

/**
 * PROPONE un ajuste porcentual de las horas planificadas sobre un tramo del
 * plan. Misma matemática y mismos límites que la tool `adjust_global_volume`:
 *   - el cap de rampa recorta las SUBIDAS (nunca las bajadas);
 *   - las filas con edición manual (`is_manual_override`) NO se tocan jamás —
 *     contrato SAVED_WEEKS: lo que el coach escribió a mano manda;
 *   - el ECO antes/después sale de `plannedEcoFromZonePct`, la misma función
 *     que pinta la Foto.
 */
export async function proponerVolumenGlobal(
  supabase: SupabaseClient,
  planId: string,
  opciones: {
    alcance: AlcanceDeVolumen;
    deltaPct: number;
    fase?: MetaPhase | null;
    desde?: string | null;
    hasta?: string | null;
    disciplineCode?: string | null;
    hoy?: Date;
  },
): Promise<Resultado<PropuestaDeVolumenGlobal>> {
  const esqueleto = await cargarEsqueletoDelPlan(supabase, planId);
  if (!esqueleto.ok) return esqueleto;
  const { semanas } = esqueleto.valor;
  if (semanas.length === 0) return { ok: false, error: SIN_SEMANAS };

  const enAlcance = resolverAlcanceDeVolumen(opciones.alcance, semanas, {
    fase: opciones.fase ?? undefined,
    desde: opciones.desde ?? undefined,
    hasta: opciones.hasta ?? undefined,
    hoy: opciones.hoy ?? new Date(),
  });
  if (!enAlcance.ok) return enAlcance;
  if (enAlcance.valor.length === 0) {
    return { ok: false, error: "No hay ninguna semana en el tramo que has elegido." };
  }

  const microIds = enAlcance.valor.map((s) => s.microcycleId);

  const volumen = await leerPorMicrociclos<FilaDeVolumen>(
    supabase,
    "microcycle_plan_volume",
    "microcycle_id, discipline_id, planned_duration_s, planned_sessions_count, is_manual_override",
    microIds,
  );
  if (!volumen.ok) return volumen;

  const { data: disciplinas, error: errDisc } = await supabase
    .from("disciplines")
    .select("id, code");
  if (errDisc) {
    return { ok: false, error: `No hemos podido leer las disciplinas: ${errDisc.message}` };
  }
  const codigoPorId = new Map<number, string>(
    ((disciplinas ?? []) as Array<{ id: number; code: string }>).map((d) => [d.id, d.code]),
  );

  const zonas = await cargarTargetsDeZona(supabase, microIds);
  if (!zonas.ok) return zonas;

  const volumenPorMicro = new Map<string, FilaDeVolumen[]>();
  for (const f of volumen.valor) {
    const lista = volumenPorMicro.get(f.microcycle_id) ?? [];
    lista.push(f);
    volumenPorMicro.set(f.microcycle_id, lista);
  }

  const deltaCapado =
    opciones.deltaPct > 0 ? Math.min(opciones.deltaPct, CAP_RAMPA_PCT) : opciones.deltaPct;
  const recortado = deltaCapado !== opciones.deltaPct;
  const ratio = 1 + deltaCapado / 100;
  const disciplina = opciones.disciplineCode ?? null;

  const proposed: SemanaPropuestaDeVolumen[] = [];
  let deltaHorasTotal = 0;
  let deltaEcoTotal = 0;
  let bloqueadas = 0;

  for (const semana of enAlcance.valor) {
    const filas = volumenPorMicro.get(semana.microcycleId) ?? [];

    if (filas.length === 0) {
      proposed.push({
        microcycleId: semana.microcycleId,
        week_start: semana.weekStart,
        changes: [],
        total_before_s: 0,
        total_after_s: 0,
        skipped: true,
        skipped_reason: "no_volume",
      });
      continue;
    }

    const relevantes = disciplina
      ? filas.filter((f) => codigoPorId.get(f.discipline_id) === disciplina)
      : filas;
    const editables = relevantes.filter((f) => !f.is_manual_override);

    if (relevantes.length > 0 && editables.length === 0) {
      bloqueadas += 1;
      const total = relevantes.reduce((s, f) => s + (f.planned_duration_s ?? 0), 0);
      proposed.push({
        microcycleId: semana.microcycleId,
        week_start: semana.weekStart,
        changes: [],
        total_before_s: total,
        total_after_s: total,
        skipped: true,
        skipped_reason: "manual_override",
      });
      continue;
    }

    const zonaPct = zonas.valor.get(semana.microcycleId) ?? {};
    const cambios: CambioDeVolumen[] = [];
    let antesTotal = 0;
    let despuesTotal = 0;

    for (const fila of filas) {
      const codigo = codigoPorId.get(fila.discipline_id) ?? String(fila.discipline_id);
      const antes = fila.planned_duration_s ?? 0;
      antesTotal += antes;

      const esEditable = editables.includes(fila);
      const estaEnAlcance = !disciplina || codigo === disciplina;

      if (!estaEnAlcance || !esEditable || antes <= 0) {
        despuesTotal += antes;
        continue;
      }

      const despues = Math.round(antes * ratio);
      despuesTotal += despues;

      let ecoAntes: number | null = null;
      let ecoDespues: number | null = null;
      let deltaEco: number | null = null;
      if (Object.keys(zonaPct).length > 0) {
        ecoAntes = plannedEcoFromZonePct({ [codigo]: antes }, zonaPct).totalEco;
        ecoDespues = plannedEcoFromZonePct({ [codigo]: despues }, zonaPct).totalEco;
        deltaEco = ecoDespues - ecoAntes;
        deltaEcoTotal += deltaEco;
      }

      cambios.push({
        disciplineCode: codigo,
        before_duration_s: antes,
        after_duration_s: despues,
        before_sessions: fila.planned_sessions_count,
        eco_before: ecoAntes,
        eco_after: ecoDespues,
        delta_eco: deltaEco,
      });
    }

    deltaHorasTotal += despuesTotal - antesTotal;

    proposed.push({
      microcycleId: semana.microcycleId,
      week_start: semana.weekStart,
      changes: cambios,
      total_before_s: antesTotal,
      total_after_s: despuesTotal,
      skipped: cambios.length === 0,
      skipped_reason: cambios.length === 0 ? "no_volume" : undefined,
    });
  }

  const semanasConCambio = proposed.filter((p) => p.changes.length > 0).length;
  if (semanasConCambio === 0) {
    return {
      ok: false,
      error:
        bloqueadas > 0
          ? `Las ${bloqueadas} semana(s) del tramo tienen las horas editadas a mano; no hay nada que proponer sin pisarlas.`
          : "Ninguna semana del tramo tiene horas planificadas que ajustar. Usa «Rellenar foto» y vuelve.",
    };
  }

  const etiquetaAlcance =
    opciones.alcance === "remaining_weeks"
      ? "las semanas que quedan"
      : opciones.alcance === "phase"
        ? `la fase ${ETIQUETA_DE_FASE[opciones.fase!]}`
        : `del ${opciones.desde} al ${opciones.hasta}`;

  return {
    ok: true,
    valor: {
      periodization_id: planId,
      kind: "adjust_global_volume",
      scope: opciones.alcance,
      phase: opciones.alcance === "phase" ? (opciones.fase ?? null) : null,
      date_range:
        opciones.alcance === "date_range"
          ? { from: opciones.desde ?? undefined, to: opciones.hasta ?? undefined }
          : null,
      discipline_code: disciplina,
      delta_pct_requested: opciones.deltaPct,
      delta_pct_applied: deltaCapado,
      clipped: recortado,
      proposed,
      weeks_affected: semanasConCambio,
      weeks_locked: bloqueadas,
      summary: `${disciplina ? (ETIQUETA_DE_DISCIPLINA[disciplina] ?? disciplina) : "todas las disciplinas"} · ${etiquetaAlcance} · ${conSigno(deltaCapado)}%`,
      impact: [
        `Horas: ${conSigno(Math.round(deltaHorasTotal / 360) / 10)}h`,
        deltaEcoTotal !== 0 ? `ECO: ${conSigno(Math.round(deltaEcoTotal))}` : null,
        `${semanasConCambio} semana(s) afectadas`,
        bloqueadas > 0 ? `${bloqueadas} semana(s) editadas a mano (sin tocar)` : null,
      ]
        .filter(Boolean)
        .join(" | "),
      rationale: `Ajuste de volumen pedido desde la Foto: ${conSigno(opciones.deltaPct)}% sobre ${etiquetaAlcance}.`,
      caveats: [
        recortado
          ? `Se limita a +${CAP_RAMPA_PCT}% en vez de +${opciones.deltaPct}%: es el techo de subida de una vez (heurística de entrenador, no evidencia sólida).`
          : null,
        bloqueadas > 0
          ? `${bloqueadas} semana(s) con las horas editadas a mano se dejan intactas.`
          : null,
        "Los % parten de las horas guardadas ahora mismo, no del reparto original del motor.",
      ].filter((c): c is string => c !== null),
    },
  };
}
