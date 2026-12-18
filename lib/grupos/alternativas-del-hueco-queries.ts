/**
 * alternativas-del-hueco-queries.ts — «ALTERNATIVAS» de un nado del plan del
 * grupo en el servidor: leer el hueco y lo nadado ese día, proponer (su
 * biblioteca → formas de swim-pro → swim-pro con IA a petición), lo que le
 * toca a cada nivel, y ELEGIR una (con «Deshacer»). La parte pura y el porqué
 * están en `alternativas-del-hueco.ts`.
 *
 * ── LO QUE LE TOCA A CADA NIVEL ─────────────────────────────────────────────
 *   · de su biblioteca: el peldaño de la misma posición de esa escalera en
 *     cada nivel (la regla de `resolverHueco`);
 *   · lo generado: la cadena de los diez niveles (`nivelesDeLaPropuesta`,
 *     la de «Pide un entreno»), sin escribir nada hasta que lo elige.
 *
 * ── ELEGIR (decisión de Miguel, 25-oct) ─────────────────────────────────────
 * Uno de su biblioteca: el hueco pasa a ese peldaño (`cambiarHueco`). Uno
 * generado: entra como ALTERNATIVA COLGADA de la celda de esa zona — no es
 * peldaño de su escalera (`variation_index` nulo), `source`
 * `machine_generated` —: la del nivel de referencia cuelga del primer peldaño
 * de ese nivel y las de los otros niveles, de ella (`colgadas-del-hueco.ts`
 * las lee para «Aplicar»). «Deshacer» devuelve el hueco y borra lo escrito.
 *
 * ── EL COSTE ────────────────────────────────────────────────────────────────
 * Solo `proponerConSwimPro` llama a la IA (gpt-5 de swim-pro, `generateSwimSession`,
 * con `usageTool` = `alternativas_del_hueco`), y devuelve lo que costó leído de
 * `ai_usage`. Lo demás es determinista y gratis.
 *
 * ── CARRERA Y BICI (25-oct-2026) ────────────────────────────────────────────
 * Las series de carrera y bici usan el MISMO mecanismo con otra fuente: las
 * formas de SU repertorio de TP de la misma función (`alternativasDeSeries`,
 * forma-nueva.ts: misma zona principal, volumen en zona igual o algo mayor).
 * Lo de TP es la sesión entera y es el mismo texto para todos los niveles;
 * «Poner esta» la deja como texto en el hueco, con su duración y distancia.
 *
 * Quién lo llama: `app/(app)/athletes/grupos/alternativas-actions.ts`.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { escribirNadoEnSuNotacion, type PedidoEnSuNotacion } from "@/lib/ai/swim/nado-en-su-notacion";
import { SWIM_CARENCIAS, type SwimCarenciaCode } from "@/lib/ai/swim/technique-drills";
import { mainVolumeForLevel } from "@/lib/ai/swim/main-patterns";
import { ejerciciosParaLasCarencias } from "@/lib/library/pedido/tecnica-en-el-calentamiento";
import { leerCeldaDerivable, type CoordenadaDeCelda } from "@/lib/library/derivar/celda-queries";
import { leerCandidatos, objetivoDelPedido } from "@/lib/library/pedido/buscar-queries";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { palancasDe } from "@/lib/library/pedido/natacion";
import { nivelesDeLaPropuesta } from "@/lib/library/pedido/guardar";
import { pesosDeNivel } from "@/lib/library/derivar/diez-niveles";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import { computeWorkoutHardnessPatch } from "@/lib/workouts/hardness-metrics";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

import {
  componerAlternativas,
  DE_LA_BIBLIOTECA_MAXIMAS,
  encajaComoPrincipal,
  escalarAlNivel,
  escalarAMetros,
  escalarLoMasCerca,
  TOLERANCIA_POR_NIVEL,
  metrosDelTexto,
  zonaMasAltaEscrita,
  piezasDe,
  respetaSuSesion,
  funcionDelNado,
  mismaFuncion,
  principalDelTexto,
  type Alternativa,
  type FuncionDelNado,
  type NivelDeAlternativa,
} from "./alternativas-del-hueco";
import { aSusMetros, comprobarEnSuNotacion, desgloseDeMetros, repararEnSuNotacion, conZonaEnElCalentamiento, formasConSuDensidad, materialDeSuNado, palabrasFueraDeSuGlosario, zonaDeTrabajoVecina, descansosEnLaZona, metrosEnLaZona, trozoMaximoEnLaZona, medirEnSuNotacion, mismaFuncionEnSuNotacion, nadoPorNivel, rangoDeSusNados, type RangoDeSusNados } from "./nado-en-su-notacion";
import type { FormaDelRepertorio } from "./forma-nueva";
import { coordenadaDeEntreno, escaleraDe } from "./hueco";
import { cambiarHueco } from "./plan-del-grupo-escritura";
import { cargarTraducciones, fichasDeEntrenos, type SupabaseLike } from "./plan-del-grupo-queries";
import { leerNivelesDelHueco } from "./reparto-del-hueco-queries";
import type { MiembroConNiveles } from "./reparto-del-hueco";
import { nivelDeReferencia } from "./sugeridor-del-grupo";
import { textosUsados, usosRecientes, type NadoDelPlan } from "./variedad-del-nado";
import { formasNuevas, funcionDeLaSerie, moldeDelTexto } from "./forma-nueva";
import { repertorioDelGrupo } from "./forma-nueva-queries";
import { TITULO_MAXIMO } from "./duplicar-huecos";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { shiftIso } from "@/lib/periodization/utils";
import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { leerTecnicasDelGrupo } from "./tecnica-por-atleta-queries";
import { registrarPropuesta } from "@/lib/ai/retroalimentacion/registro-queries";
import { idDelModeloDe } from "@/lib/ai/model-config";

type Db = SupabaseClient<Database>;
type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

/** La etiqueta de coste de swim-pro en este camino (`usage-labels.ts`). */
export const HERRAMIENTA_DE_COSTE = "alternativas_del_hueco";

/** ⚠️ PARÁMETRO — llamadas a swim-pro por pulsación: la primera y UN reintento diciéndole qué falló (cada una ~0,035 $). */
export const INTENTOS_DE_SWIM_PRO = 2;

/** ⚠️ PARÁMETRO — tiempo máximo de cada llamada a swim-pro en este camino. */
export const SWIM_PRO_TIMEOUT_MS = 120_000;

/** El objetivo de la celda cuando ni el hueco ni su biblioteca lo dicen (en suave, «activar y recuperar»). */
const OBJETIVO_POR_DEFECTO = "desarrollo_activar";

export interface ContextoDelNado {
  huecoId: string;
  /** La principal del hueco, en su notación. */
  texto: string;
  workoutId: number | null;
  /** Un nado de texto (lo que pega TP) es la sesión entera; uno de la biblioteca, una principal. */
  sesionEntera: boolean;
  funcion: FuncionDelNado;
  objetivo: string;
  /** Nivel en el que se proponen (el del hueco, o la mediana del grupo en natación). */
  nivel: number;
  miembros: MiembroConNiveles[];
  /** Lo nadado ese día en las semanas de antes (firma → hace cuántas). */
  usos: Map<string, number>;
  /** Su repertorio de natación (lo que planificó en TP a los del grupo, `repertorioDelGrupo`). */
  repertorio: FormaDelRepertorio[];
  /** La técnica que rige en el grupo ese día (la de su mesociclo, o la del grupo): el hilo de swim-pro. null = ninguna. */
  tecnicaDelGrupo?: TecnicaNatacion | null;
}

export interface AlternativasDelHueco {
  funcion: FuncionDelNado;
  objetivo: string;
  nivel: number;
  miembros: MiembroConNiveles[];
  alternativas: Alternativa[];
}

interface FilaDelHueco {
  id: string;
  periodization_id: string;
  microcycle_id: string;
  day_of_week: number;
  discipline: string;
  zone: string | null;
  workout_id: number | null;
  titulo: string | null;
  nivel_ref: number | null;
  borrado_en: string | null;
  distancia_pedida_m: number | string | null;
}

function semanaDe(m: unknown): string | null {
  const x = (Array.isArray(m) ? m[0] : m) as { week_start?: string } | null;
  return x?.week_start ?? null;
}

/* ========================================================================== */
/* Leer                                                                         */
/* ========================================================================== */

/** El hueco, lo nadado ese día, los miembros y la función del nado. */
export async function leerContextoDelNado(supabase: Db, grupoId: string, huecoId: string): Promise<Resultado<ContextoDelNado>> {
  const { data: fila, error } = await supabase
    .from("group_plan_slots")
    .select("id, periodization_id, microcycle_id, day_of_week, discipline, zone, workout_id, titulo, nivel_ref, borrado_en, distancia_pedida_m")
    .eq("id", huecoId)
    .maybeSingle();
  if (error) return { ok: false, error: "No he podido leer el hueco." };
  const h = fila as FilaDelHueco | null;
  if (!h || h.borrado_en) return { ok: false, error: "Ese hueco ya no está." };
  if (h.discipline !== "natacion") return { ok: false, error: "Las alternativas son para la natación." };

  const [planRes, niveles] = await Promise.all([
    supabase
      .from("group_plan_slots")
      .select("id, day_of_week, discipline, workout_id, titulo, borrado_en, microcycles ( week_start )")
      .eq("periodization_id", h.periodization_id)
      .eq("discipline", "natacion")
      .is("borrado_en", null),
    leerNivelesDelHueco(supabase as unknown as SupabaseLike, grupoId, null),
  ]);
  if (planRes.error) return { ok: false, error: "No he podido leer el plan del grupo." };
  if (!niveles.ok) return niveles;

  let texto = h.titulo ?? "";
  if (h.workout_id != null) {
    const { data: w } = await supabase.from("workouts").select("description").eq("id", h.workout_id).maybeSingle();
    texto = w?.description ?? texto;
  }
  texto = principalDelTexto(texto);
  const funcion = funcionDelNado(texto, h.zone, h.distancia_pedida_m != null ? Number(h.distancia_pedida_m) : null);
  if (!funcion) return { ok: false, error: "No sé leer la zona de este nado: dila en el hueco." };

  const plan: NadoDelPlan[] = [];
  let lunes: string | null = null;
  for (const r of (planRes.data ?? []) as Array<{
    id: string;
    day_of_week: number;
    discipline: string;
    workout_id: number | null;
    titulo: string | null;
    microcycles?: unknown;
  }>) {
    const ws = semanaDe(r.microcycles);
    if (!ws) continue;
    if (r.id === h.id) lunes = ws;
    plan.push({ id: r.id, weekStart: ws, dia: r.day_of_week, disciplina: r.discipline, workoutId: r.workout_id, titulo: r.titulo });
  }
  if (!lunes) return { ok: false, error: "No encuentro la semana del hueco." };

  // Su repertorio de natación ANTES de esta semana (fail-soft: vacío si no hay corpus), y la técnica del grupo ese día.
  const [repertorio, tecnicas] = await Promise.all([
    repertorioDelGrupo(supabase as unknown as SupabaseLike, grupoId, new Set(["natacion"]), lunes),
    leerTecnicasDelGrupo(supabase as unknown as SupabaseLike, { grupoId, athleteIds: [], planId: h.periodization_id }),
  ]);
  const fecha = shiftIso(lunes, h.day_of_week - 1);
  const nivelesDelGrupo = niveles.data.miembros.flatMap((m) => (m.niveles.natacion != null ? [m.niveles.natacion] : []));
  return {
    ok: true,
    data: {
      huecoId: h.id,
      texto,
      workoutId: h.workout_id,
      sesionEntera: h.workout_id == null,
      funcion,
      objetivo: OBJETIVO_POR_DEFECTO,
      nivel: h.nivel_ref ?? nivelDeReferencia(nivelesDelGrupo),
      miembros: niveles.data.miembros,
      usos: usosRecientes(plan, { weekStart: lunes, dia: h.day_of_week }),
      repertorio,
      tecnicaDelGrupo: tecnicas.delGrupoEn(fecha),
    },
  };
}

/**
 * ⚠️ PARÁMETRO — banda de metros de los nados suyos que valen de EJEMPLO para
 * swim-pro (el juicio del 26-oct: «misma zona, función y volumen ±20 %»), y
 * cuántos como mucho.
 */
export const EJEMPLOS_BANDA_DE_METROS = 0.2;
export const EJEMPLOS_MAXIMOS = 12;

/**
 * Sus nados de la MISMA función que el del hueco, de su repertorio: misma zona
 * de más metros, metros ±`EJEMPLOS_BANDA_DE_METROS`, con palancas si el suyo
 * las usa, y sin su propio molde. Los más recientes primero (el repertorio ya
 * viene así). Sin corpus (la cuenta de prueba), los de `EJEMPLOS_DE_SU_VARIACION`.
 */
export function ejemplosDeSuFuncion(c: Pick<ContextoDelNado, "texto" | "funcion" | "repertorio">): string[] {
  const tecnico = palancasDe(c.texto).size > 0;
  const propio = moldeDelTexto(c.texto);
  const out: string[] = [];
  const vistos = new Set<string>([propio]);
  for (const x of c.repertorio) {
    if (out.length >= EJEMPLOS_MAXIMOS) break;
    if (x.disciplina !== "natacion" || x.funcion.zona !== c.funcion.zona || vistos.has(x.molde)) continue;
    if (c.funcion.metros && Math.abs(x.funcion.volumen - c.funcion.metros) / c.funcion.metros > EJEMPLOS_BANDA_DE_METROS) continue;
    if (tecnico && !x.funcion.palancas) continue;
    vistos.add(x.molde);
    out.push(x.texto);
  }
  return out.length >= 4 ? out : [...out, ...EJEMPLOS_DE_SU_VARIACION.filter((e) => !out.includes(e))];
}

/**
 * ⚠️ PARÁMETRO — sus nados de respaldo cuando no hay corpus que leer (la cuenta
 * de prueba): los de Alejandro en su TrainingPeaks, semana del 26-oct-2026, en
 * su notación de líneas. No van en la prueba ciega 19→26-oct (serían la respuesta).
 */
export const EJEMPLOS_DE_SU_VARIACION: readonly string[] = [
  `6x100/10" AL Z1\n3x200/20" 100X-100C3C5\n8x75/10" 25 Pn estilos - 50 Z1\n6x100/15" 50PROG 1-3 / 50Z1\n200 Z1`,
  `4x150/15" 50Z1-25BZ\n8x50/10" 25PMD-25prog\n4x150/15" AL VML\n8x25/10" Prog 1-4\n4x150/15" 25 sensaciones - 25 Z1\n8x50/10" 25X-25Z1`,
  `2x200/20" pa tubo\n2x\n4x25/20" AL OND SUB\n2x100/10" VML\n200/20" resp c3/c5\n6x50/10" 1Z1-1PROG\n-----\n200Z1`,
  `2x400/20" 100Z1-100 (puños-ok-manos-prog)-100Z1-100RESC C3-C5\n2x200/15" AL 75Z1-25PROG\n2x100/15" 5CL PROG - 5CLZ1\n200 TUBO pa\n200Z1`,
];

/** El nado del hueco a cada nivel, en su notación: a SUS metros reales (los de referencia × su peso), bloque a bloque (`nadoPorNivel`). */
async function nivelesEnSuNotacion(supabase: Db, coord: CoordenadaDeCelda, nivel: number, texto: string): Promise<NivelDeAlternativa[]> {
  const celda = await leerCeldaDerivable(supabase, coord);
  const pesos = celda.ok ? pesosDeNivel(contextoDeCelda(celda.data), "m") : new Map<number, number>();
  return nadoPorNivel(texto, { nivel, pesos, zona: coord.zone_code, tolerancia: TOLERANCIA_POR_NIVEL });
}

/* ========================================================================== */
/* Lo que le toca a cada nivel                                                  */
/* ========================================================================== */

/**
 * Lo que le toca a cada nivel con un texto generado (sin escribir): la cadena
 * de los diez niveles (`nivelesDeLaPropuesta`, la de «Pide un entreno»); donde
 * no lo baja (una sesión entera con técnica, no solo una principal), la sesión
 * escalada por el peso de ese nivel en su celda (`escalarAlNivel`).
 */
async function nivelesDeLoGenerado(
  supabase: Db,
  coord: CoordenadaDeCelda,
  nivel: number,
  texto: string,
  sesionEntera: boolean,
): Promise<NivelDeAlternativa[]> {
  // Una sesión entera (calentamiento, técnica, resto) no la baja la cadena, que
  // es de principales: solo se escala.
  const [cadena, celda] = await Promise.all([
    sesionEntera ? Promise.resolve({ ok: false as const, error: "" }) : nivelesDeLaPropuesta(supabase, coord, nivel, texto),
    leerCeldaDerivable(supabase, coord),
  ]);
  const pesos = celda.ok ? pesosDeNivel(contextoDeCelda(celda.data), "m") : new Map<number, number>();
  const porNivel = new Map((cadena.ok ? cadena.data : []).map((n) => [n.nivel, n.texto] as const));
  const out: NivelDeAlternativa[] = [];
  for (let n = 1; n <= 10; n++) {
    if (n === nivel) {
      out.push({ nivel: n, texto });
      continue;
    }
    const pr = pesos.get(nivel);
    const pn = pesos.get(n);
    // A sus metros REALES (los de referencia × su peso): con los granos, un factor
    // pequeño se quedaba en nada (N9 +2 % donde su celda pide +7 %).
    const metros = metrosDelTexto(texto);
    const escalado = pr && pn ? ((metros > 0 ? (escalarAMetros(texto, (metros * pn) / pr, TOLERANCIA_POR_NIVEL) ?? escalarLoMasCerca(texto, (metros * pn) / pr)) : null) ?? escalarAlNivel(texto, pn / pr)) : null;
    out.push({ nivel: n, texto: porNivel.get(n) ?? escalado });
  }
  return out;
}

/** El peldaño de la misma posición de la escalera en cada nivel (la regla de `resolverHueco`). */
async function nivelesDeLaBiblioteca(supabase: Db, workoutIds: readonly number[]): Promise<Map<number, NivelDeAlternativa[]>> {
  const out = new Map<number, NivelDeAlternativa[]>();
  if (workoutIds.length === 0) return out;
  const [index, t] = await Promise.all([
    cargarIndiceDelCatalogo(supabase as unknown as SupabaseLike),
    cargarTraducciones(supabase as unknown as SupabaseLike),
  ]);
  const porNivel = new Map<number, Array<{ nivel: number; workoutId: number | null }>>();
  const ids: number[] = [];
  for (const id of workoutIds) {
    const c = coordenadaDeEntreno(index, id, t);
    const filas: Array<{ nivel: number; workoutId: number | null }> = [];
    for (let n = 1; n <= 10; n++) {
      const levelId = t.levelIdByN.get(n);
      const esc = c?.familyId && c.peldano != null && levelId != null ? escaleraDe(index, c.familyId, levelId) : [];
      const w = esc.length > 0 ? esc[Math.min(c!.peldano!, esc.length) - 1]!.workoutId : null;
      filas.push({ nivel: n, workoutId: w });
      if (w != null) ids.push(w);
    }
    porNivel.set(id, filas);
  }
  const fichas = await fichasDeEntrenos(supabase as unknown as SupabaseLike, ids);
  for (const [id, filas] of porNivel) {
    out.set(
      id,
      filas.map((f) => ({ nivel: f.nivel, texto: f.workoutId != null ? (fichas.get(f.workoutId)?.titulo ?? null) : null })),
    );
  }
  return out;
}

/* ========================================================================== */
/* Proponer                                                                     */
/* ========================================================================== */

/** Las alternativas de su biblioteca y de las formas de swim-pro (gratis, sin IA); en carrera y bici, las de su repertorio. */
export async function alternativasDelHueco(supabase: Db, grupoId: string, huecoId: string): Promise<Resultado<AlternativasDelHueco>> {
  const { data: d } = await supabase.from("group_plan_slots").select("discipline").eq("id", huecoId).maybeSingle();
  if (d && (d.discipline === "carrera" || d.discipline === "ciclismo")) return alternativasDeSeries(supabase, grupoId, huecoId);
  const ctx = await leerContextoDelNado(supabase, grupoId, huecoId);
  if (!ctx.ok) return ctx;
  const c = ctx.data;
  const { funcion } = c;

  // 1 · Su biblioteca: los peldaños de esa zona en su nivel (los candidatos de
  // «Pide un entreno»), con lo innegociable. No su orden de «lo encontró»: ese
  // exige que la principal y su marco quepan en los metros con un largo de
  // margen, y casi nada de lo suyo cabe así en una sesión entera de TP.
  const pedido = leerPedido(`natación ${funcion.zona}${funcion.metros ? ` ${Math.round(funcion.metros)} m` : ""}`, {
    disciplina: "natacion",
    zona: funcion.zona,
  });
  const palancas = palancasDe(c.texto);
  const tecnico = palancas.size > 0;
  // Si su única palanca es el material («5x400/20" Z2 BR PA»), una forma con SU material es de su función.
  const soloMaterial = !c.sesionEntera && palancas.size === 1 && palancas.has("material");
  const b = await leerCandidatos(supabase, pedido, c.nivel);
  const objetivo = b.ok ? objetivoDelPedido(pedido, b.data.porObjetivo, null) : c.objetivo;
  const deLaBiblioteca = (b.ok ? b.data.candidatos : [])
    .filter(
      (e) =>
        e.workout_id != null &&
        !e.bajadoDe &&
        e.nivel === c.nivel &&
        // Si la suya usa palancas (técnica, material, estilos), un continuo liso es otra función.
        (!tecnico || palancasDe(e.texto).size > 0) &&
        respetaSuSesion(e.texto, c.texto).motivo !== "densidad" &&
        (c.sesionEntera ? encajaComoPrincipal(e.texto, funcion) : mismaFuncion(e.texto, funcion).ok),
    )
    .sort((x, y) => Number(esDelEntrenador(y.source)) - Number(esDelEntrenador(x.source)) || (x.variation_index ?? 0) - (y.variation_index ?? 0))
    .slice(0, DE_LA_BIBLIOTECA_MAXIMAS + 2);

  // 2 · SU repertorio: sus nados de la MISMA función (misma zona de más metros,
  // metros −5/+15 %, nada por encima de lo suyo, con palancas si el suyo las
  // usa: `formasNuevas`), en su notación y gratis. Lo que hizo ese día antes, detrás.
  const usadas = textosUsados(c.usos).map(moldeDelTexto);
  const deSuRepertorio = formasNuevas({
    actual: { texto: c.texto, disciplina: "natacion", distanciaM: funcion.metros },
    repertorio: c.repertorio,
    usadas,
  })
    .filter((x) => mismaFuncionEnSuNotacion(x.texto, funcion))
    // En suave, Z1 es la sesión y Z2 nunca: fuera los suyos que escriben Z2 o más (pregunta para él: ¿los usa en días suaves?).
    .filter((x) => funcion.zona !== "Z1" || (zonaMasAltaEscrita(x.texto) ?? "Z1") === "Z1")
    // A los metros del hueco cambiando repeticiones: la banda de `formasNuevas` usa
    // los metros planificados de TP, que no siempre son los que suma el texto.
    .flatMap((x) => {
      if (!funcion.metros) return [x];
      const a = aSusMetros(x.texto, funcion.metros);
      return a.dentro ? [{ ...x, texto: a.texto }] : [];
    });

  // 3 · Las formas de swim-pro, evitando lo que ya hay y lo nadado ese día. Solo
  // si el original NO usa palancas (técnica, material, estilos, contraste): una
  // forma de crol continuo en lugar de su sesión de técnica es OTRA función
  // (el juez, 25-oct: «un rodaje aeróbico, no la sesión técnica del lunes»).
  const formas =
    tecnico && !soloMaterial
      ? []
      : formasConSuDensidad({
        funcion,
        nivel: c.nivel,
        objetivo,
        original: c.texto,
        evitar: [c.texto, ...deLaBiblioteca.map((e) => e.texto), ...textosUsados(c.usos)],
        sesionEntera: c.sesionEntera,
        // Su principal se conserva (volumen en zona y descanso: su densidad); el calentamiento, de un nado suyo de esa zona.
        suyos: c.repertorio.filter((x) => x.disciplina === "natacion" && x.funcion.zona === funcion.zona).map((x) => x.texto),
        vecinos: c.repertorio.filter((x) => x.disciplina === "natacion" && x.funcion.zona === zonaDeTrabajoVecina(funcion.zona)).map((x) => x.texto),
        semilla: c.huecoId.charCodeAt(0),
        material: soloMaterial ? materialDeSuNado(c.texto) : null,
      });

  const coord: CoordenadaDeCelda = { discipline_code: "natacion", zone_code: funcion.zona, objective_code: objetivo };
  const [nivBib, nivRep, nivFormas] = await Promise.all([
    nivelesDeLaBiblioteca(supabase, deLaBiblioteca.map((e) => e.workout_id!)),
    Promise.all(deSuRepertorio.map((x) => nivelesEnSuNotacion(supabase, coord, c.nivel, x.texto))),
    Promise.all(formas.map((f) => nivelesDeLoGenerado(supabase, coord, c.nivel, f.texto, c.sesionEntera))),
  ]);

  const alternativas = componerAlternativas({
    actual: { workoutId: c.workoutId, texto: c.texto },
    candidatas: [
      ...deLaBiblioteca.slice(0, DE_LA_BIBLIOTECA_MAXIMAS).map((e) => ({
        clave: `b:${e.workout_id}`,
        origen: "biblioteca" as const,
        texto: e.texto,
        zona: funcion.zona,
        metros: mismaFuncion(e.texto, { zona: funcion.zona, metros: null }).metros,
        workoutId: e.workout_id,
        niveles: nivBib.get(e.workout_id!) ?? [],
      })),
      ...deSuRepertorio.map((x, i) => {
        const m = medirEnSuNotacion(x.texto, funcion.zona);
        const fuera = palabrasFueraDeSuGlosario(x.texto);
        return {
          clave: `r:${x.clave}`,
          origen: "repertorio" as const,
          texto: x.texto,
          zona: funcion.zona,
          // Lo que el lector no mide entero no se cuenta en metros.
          metros: fuera.length > 0 && m.sinMedir.length > 0 ? null : m.metros,
          workoutId: null,
          niveles: nivRep[i] ?? [],
          ...(fuera.length > 0 ? { fueraDeGlosario: fuera } : {}),
        };
      }),
      ...formas.map((f, i) => ({
        clave: `f:${f.formId}`,
        origen: "forma" as const,
        texto: f.texto,
        zona: funcion.zona,
        metros: f.metros,
        workoutId: null,
        niveles: nivFormas[i] ?? [],
      })),
    ],
    usos: c.usos,
  });
  return { ok: true, data: { funcion, objetivo, nivel: c.nivel, miembros: c.miembros, alternativas } };
}

/**
 * Las alternativas de una SERIE de carrera o bici: las formas de SU repertorio
 * de TP con la misma función (`formasNuevas`), sin las que ya hizo ese día en
 * las semanas de antes. Todas gratis, sin IA.
 */
export async function alternativasDeSeries(supabase: Db, grupoId: string, huecoId: string): Promise<Resultado<AlternativasDelHueco>> {
  const { data: fila, error } = await supabase
    .from("group_plan_slots")
    .select("id, periodization_id, day_of_week, discipline, zone, workout_id, titulo, nivel_ref, borrado_en, distancia_pedida_m, microcycles ( week_start )")
    .eq("id", huecoId)
    .maybeSingle();
  if (error || !fila) return { ok: false, error: "No he podido leer el hueco." };
  const h = fila as FilaDelHueco & { microcycles?: unknown };
  if (h.borrado_en) return { ok: false, error: "Ese hueco ya no está." };
  const lunes = semanaDe(h.microcycles);
  if (!lunes) return { ok: false, error: "No encuentro la semana del hueco." };
  let texto = h.titulo ?? "";
  if (h.workout_id != null) {
    const { data: w } = await supabase.from("workouts").select("description").eq("id", h.workout_id).maybeSingle();
    texto = w?.description ?? texto;
  }
  const funcion = funcionDeLaSerie(texto, h.discipline);
  if (!funcion) return { ok: false, error: "Las alternativas son para las series: este es un rodaje." };
  const [niveles, planRes, repertorio] = await Promise.all([
    leerNivelesDelHueco(supabase as unknown as SupabaseLike, grupoId, null),
    supabase
      .from("group_plan_slots")
      .select("titulo, day_of_week, discipline, microcycles ( week_start )")
      .eq("periodization_id", h.periodization_id)
      .eq("discipline", h.discipline)
      .eq("day_of_week", h.day_of_week)
      .is("borrado_en", null),
    repertorioDelGrupo(supabase as unknown as SupabaseLike, grupoId, new Set([h.discipline]), lunes),
  ]);
  if (!niveles.ok) return niveles;
  // Lo que hizo ese día en las semanas de antes va detrás.
  const usadas = ((planRes.data ?? []) as Array<{ titulo: string | null; microcycles?: unknown }>)
    .filter((x) => x.titulo && (semanaDe(x.microcycles) ?? "") < lunes)
    .map((x) => moldeDelTexto(x.titulo!));
  const libre = partirLibre(texto);
  const nuevas = formasNuevas({ actual: { texto: libre.cuerpo, disciplina: h.discipline }, repertorio, usadas }).filter(
    (a) => libre.volver(a.texto).length <= TITULO_MAXIMO,
  );
  const nivelesDelGrupo = niveles.data.miembros.flatMap((m) => (m.niveles[h.discipline] != null ? [m.niveles[h.discipline]!] : []));
  return {
    ok: true,
    data: {
      funcion: { zona: funcion.zona, metros: null },
      objetivo: OBJETIVO_POR_DEFECTO,
      nivel: h.nivel_ref ?? nivelDeReferencia(nivelesDelGrupo),
      miembros: niveles.data.miembros,
      alternativas: nuevas.map((a) => ({
        clave: a.clave,
        origen: "repertorio" as const,
        texto: libre.volver(a.texto),
        zona: a.funcion.zona,
        metros: a.distanciaM,
        workoutId: null,
        usadaHace: null,
        niveles: [],
        duracionS: a.duracionS,
        distanciaM: a.distanciaM,
      })),
    },
  };
}

/**
 * Una alternativa más, de swim-pro con IA, ESCRITA EN SU NOTACIÓN
 * (`escribirNadoEnSuNotacion`) con sus nados de la misma función como ejemplos,
 * y COMPROBADA en código (`comprobarEnSuNotacion`). Lo que tiene arreglo en
 * código se repara (`repararEnSuNotacion`); si no pasa, UN reintento
 * diciéndole qué falló. De pago: devuelve lo que costó.
 */
export async function proponerConSwimPro(
  supabase: Db,
  grupoId: string,
  huecoId: string,
  excluir: readonly string[],
  deps: { escribir?: typeof escribirNadoEnSuNotacion } = {},
): Promise<Resultado<Alternativa>> {
  const ctx = await leerContextoDelNado(supabase, grupoId, huecoId);
  if (!ctx.ok) return ctx;
  const c = ctx.data;
  if (!c.funcion.metros) return { ok: false, error: "Di los metros del nado en el hueco: swim-pro los necesita." };
  const r = await escribirYComprobar(supabase, {
    funcion: { zona: c.funcion.zona, metros: c.funcion.metros },
    nivel: c.nivel,
    original: c.texto,
    ejemplos: ejemplosDeSuFuncion(c),
    evitar: [...excluir, ...textosUsados(c.usos)],
    foco: c.tecnicaDelGrupo?.carencias ?? [],
    escribir: deps.escribir,
  });
  if (!r.ok) return r;
  const coord: CoordenadaDeCelda = { discipline_code: "natacion", zone_code: c.funcion.zona, objective_code: c.objetivo };
  const [alt] = componerAlternativas({
    actual: { workoutId: c.workoutId, texto: c.texto },
    candidatas: [
      {
        clave: `s:${Date.now()}`,
        origen: "swim-pro",
        texto: r.data.texto,
        zona: c.funcion.zona,
        metros: medirEnSuNotacion(r.data.texto, c.funcion.zona).metros,
        workoutId: null,
        niveles: await nivelesEnSuNotacion(supabase, coord, c.nivel, r.data.texto),
        costeUsd: r.data.costeUsd,
      },
    ],
    usos: c.usos,
  });
  if (!alt) return { ok: false, error: "swim-pro ha propuesto lo mismo que ya tiene el hueco." };
  // Retroalimentación (fase 1): lo propuesto y con qué se pidió (sin nombres
  // ni salud: el nado del hueco, su función, el nivel y el foco). Nunca lanza.
  const decisionId = await registrarPropuesta(supabase, {
    punto: "alternativa_hueco",
    tarea: "swim_session",
    modelo: idDelModeloDe("swim_session"),
    grupo_id: grupoId,
    disciplina: "natacion",
    entrada: {
      hueco_id: huecoId,
      original: c.texto,
      zona: c.funcion.zona,
      metros: c.funcion.metros,
      nivel: c.nivel,
      objetivo: c.objetivo,
      foco: c.tecnicaDelGrupo?.carencias ?? [],
      evitar: excluir.length,
    },
    propuesto: { entrenos: [{ texto: alt.texto, disciplina: "natacion", zona: alt.zona }] },
  });
  return { ok: true, data: { ...alt, decisionId } };
}

/**
 * ⚠️ PARÁMETRO — cuántos ejercicios del foco del grupo se le sugieren a swim-pro
 * (de su repertorio por carencia, en su escritura).
 */
export const EJERCICIOS_DEL_FOCO_PARA_SWIM_PRO = 4;

/**
 * El hilo de la sesión para swim-pro: el foco técnico del grupo ese día (sus
 * carencias y ejercicios de SU repertorio para ellas, en su escritura); sin
 * foco, null (swim-pro sigue el de su original). La semilla es el original:
 * el mismo hueco, los mismos ejercicios sugeridos. PURA.
 */
export function focoParaSwimPro(carencias: readonly SwimCarenciaCode[], semilla: string): PedidoEnSuNotacion["foco"] {
  if (carencias.length === 0) return null;
  const ejercicios = ejerciciosParaLasCarencias(carencias, semilla, EJERCICIOS_DEL_FOCO_PARA_SWIM_PRO + 2)
    .map((e) => e.escritura.replace(/^TEC\s+(?=\S)/, ""))
    .filter((e) => e !== "TEC" && !/C7/.test(e))
    .slice(0, EJERCICIOS_DEL_FOCO_PARA_SWIM_PRO);
  return { carencias: carencias.map((c) => SWIM_CARENCIAS[c].label.toLowerCase()), ejercicios };
}

/**
 * El ciclo de swim-pro en su notación, sin BD de por medio más que el coste:
 * escribe, se comprueba, se repara en código lo que tiene arreglo
 * (`repararEnSuNotacion`), y un reintento con el motivo. Lo usan `proponerConSwimPro` y la prueba ciega
 * (`scripts/eval/alternativas-nado-prueba-ciega.ts`).
 */
export async function escribirYComprobar(
  supabase: Db,
  p: {
    funcion: { zona: string; metros: number };
    nivel: number;
    original: string;
    ejemplos: readonly string[];
    evitar: readonly string[];
    /** El foco técnico del grupo ese día: el hilo de la sesión (vacío = el de su original). */
    foco?: readonly SwimCarenciaCode[];
    escribir?: typeof escribirNadoEnSuNotacion;
  },
): Promise<Resultado<{ texto: string; costeUsd: number; intentos: number; rechazos: string[]; objetivo: string | null; arreglos: string[] }>> {
  const foco = focoParaSwimPro(p.foco ?? [], p.original);
  const rango: RangoDeSusNados = rangoDeSusNados(p.ejemplos);
  const suyo = medirEnSuNotacion(p.original, p.funcion.zona);
  let fallo: string | null = null;
  let costeUsd = 0;
  let objetivo: string | null = null;
  const rechazos: string[] = [];
  const arreglos: string[] = [];
  for (let intento = 1; intento <= INTENTOS_DE_SWIM_PRO; intento++) {
    let texto: string;
    try {
      const e = await (p.escribir ?? escribirNadoEnSuNotacion)(
        supabase,
        {
          zona: p.funcion.zona,
          metros: p.funcion.metros,
          nivel: p.nivel,
          original: p.original,
          ejemplos: p.ejemplos,
          piezas: piezasDe(p.original),
          metrosConMaterial: suyo.metrosConMaterial,
          rango,
          enZona:
            p.funcion.zona === "Z1"
              ? null
              : {
                  metros: metrosEnLaZona(p.original, p.funcion.zona),
                  descansos: descansosEnLaZona(p.original, p.funcion.zona),
                  trozoMaximo: trozoMaximoEnLaZona(p.original, p.funcion.zona),
                },
          evitar: [p.original, ...p.evitar].slice(0, 12),
          foco,
          fallo,
        },
        { usageTool: HERRAMIENTA_DE_COSTE, timeoutMs: SWIM_PRO_TIMEOUT_MS },
      );
      costeUsd += e.costeUsd ?? 0;
      // Lo que no dice zona en el calentamiento de un nado de trabajo es Z1 (juicio del 26-oct: «350 TUBO PULL»).
      texto = conZonaEnElCalentamiento(e.texto, p.funcion.zona);
      objetivo = e.objetivo ?? null;
    } catch (err) {
      console.error("[alternativas] swim-pro", err);
      if (intento < INTENTOS_DE_SWIM_PRO) continue;
      return { ok: false, error: "swim-pro no ha podido proponer ahora. Prueba otra vez." };
    }
    const ctx = { funcion: p.funcion, original: p.original, rango, nivel: p.nivel, dosisEnZonaM: mainVolumeForLevel(p.nivel, p.funcion.zona) };
    let motivos = comprobarEnSuNotacion(texto, ctx);
    // Lo que tiene arreglo en código se arregla sin otra llamada (vuelta 5 del
    // bucle: bloques de más, pre-serie, relleno, sueltos y metros —en el marco,
    // sin tocar su principal—). Se queda solo si así PASA: si no, el reintento
    // lleva los motivos de lo que escribió el modelo, no los del arreglo.
    if (motivos.length > 0) {
      const r = repararEnSuNotacion(texto, ctx);
      if (r.arreglos.length > 0 && comprobarEnSuNotacion(r.texto, ctx).length === 0) {
        texto = r.texto;
        motivos = [];
        arreglos.push(...r.arreglos);
      }
    }
    if (motivos.length === 0) return { ok: true, data: { texto, costeUsd, intentos: intento, rechazos, objetivo, arreglos } };
    fallo = motivos.join("; ");
    // Mejoras IA (14-dic-2026): con la suma mal, el reintento lleva CÓMO la cuenta el
    // lector, línea a línea, y cuánto falta o sobra (antes solo «suma 2.900 m y son 3.100»).
    if (motivos.some((m) => m.startsWith("suma "))) fallo += `. Así lo cuento yo: ${desgloseDeMetros(texto, p.funcion.metros)}`;
    rechazos.push(fallo);
    console.warn("[alternativas] swim-pro fuera de su sesión", { intento, fallo, texto });
  }
  return {
    ok: false,
    error: `swim-pro no ha dado una de la función del hueco (${p.funcion.zona}, ${Math.round(p.funcion.metros)} m): ${fallo}. No la enseño (${costeUsd.toFixed(3)} $).`,
  };
}

/* ========================================================================== */
/* Elegir y deshacer                                                            */
/* ========================================================================== */

/** Lo que hace falta para deshacer una elección. */
export interface DeshacerAlternativa {
  huecoId: string;
  /** El hueco como estaba (con lo planificado, si una forma de TP lo cambió). */
  antes: {
    workoutId: number | null;
    titulo: string | null;
    fijado: boolean;
    zona: string | null;
    duracionPedidaS?: number | null;
    distanciaPedidaM?: number | null;
  };
  /** Las colgadas escritas (raíz la primera). */
  escritas: number[];
}

/** Escribe una colgada medida en el bloque `blockId`. */
async function colgar(supabase: Db, blockId: number, padre: number, texto: string, zona: string): Promise<Resultado<number>> {
  const p = parseWorkoutDescription(texto, "natacion");
  if (!p.structure) return { ok: false, error: `No sé leer «${texto}».` };
  const { data, error } = await supabase
    .from("workouts")
    .insert({
      block_id: blockId,
      variation_index: null,
      parent_workout_id: padre,
      source: "machine_generated",
      description: texto,
      structure: p.structure as unknown as Json,
      structure_status: p.status === "parsed" ? "parsed" : "partial",
      ...computeWorkoutHardnessPatch(p.structure, { cellZone: zona }),
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[alternativas] colgar", { blockId, padre, code: error?.code, message: error?.message });
    return {
      ok: false,
      error:
        error?.code === "42501"
          ? "Esta cuenta no puede escribir en la biblioteca: solo puedes poner alternativas de tu biblioteca."
          : "No he podido guardar la alternativa en tu biblioteca.",
    };
  }
  return { ok: true, data: data.id };
}

/**
 * Pone la alternativa elegida en el hueco. De su biblioteca: ese peldaño. Generada:
 * colgadas en la celda (la del nivel de referencia del primer peldaño de su nivel;
 * las otras, de ella) y el hueco apunta a la de referencia.
 */
export async function elegirAlternativa(
  supabase: Db,
  grupoId: string,
  huecoId: string,
  alt: {
    origen: Alternativa["origen"];
    workoutId: number | null;
    texto: string;
    niveles: readonly NivelDeAlternativa[];
    duracionS?: number | null;
    distanciaM?: number | null;
  },
): Promise<Resultado<DeshacerAlternativa>> {
  const { data: fila, error } = await supabase
    .from("group_plan_slots")
    .select("workout_id, titulo, fijado, zone, discipline")
    .eq("id", huecoId)
    .maybeSingle();
  if (error || !fila) return { ok: false, error: "No he podido leer el hueco." };
  const antes = { workoutId: fila.workout_id, titulo: fila.titulo, fijado: fila.fijado, zona: fila.zone };
  const lo = supabase as unknown as SupabaseLike;

  // En carrera y bici, una forma de su repertorio es el mismo texto para todos; en
  // natación, su nado del repertorio se reparte por nivel como lo generado (abajo).
  if (alt.origen === "repertorio" && fila.discipline !== "natacion") {
    // Su forma de TP: el mismo texto para todos, con lo planificado de TP.
    if (alt.texto.length > TITULO_MAXIMO) return { ok: false, error: "Ese texto no cabe en el hueco." };
    const { data: med } = await supabase.from("group_plan_slots").select("duracion_pedida_s, distancia_pedida_m").eq("id", huecoId).maybeSingle();
    const conMedida = {
      ...antes,
      duracionPedidaS: med?.duracion_pedida_s ?? null,
      distanciaPedidaM: med?.distancia_pedida_m != null ? Number(med.distancia_pedida_m) : null,
    };
    const r = await cambiarHueco(lo, huecoId, {
      sinEntreno: true,
      titulo: alt.texto,
      ...(alt.duracionS !== undefined ? { duracionPedidaS: alt.duracionS } : {}),
      ...(alt.distanciaM !== undefined ? { distanciaPedidaM: alt.distanciaM } : {}),
    });
    if (!r.ok) return r;
    return { ok: true, data: { huecoId, antes: conMedida, escritas: [] } };
  }

  if (alt.origen === "biblioteca") {
    if (alt.workoutId == null) return { ok: false, error: "Falta el entreno." };
    const r = await cambiarHueco(lo, huecoId, { workoutId: alt.workoutId, fijado: false });
    if (!r.ok) return r;
    return { ok: true, data: { huecoId, antes, escritas: [] } };
  }

  const ctx = await leerContextoDelNado(supabase, grupoId, huecoId);
  if (!ctx.ok) return ctx;
  const c = ctx.data;
  // Lo de su notación (su repertorio, swim-pro) se mide línea a línea; las formas, con el lector de siempre.
  const deSuNotacion = alt.origen === "repertorio" || alt.origen === "swim-pro";
  const valeLaFuncion = deSuNotacion
    ? mismaFuncionEnSuNotacion(alt.texto, c.funcion) &&
      (!c.funcion.metros || Math.abs(medirEnSuNotacion(alt.texto, c.funcion.zona).metros - c.funcion.metros) / c.funcion.metros <= 0.15)
    : mismaFuncion(alt.texto, c.funcion).ok;
  if (!valeLaFuncion) return { ok: false, error: "Esa alternativa no es de la misma función que el hueco." };
  const colgadas = await colgarAlternativa(
    supabase,
    { discipline_code: "natacion", zone_code: c.funcion.zona, objective_code: c.objetivo },
    c.nivel,
    alt.texto,
    alt.niveles,
  );
  if (!colgadas.ok) return colgadas;
  const escritas = colgadas.data;
  const r = await cambiarHueco(lo, huecoId, { workoutId: escritas[0]!, fijado: false });
  if (!r.ok) {
    await borrarColgadas(supabase, escritas);
    return r;
  }
  return { ok: true, data: { huecoId, antes, escritas } };
}

/** Borra lo que escribió una elección: solo colgadas de máquina, nunca un peldaño suyo. */
async function borrarColgadas(supabase: Db, ids: readonly number[]) {
  return supabase.from("workouts").delete().in("id", [...ids].reverse()).is("variation_index", null).eq("source", "machine_generated");
}

/**
 * Escribe una alternativa generada como COLGADAS de la celda `coord`: la del
 * nivel `nivel` cuelga del primer peldaño de ese nivel y la de cada otro nivel
 * con texto, de ella. Todo o nada. Devuelve los ids, la raíz la primera.
 */
export async function colgarAlternativa(
  supabase: Db,
  coord: CoordenadaDeCelda,
  nivel: number,
  texto: string,
  niveles: readonly NivelDeAlternativa[],
): Promise<Resultado<number[]>> {
  const celda = await leerCeldaDerivable(supabase, coord);
  if (!celda.ok) return celda;
  const bloqueDe = new Map(celda.data.niveles.map((n) => [n.nivel, n.block_id] as const));
  const primerPeldano = (n: number) =>
    celda.data.peldanos.filter((p) => p.nivel === n).sort((a, b) => a.variation_index - b.variation_index)[0]?.workout_id ?? null;

  const escritas: number[] = [];
  const fallar = async (e: string): Promise<Resultado<number[]>> => {
    if (escritas.length > 0) await borrarColgadas(supabase, escritas);
    return { ok: false, error: e };
  };
  const bloqueRef = bloqueDe.get(nivel);
  const padre = primerPeldano(nivel);
  if (bloqueRef == null || padre == null) return { ok: false, error: `Tu celda de ${coord.zone_code} no tiene N${nivel} donde colgarla.` };
  const raiz = await colgar(supabase, bloqueRef, padre, texto, coord.zone_code);
  if (!raiz.ok) return fallar(raiz.error);
  escritas.push(raiz.data);
  for (const n of niveles) {
    if (n.nivel === nivel || !n.texto) continue;
    const bloque = bloqueDe.get(n.nivel);
    if (bloque == null) continue;
    const r = await colgar(supabase, bloque, raiz.data, n.texto, coord.zone_code);
    if (!r.ok) return fallar(r.error);
    escritas.push(r.data);
  }
  return { ok: true, data: escritas };
}

/** Devuelve el hueco a como estaba y borra las colgadas que escribió la elección. */
export async function deshacerAlternativa(supabase: Db, d: DeshacerAlternativa): Promise<Resultado<null>> {
  const lo = supabase as unknown as SupabaseLike;
  const r =
    d.antes.workoutId != null
      ? await cambiarHueco(lo, d.huecoId, { workoutId: d.antes.workoutId, fijado: d.antes.fijado })
      : await cambiarHueco(lo, d.huecoId, {
          sinEntreno: true,
          titulo: d.antes.titulo ?? "Natación",
          ...(d.antes.duracionPedidaS !== undefined ? { duracionPedidaS: d.antes.duracionPedidaS } : {}),
          ...(d.antes.distanciaPedidaM !== undefined ? { distanciaPedidaM: d.antes.distanciaPedidaM } : {}),
        });
  if (!r.ok) return r;
  if (d.antes.workoutId == null) {
    // Un hueco de texto vuelve como estaba: su zona y fijado (sinEntreno los suelta).
    const { error } = await supabase.from("group_plan_slots").update({ fijado: d.antes.fijado, zone: d.antes.zona }).eq("id", d.huecoId);
    if (error) return { ok: false, error: "He devuelto el texto, pero no si iba fijado." };
  }
  if (d.escritas.length > 0) {
    const { error } = await borrarColgadas(supabase, d.escritas);
    if (error) return { ok: false, error: "He devuelto el hueco, pero no he podido borrar la alternativa de tu biblioteca." };
  }
  return { ok: true, data: null };
}
