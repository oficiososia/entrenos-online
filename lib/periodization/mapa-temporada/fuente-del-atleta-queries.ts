/**
 * fuente-del-atleta-queries.ts — LA LECTURA del mapa de temporada de UNO O
 * VARIOS ATLETAS (`/athletes/[id]/temporada`, y la forma que leen la Foto, el
 * roster y el análisis): lo mismo que `leerMapaDelGrupo`
 * (lib/grupos/mapa-del-grupo-queries.ts) da para un grupo, pero desde el plan
 * del atleta, todo ya RESUELTO para que la pantalla recalcule el mapa en el
 * navegador a cada gesto.
 *
 * Es UNA lectura en TANDA (`leerMapasDeAtletas`): cada tabla se pide una vez
 * para todos los atletas (`.in(...)`, por trozos donde puede pasar de 1.000
 * filas); `leerMapaDelAtleta` es la tanda de uno. Así el roster lee la forma
 * de 20 atletas con las mismas ~20 consultas que la de uno.
 *
 * Cada cosa en su fuente única, las mismas que el grupo:
 *   · horas → `horasDelAtleta`; ciclo → `resolverCicloDeRecuperacion` (con el
 *     override del plan abierto); ambas dentro de `atletaDelMapa`;
 *   · el ancla de la forma → `formaDeHoyDeLaSerie` (hoy, su CTL y su ATL y lo
 *     real desde el plan), sobre el PMC que trae el llamante o se lee en tanda;
 *   · lo PUESTO → `leerLoPuestoDeAtletas`: lo de CUALQUIER plan suyo en la
 *     ventana del mapa y en los días entre hoy y él;
 *   · los días entre hoy y el primer lunes que cubre OTRO plan suyo → la
 *     estimación del mapa de ese plan (`estimacionPrevia`);
 *   · carreras → `leerCarrerasEfectivasDeVarios` (lib/carreras/leer-carreras.ts,
 *     el ÚNICO resolvedor: las de su grupo ∪ las suyas, con su ventana);
 *   · niveles → `cargarTraducciones` + `nivelesDeAtletas` (lib/grupos);
 *   · mezclas de zonas → `leerMezclasDeZonas` (la metodología del plan, o la
 *     de andamiaje), una vez por metodología; si no se pudieron leer, el
 *     mapa sigue (rodaje aeróbico) y lo dice como aviso de forma;
 *   · el plan → `leerEstructurasGuardadas` (bloques, semanas, casillas) y, si
 *     no es solo para la forma, lo puesto por semana y el vínculo con el grupo.
 *
 * Estados explícitos: no_existe, error y ok. Un plan que no se pudo leer es
 * `error` —nunca «sin plan», que abriría un borrador en blanco y vaciaría la
 * forma de la Foto, el roster y el análisis sin decir nada—. Sin plan de
 * verdad, `plan` es null y la pantalla abre un borrador. Lo que no tumba el
 * mapa pero toca a la forma va a `avisosDeForma` (y a `avisosDeLectura`).
 *
 * Lo llaman las páginas `app/(app)/athletes/[id]/temporada/page.tsx` (el
 * mapa) y `app/(app)/periodization/[id]/temporada/page.tsx` (`duenoDelPlan`),
 * `forma-del-plan-queries.ts` y el roster (`lib/athletes/roster-queries.ts`).
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerCarrerasEfectivasDeVarios, leerPertenenciasDeVariosConFallo } from "@/lib/carreras/leer-carreras";
import type { ParticipacionLeida } from "@/lib/grupos/mapa-del-grupo";
import { cargarTraducciones, nivelesDeAtletas } from "@/lib/grupos/plan-del-grupo-queries";
import type { CargaColocada, EstimacionDelDia } from "@/lib/periodization/carga-del-plan";
import { leerLoPuestoDeAtletas, type LoPuestoLeido, type LoPuestoPedido } from "@/lib/periodization/carga-del-plan-queries";
import { anclaDe, formaDeHoyDeLaSerie, type FormaDeHoy, type SerieGlobal } from "@/lib/periodization/ctl-de-hoy";
import { formatDate, getISOWeekStart, parseDate, shiftIso, todayIso } from "@/lib/periodization/utils";
import { arranqueDelPmc } from "@/lib/actividades/metrics";
import { leerCargaDeAtletas, pmcCompletoDeLaCarga } from "@/lib/actividades/metrics-sql";
import { borradorDesdeGuardado } from "./cambios-de-bloques";
import type { SupabaseLike } from "./casillas-queries";
import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import { leerMiniSemanasParaElMapa } from "@/lib/periodization/mini-semana-queries";
import { lesionesDeVariosAtletas } from "@/lib/athletes/lesiones/lesiones-para-adaptar-queries";
import { leerEstructurasGuardadas, type ResultadoEstructura } from "./estructura-guardada-queries";
import { mapaDelBorrador } from "./fuente";
import {
  atletaDelMapa,
  carrerasDelAtletaParaPintar,
  COLUMNAS_FICHA_DEL_MAPA,
  planElegido,
  type FichaParaElMapa,
  type MapaDelAtletaLeido,
  type PlanDelAtletaEnElMapa,
  type TrabajoDeSemana,
} from "./fuente-del-atleta";
import { leerMezclasDeZonas, mezclasParaElMapa, type MezclasLeidas } from "./mezclas-queries";
import {
  COLUMNAS_PLAN_DEL_ATLETA,
  contarTrabajoEn,
  leerVinculoConElGrupo,
  planDelAtletaEnElMapa,
  type FilaDePlanDelAtleta,
} from "./plan-del-atleta-queries";

const COLUMNAS_CARRERA = "name, event_date, priority, distance, sport";

/** Semanas hacia atrás que pide el roster (las de sus señales, `RISK_SIGNALS_MAX_WEEKS` − 1). */
const SEMANAS_DEL_ROSTER = 5;

type FilaDePlan = FilaDePlanDelAtleta & { methodology_id: string | null; recovery_cycle_weeks_override: number | null };

/**
 * El dueño de un plan (para abrir su mapa desde `/periodization/[id]/temporada`):
 * un atleta o un grupo. `null` si el plan no existe o no es de ninguno.
 */
export async function duenoDelPlan(
  supabase: SupabaseLike,
  planId: string,
): Promise<{ athleteId: string } | { grupoId: string } | null | "error"> {
  const { data, error } = await supabase.from("periodizations").select("id, athlete_id, group_id").eq("id", planId).maybeSingle();
  if (error) return "error";
  const p = data as { athlete_id: string | null; group_id: string | null } | null;
  if (p?.athlete_id) return { athleteId: p.athlete_id };
  if (p?.group_id) return { grupoId: p.group_id };
  return null;
}

/** Qué mapa se pide de un atleta: su plan (o el vigente, o el más reciente). */
export interface PeticionDeMapa {
  athleteId: string;
  planId?: string | null;
}

export interface OpcionesDeLectura {
  hoy?: string;
  /**
   * El PMC ya calculado, por atleta (`null` = su lectura falló). Ausente (o
   * sin el atleta) = se lee en tanda (`leerCargaDeAtletas`).
   */
  pmcPorAtleta?: ReadonlyMap<string, SerieGlobal | null>;
  /** Solo la forma: sin lo que solo pinta la pantalla del mapa (lo puesto por semana, el vínculo con el grupo). */
  soloForma?: boolean;
  /**
   * La ventana de lo puesto: `plan` (defecto) = el plan entero y los días
   * entre hoy y él; `semanasHastaHoy` = las 6 semanas hasta la de hoy (las
   * señales de riesgo del roster).
   */
  ventanaDeLoPuesto?: "plan" | "semanasHastaHoy";
  /** Lo puesto se lee además hasta este día (el PMC del análisis: 60 días). */
  puestoHasta?: string | null;
}

function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

function seSolapan(p: { start_date: string; end_date: string }, desde: string, hasta: string): boolean {
  return p.start_date <= hasta && p.end_date >= desde;
}

/** El mapa de temporada del atleta, con el plan `planId` (o el vigente, o el más reciente). */
export async function leerMapaDelAtleta(
  supabase: SupabaseLike,
  athleteId: string,
  opts: { planId?: string | null; hoy?: string; pmc?: SerieGlobal | null } & Omit<OpcionesDeLectura, "hoy" | "pmcPorAtleta"> = {},
): Promise<MapaDelAtletaLeido> {
  const { planId, pmc, ...resto } = opts;
  const r = await leerMapasDeAtletas(supabase, [{ athleteId, planId }], {
    ...resto,
    ...(pmc !== undefined ? { pmcPorAtleta: new Map([[athleteId, pmc]]) } : {}),
  });
  return r.get(athleteId) ?? { estado: "error", mensaje: "Error de lectura" };
}

/** Una fila de plan del atleta, con lo que la ventana de carga necesita. */
export type PlanDeLaVentana = Pick<FilaDePlan, "id" | "name" | "start_date" | "end_date" | "methodology_id" | "recovery_cycle_weeks_override">;

/**
 * DÓNDE se lee la carga de un atleta para un mapa: la ventana de lo puesto,
 * el hueco entre hoy y el primer lunes, y qué planes suyos tocan cada uno.
 */
export interface VentanaDeCarga {
  /** Ventana de lo puesto (`null` sin plan que proyectar). */
  ventana: { desde: string; hasta: string } | null;
  /** Días entre hoy y el primer lunes del plan (`null` si no hay). */
  hueco: { desde: string; hasta: string } | null;
  /** Planes suyos que tocan la ventana (los de lo puesto). */
  deLaVentana: PlanDeLaVentana[];
  /** Planes suyos que cubren el hueco, salvo el del mapa (su estimación). */
  delHueco: PlanDeLaVentana[];
}

/**
 * La ventana de carga de un atleta para el mapa de `plan` (el suyo, o el del
 * grupo con «ver como» él): lo puesto desde el lunes de hoy (o del plan, si
 * empezó antes) hasta el último domingo del plan, y el hueco hasta su primer
 * lunes. PURA.
 */
export function ventanaDeCarga(
  planes: readonly PlanDeLaVentana[],
  plan: { id: string; start_date: string; end_date: string } | null,
  hoy: string,
  opts: Pick<OpcionesDeLectura, "ventanaDeLoPuesto" | "puestoHasta"> = {},
): VentanaDeCarga {
  if (!plan) return { ventana: null, hueco: null, deLaVentana: [], delHueco: [] };
  const lunesDeHoy = lunesDe(hoy);
  const primerLunes = lunesDe(plan.start_date);
  const ultimoDomingo = shiftIso(lunesDe(plan.end_date), 6);
  const ventana =
    opts.ventanaDeLoPuesto === "semanasHastaHoy"
      ? { desde: shiftIso(lunesDeHoy, -7 * SEMANAS_DEL_ROSTER), hasta: shiftIso(lunesDeHoy, 6) }
      : {
          desde: lunesDeHoy < primerLunes ? lunesDeHoy : primerLunes,
          hasta: opts.puestoHasta && opts.puestoHasta > ultimoDomingo ? opts.puestoHasta : ultimoDomingo,
        };
  const hueco = shiftIso(hoy, 1) < primerLunes ? { desde: lunesDeHoy, hasta: shiftIso(primerLunes, -1) } : null;
  return {
    ventana,
    hueco,
    deLaVentana: planes.filter((p) => seSolapan(p, ventana.desde, ventana.hasta)),
    delHueco: hueco ? planes.filter((p) => p.id !== plan.id && seSolapan(p, hueco.desde, hueco.hasta)) : [],
  };
}

/** Lo que `leerCargaDeVentanas` devuelve de un atleta. */
export interface CargaDeLaVentana {
  /** La lectura de lo puesto (`undefined` = no había ventana). */
  leido: LoPuestoLeido | undefined;
  colocada: CargaColocada | null;
  estimacionPrevia: Record<string, EstimacionDelDia> | null;
  /** Lo que no se pudo leer (lo puesto, un plan del hueco). */
  avisos: string[];
}

/**
 * LA CARGA de varios atletas en sus ventanas: lo puesto en cualquier plan
 * (`leerLoPuestoDeAtletas`, una tanda) y la estimación de los planes que
 * cubren su hueco (el mapa de ESE plan con el atleta, sin forma). Las
 * estructuras y las mezclas ya vienen leídas. La usan el mapa del atleta y el
 * del grupo («ver como» un atleta = su propio mapa).
 */
export async function leerCargaDeVentanas(
  items: ReadonlyArray<{ athleteId: string; ventana: VentanaDeCarga; base: Parameters<typeof atletaDelMapa>[0] }>,
  estructuras: ReadonlyMap<string, ResultadoEstructura>,
  mezclas: ReadonlyMap<string | null, MezclasLeidas>,
  /** Las mini semanas de los planes del hueco (plan → bloques), si se leyeron: el TSS de esos días cuadra con el mapa de ese plan. */
  miniSemanasPorPlan: ReadonlyMap<string, MiniSemanaDelBloque[]> = new Map(),
): Promise<Map<string, CargaDeLaVentana>> {
  const pedidos: LoPuestoPedido[] = [];
  for (const { athleteId, ventana: vc } of items) {
    const v = vc.ventana;
    if (!v) continue;
    const semanas: Array<{ id: string; planId: string }> = [];
    for (const plan of vc.deLaVentana) {
      const est = estructuras.get(plan.id);
      if (!est?.ok) continue;
      for (const s of est.data.guardado.semanas) {
        if (s.lunes <= v.hasta && shiftIso(s.lunes, 6) >= v.desde) semanas.push({ id: s.id, planId: plan.id });
      }
    }
    pedidos.push({ athleteId, semanas, desde: v.desde, hasta: v.hasta });
  }
  const puesto = await leerLoPuestoDeAtletas(pedidos);

  const out = new Map<string, CargaDeLaVentana>();
  for (const { athleteId, ventana: vc, base } of items) {
    const avisos: string[] = [];
    const leido = puesto.get(athleteId);
    if (leido && !leido.ok) avisos.push(`No se pudieron leer los entrenos puestos: la forma se estima solo con los bloques (${leido.error}).`);
    // Un plan de la ventana que no se pudo leer: sus entrenos no están en lo puesto.
    for (const plan of vc.deLaVentana) {
      const est = estructuras.get(plan.id);
      if (est && !est.ok) avisos.push(`No se pudo leer el plan «${plan.name}»: sus entrenos puestos no cuentan (${est.error}).`);
    }
    let estimacionPrevia: Record<string, EstimacionDelDia> | null = null;
    const hueco = vc.hueco;
    if (hueco) {
      for (const otro of vc.delHueco) {
        const est = estructuras.get(otro.id);
        if (!est || !est.ok) {
          avisos.push(`No se pudo leer el plan «${otro.name}», que cubre los días hasta este: esos días se suponen de descanso.`);
          continue;
        }
        const suyo = atletaDelMapa({ ...base, cicloDelPlan: otro.recovery_cycle_weeks_override ?? null, ctl: null, forma: null });
        const mz = mezclasParaElMapa(mezclas.get(otro.methodology_id ?? null) ?? mezclas.get(null));
        if (mz.aviso) avisos.push(`Plan «${otro.name}»: ${mz.aviso}`);
        const mapa = mapaDelBorrador({
          borrador: borradorDesdeGuardado(est.data.guardado, suyo.ciclo),
          atleta: suyo,
          grupo: { horas: suyo.horas, ciclo: suyo.ciclo },
          carrerasDelGrupo: suyo.carreras,
          mezclasPorBanda: mz.mezclasPorBanda,
          miniSemanas: miniSemanasPorPlan.get(otro.id) ?? null,
        });
        for (const d of mapa.dias) {
          if (d.fecha < hueco.desde || d.fecha > hueco.hasta || d.fecha < otro.start_date || d.fecha > otro.end_date) continue;
          (estimacionPrevia ??= {})[d.fecha] = { tss: d.tss, horas: d.horas };
        }
      }
    }
    out.set(athleteId, { leido, colocada: leido?.ok ? leido.colocada : null, estimacionPrevia, avisos });
  }
  return out;
}

/**
 * Desde cuándo trae el ancla su serie REAL (`pasado`): lo de siempre o, si hay
 * una temporada justo antes del plan abierto, desde el inicio de esa (una
 * semana antes), para que el mapa pinte el CTL y el TSB REALES de sus semanas
 * (`forma-de-las-vecinas.ts`). Es el PMC que ya se lee (`arranqueDelPmc`):
 * ninguna lectura más. PURA.
 */
export function pasadoDesdeConLaAnterior(
  desde: string,
  planes: ReadonlyArray<{ id: string; start_date: string; end_date: string }>,
  elegido: { id: string; start_date: string } | null,
): string {
  if (!elegido) return desde;
  const anterior = planes
    .filter((p) => p.id !== elegido.id && p.end_date < elegido.start_date)
    .sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
  if (!anterior) return desde;
  const suyo = shiftIso(anterior.start_date, -7);
  return suyo < desde ? suyo : desde;
}

/** Lo de cada atleta que se resuelve antes de leer sus planes. */
interface Preparado extends VentanaDeCarga {
  pedido: PeticionDeMapa;
  ficha: FichaParaElMapa;
  planes: FilaDePlan[];
  elegido: FilaDePlan | null;
  desdeCarreras: string;
  pasadoDesde: string;
}

/**
 * Los mapas de VARIOS atletas en una tanda. Un atleta que no existe sale
 * `no_existe`; uno cuyo plan no se pudo leer, `error` (los demás, ok). Nunca
 * lanza.
 */
export async function leerMapasDeAtletas(
  supabase: SupabaseLike,
  pedidos: readonly PeticionDeMapa[],
  opts: OpcionesDeLectura = {},
): Promise<Map<string, MapaDelAtletaLeido>> {
  const hoy = opts.hoy ?? todayIso();
  const out = new Map<string, MapaDelAtletaLeido>();
  const ids = [...new Set(pedidos.map((p) => p.athleteId))];
  if (ids.length === 0) return out;
  const errorParaTodos = (mensaje: string) => {
    for (const id of ids) out.set(id, { estado: "error", mensaje });
    return out;
  };

  try {
    const [aRes, pRes] = await Promise.all([
      supabase.from("athletes").select(COLUMNAS_FICHA_DEL_MAPA).in("id", ids),
      supabase.from("periodizations").select(COLUMNAS_PLAN_DEL_ATLETA).in("athlete_id", ids).order("start_date", { ascending: false }),
    ]);
    if (aRes.error || pRes.error) return errorParaTodos((aRes.error ?? pRes.error)?.message ?? "Error de lectura");
    const fichas = new Map(((aRes.data ?? []) as Array<FichaParaElMapa & { id: string }>).map((f) => [f.id, f] as const));
    const planesDe = new Map<string, FilaDePlan[]>();
    for (const p of (pRes.data ?? []) as FilaDePlan[]) {
      if (!p.athlete_id) continue;
      (planesDe.get(p.athlete_id) ?? planesDe.set(p.athlete_id, []).get(p.athlete_id)!).push(p);
    }

    /* ── Lo de cada atleta: su plan, sus ventanas ───────────────────────── */
    const preparados: Preparado[] = [];
    for (const pedido of pedidos) {
      const ficha = fichas.get(pedido.athleteId);
      if (!ficha) {
        out.set(pedido.athleteId, { estado: "no_existe" });
        continue;
      }
      const planes = planesDe.get(pedido.athleteId) ?? [];
      const elegido = planElegido(planes, pedido.planId, hoy);
      if (pedido.planId && !elegido) {
        out.set(pedido.athleteId, { estado: "no_existe" });
        continue;
      }
      const empezado = elegido != null && elegido.start_date < hoy;
      preparados.push({
        pedido,
        ficha,
        planes,
        elegido,
        desdeCarreras: empezado ? elegido!.start_date : shiftIso(hoy, -7),
        pasadoDesde: pasadoDesdeConLaAnterior(shiftIso(empezado ? elegido!.start_date : hoy, -7), planes, elegido),
        ...ventanaDeCarga(planes, elegido, hoy, opts),
      });
    }
    if (preparados.length === 0) return out;
    const conFicha = preparados.map((p) => p.pedido.athleteId);

    /* ── Todo lo demás, en tanda ─────────────────────────────────────────── */
    const aEstructurar = new Map<string, { id: string; start_date: string; end_date: string }>();
    for (const p of preparados) {
      for (const plan of [p.elegido, ...p.deLaVentana, ...p.delHueco]) if (plan) aEstructurar.set(plan.id, plan);
    }
    const metodologias = new Set<string | null>();
    for (const p of preparados) {
      metodologias.add(p.elegido?.methodology_id ?? null);
      for (const o of p.delHueco) metodologias.add(o.methodology_id ?? null);
    }
    const trabajo = new Map<string, TrabajoDeSemana>();
    const sinContar = async () => ({ porSemana: new Map<string, number>(), error: null });
    const desdeCarreras = preparados.reduce((m, p) => (p.desdeCarreras < m ? p.desdeCarreras : m), preparados[0]!.desdeCarreras);
    const pmcPedidos = conFicha.filter((id) => !opts.pmcPorAtleta?.has(id));

    // Las mini semanas del plan abierto y de los del hueco (fail-soft): su TSS previsto cuadra con el mapa.
    const planesConMini = new Set<string>();
    for (const p of preparados) for (const plan of [p.elegido, ...p.delHueco]) if (plan) planesConMini.add(plan.id);
    const [grupos, efectivas, cargaLeida, t, mezclasLeidas, estructuras, vinculos, miniSemanas, lesionesLeidas] = await Promise.all([
      leerPertenenciasDeVariosConFallo(supabase, conFicha),
      leerCarrerasEfectivasDeVarios<ParticipacionLeida>(supabase, conFicha, COLUMNAS_CARRERA, { desde: desdeCarreras }),
      pmcPedidos.length > 0 ? leerCargaDeAtletas(supabase as SupabaseClient<Database>, pmcPedidos, arranqueDelPmc(hoy)) : Promise.resolve(null),
      cargarTraducciones(supabase),
      Promise.all([...metodologias].map(async (m) => [m, await leerMezclasDeZonas(supabase, m)] as const)),
      leerEstructurasGuardadas(supabase, [...aEstructurar.values()], opts.soloForma ? sinContar : contarTrabajoEn(supabase, trabajo)),
      opts.soloForma
        ? Promise.resolve(new Map<string, Awaited<ReturnType<typeof leerVinculoConElGrupo>>>())
        : Promise.all(preparados.map(async (p) => [p.elegido?.id ?? "", await leerVinculoConElGrupo(supabase, p.elegido?.group_plan_id)] as const)).then(
            (xs) => new Map(xs),
          ),
      leerMiniSemanasParaElMapa(supabase, [...planesConMini]),
      lesionesDeVariosAtletas(supabase, conFicha),
    ]);
    const niveles = await nivelesDeAtletas(supabase, conFicha, t);
    const mezclas = new Map(mezclasLeidas);

    // El PMC de cada atleta: el traído o el de la tanda (`null` = su lectura falló).
    const pmcDe = (id: string): SerieGlobal | null => {
      if (opts.pmcPorAtleta?.has(id)) return opts.pmcPorAtleta.get(id) ?? null;
      const leida = cargaLeida?.get(id);
      return leida ? pmcCompletoDeLaCarga(leida, hoy) : null;
    };

    /* ── Lo puesto y la estimación del hueco, en tanda ───────────────────── */
    const baseDe = (p: Preparado) => ({
      id: p.pedido.athleteId,
      ficha: p.ficha,
      pertenencia: grupos.porAtleta.get(p.pedido.athleteId) ?? null,
      cicloDelPlan: p.elegido?.recovery_cycle_weeks_override ?? null,
      ctl: null,
      niveles: niveles.get(p.pedido.athleteId) ?? {},
      carreras: (efectivas.porAtleta.get(p.pedido.athleteId) ?? []).filter((e) => e.event_date >= p.desdeCarreras),
      hoy,
      lesiones: lesionesLeidas.ok ? (lesionesLeidas.porAtleta.get(p.pedido.athleteId) ?? []) : [],
    });
    const cargas = await leerCargaDeVentanas(
      preparados.map((p) => ({ athleteId: p.pedido.athleteId, ventana: p, base: baseDe(p) })),
      estructuras,
      mezclas,
      miniSemanas,
    );

    /* ── Cada atleta ─────────────────────────────────────────────────────── */
    for (const p of preparados) {
      const id = p.pedido.athleteId;
      const avisosDeLectura: string[] = [];
      const avisosDeForma: string[] = [];
      const deForma = (aviso: string) => {
        avisosDeLectura.push(aviso);
        avisosDeForma.push(aviso);
      };
      if (!lesionesLeidas.ok) avisosDeLectura.push("No se pudieron leer sus lesiones: la carga sale sin ellas.");

      // El plan: si no se pudo leer, el mapa ENTERO es un error (no «sin plan»).
      let plan: PlanDelAtletaEnElMapa | null = null;
      if (p.elegido) {
        const est = estructuras.get(p.elegido.id);
        if (!est || !est.ok) {
          out.set(id, { estado: "error", mensaje: est && !est.ok ? est.error : "No se pudieron leer los bloques del plan." });
          continue;
        }
        // Sin las casillas la estimación de los bloques es otra: toca a la forma.
        for (const aviso of est.data.avisos) deForma(aviso);
        plan = planDelAtletaEnElMapa(p.elegido, est.data, trabajo, vinculos.get(p.elegido.id) ?? null);
      }

      // Las mezclas del plan (o, sin plan, las del borrador): sin ellas la
      // carga del plan se estima como rodaje aeróbico.
      const m = mezclasParaElMapa(mezclas.get(p.elegido?.methodology_id ?? null));
      if (m.aviso) {
        if (plan) deForma(m.aviso);
        else avisosDeLectura.push(m.aviso);
      }
      if (grupos.error) deForma(`No se pudo leer su grupo: horas, ciclo y carreras sin el grupo (${grupos.error}).`);
      if (efectivas.error) deForma(`No se pudieron leer las carreras del atleta (${efectivas.error.message}).`);

      const forma: FormaDeHoy = formaDeHoyDeLaSerie(pmcDe(id), { pasadoDesde: p.pasadoDesde });
      // Su fallo viaja en `forma` (estado `error`), no como aviso de forma: quien
      // la pinta la marca «no disponible», no «a medias».
      if (forma.estado === "error") avisosDeLectura.push(`No se pudo leer la forma de hoy (${forma.mensaje})`);

      const carga = cargas.get(id);
      for (const aviso of carga?.avisos ?? []) deForma(aviso);
      const leidoPuesto = carga?.leido;
      const base = baseDe(p);

      const ancla = anclaDe(forma);
      const atleta = atletaDelMapa({
        ...base,
        ctl: ancla?.ctl ?? null,
        forma: ancla,
        colocada: carga?.colocada ?? null,
        estimacionPrevia: carga?.estimacionPrevia ?? null,
      });
      const pertenencia = grupos.porAtleta.get(id) ?? null;
      out.set(id, {
        estado: "ok",
        hoy,
        atleta,
        plan,
        otrosPlanes: p.planes
          .filter((x) => x.id !== p.elegido?.id)
          .map((x) => ({ id: x.id, nombre: x.name, inicio: x.start_date, fin: x.end_date })),
        carreras: carrerasDelAtletaParaPintar({ id, nombre: atleta.nombre }, base.carreras),
        mezclasPorBanda: m.mezclasPorBanda,
        metodologia: m.metodologia,
        grupo: pertenencia ? { id: pertenencia.grupo.id, nombre: pertenencia.grupo.nombre } : null,
        avisosDeLectura,
        forma,
        avisosDeForma,
        ...(p.elegido && miniSemanas.has(p.elegido.id) ? { miniSemanas: miniSemanas.get(p.elegido.id)! } : {}),
        // Las del plan entero solo con la ventana del plan (la del roster es un trozo).
        ...(plan && opts.ventanaDeLoPuesto !== "semanasHastaHoy" && leidoPuesto
          ? { asignacionesDelPlan: leidoPuesto.ok ? (leidoPuesto.porPlan.get(plan.id) ?? []) : null }
          : {}),
      });
    }
    return out;
  } catch (err) {
    console.error("[leerMapasDeAtletas]", err);
    return errorParaTodos(err instanceof Error ? err.message : "Error de lectura");
  }
}
