/**
 * swim-pro-bucle.ts — UNA VUELTA del bucle de mejora de swim-pro (el generador
 * de sesiones de natación por IA). Lo que lee el juez y la rúbrica:
 * `docs/specs/swim-pro/referencias-y-rubrica.md`.
 *
 * Qué hace:
 *   1. Genera EN VIVO ~10 sesiones de nado por los dos caminos de la app, con
 *      una matriz FIJA de contextos (zona × nivel × metros × piscina, objetivo
 *      de triatlón):
 *        · «Pide un entreno» / copiloto → `generateSwimSession` (lib/ai/swim-generator.ts),
 *          con los mismos parámetros que arma `lib/ai/swim-tools.ts`;
 *        · «Otra con swim-pro» de las Alternativas del plan del grupo →
 *          `escribirYComprobar` (lib/grupos/alternativas-del-hueco-queries.ts),
 *          con el contexto que arma `proponerConSwimPro` (su repertorio del
 *          grupo Adarraga, `ejemplosDeSuFuncion`, el foco técnico del grupo).
 *   2. Saca 5 sesiones REALES del entrenador (`corpus_sesiones`, lo que él
 *      planificó en TP; se descartan las que escribió el atleta, que se
 *      reconocen por su vocabulario: aer1-3, vr, sv, ps, «c/1'35», «GRUPO»).
 *      Son las MISMAS en todas las vueltas (las de la vuelta 1), para comparar.
 *   2b. Las tres fuentes salen en UN formato (`swim-pro-bucle-formato.ts`): una
 *      línea por bloque en su notación, sin « + » ni la prosa del generador, para
 *      que el juez no distinga el origen por la forma; y las suyas con los metros
 *      que SUMAN, no `distancia_planificada_m` si no cuadra.
 *   3. Las baraja con una semilla = número de vuelta (reproducible), les da
 *      ids opacos S01…S15 y escribe:
 *        · `scripts/eval/_bucle/ronda-<vuelta>.json`  — lo CIEGO: {id, contexto, texto};
 *        · `scripts/eval/_bucle/clave-<vuelta>.json`  — la clave (id → origen, ruta) y los fallos.
 *
 * SOLO LECTURA en la BD: el cliente va envuelto (`soloLectura`) y cualquier
 * insert/update/upsert/delete —p. ej. la fila de coste de `ai_usage`— se
 * descarta con un error que el registrador de coste ya sabe tragar.
 * No duplica lógica de lib/: llama a las mismas funciones que la app.
 *
 * Uso:
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/swim-pro-bucle.ts --vuelta=N
 * (`import "server-only"` y `@/lib/supabase/server` los resuelve el stub
 * `shims/server-only-stub.cjs`, que se importa el primero; también vale con
 * NODE_OPTIONS=--require=./scripts/eval/shims/server-only-stub.cjs).
 * Opciones: --sin-ia (solo las reales y el barajado, para probar el arnés).
 *   --solo-alternativas[=N] (mejoras IA, 14-dic): solo «Otra con swim-pro», N
 *   pasadas de las 4 (def. 1); cuenta cuántas pasan sus reglas, intentos,
 *   latencia y coste, y deja `_bucle/alternativas-<vuelta>.json` (no la ronda).
 */

import "./shims/server-only-stub.cjs";

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

// Igual que swim-quality-battery.ts: si solo hay clave del AI Gateway, el provider OpenAI apunta a él.
if (!process.env.OPENAI_API_KEY && process.env.AI_GATEWAY_API_KEY) {
  process.env.OPENAI_API_KEY = process.env.AI_GATEWAY_API_KEY;
  process.env.OPENAI_BASE_URL = "https://ai-gateway.vercel.sh/v1";
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { generateSwimSession, type SwimGenParams } from "@/lib/ai/swim-generator";
import { formasDeUnaTanda, volumenDeLaPrincipalParaLaSesion } from "@/lib/ai/swim/main-patterns";
import { enSuNotacionYa, estructuraEnSuFormato, suyaEnSuFormato } from "./swim-pro-bucle-formato";
import { funcionDelNado, principalDelTexto } from "@/lib/grupos/alternativas-del-hueco";
import { ejemplosDeSuFuncion, escribirYComprobar } from "@/lib/grupos/alternativas-del-hueco-queries";
import { repertorioDelGrupo } from "@/lib/grupos/forma-nueva-queries";
import { leerTecnicasDelGrupo } from "@/lib/grupos/tecnica-por-atleta-queries";
import type { SupabaseLike } from "@/lib/grupos/plan-del-grupo-queries";

type Db = SupabaseClient<Database>;

/* ─── Constantes del bucle ───────────────────────────────────────────────── */

const GRUPO_ADARRAGA = "660892d4-16d1-48dd-af1a-000258b2b284";
const PLAN_ADARRAGA = "a5832b89-4346-489d-bf33-c3caddb63a68";
/** La semana del plan del grupo de la que salen los originales de las Alternativas. */
const SEMANA_DEL_PLAN = "2026-10-26";
const NOTA_TRIATLON = "Triatleta, objetivo distancia olímpica (1.500 m en aguas abiertas).";
const OBJETIVO = "desarrollo_progresion";
const CONCURRENCIA = 4;
const SALIDA = path.resolve(process.cwd(), "scripts/eval/_bucle");

/* ─── Matriz fija de contextos ───────────────────────────────────────────── */

interface Contexto {
  zona: string;
  nivel: number;
  piscina: 25 | 50;
  metrosObjetivo: number;
}

/** «Pide un entreno» (generateSwimSession). */
const MATRIZ_GENERADOR: Contexto[] = [
  { zona: "Z1", nivel: 4, piscina: 25, metrosObjetivo: 2500 },
  { zona: "Z2", nivel: 6, piscina: 25, metrosObjetivo: 3000 },
  { zona: "Z3", nivel: 7, piscina: 25, metrosObjetivo: 3200 },
  { zona: "Z4", nivel: 8, piscina: 25, metrosObjetivo: 3500 },
  { zona: "Z6", nivel: 5, piscina: 25, metrosObjetivo: 2800 },
  { zona: "Z2", nivel: 9, piscina: 50, metrosObjetivo: 4000 },
];

/**
 * «Otra con swim-pro» (escribirYComprobar). El original es el nado del hueco:
 * en Z1/Z2, los del plan Adarraga de la semana del 26-oct (hueco por id); en
 * Z4/Z6, uno suyo del corpus de esa zona (no hay Z4/Z6 en el plan del grupo).
 */
const MATRIZ_ALTERNATIVAS: Array<Contexto & { hueco?: string }> = [
  { zona: "Z1", nivel: 7, piscina: 25, metrosObjetivo: 3200, hueco: "550e4229-fd47-4480-bde6-fe61e0e3b2a4" },
  { zona: "Z2", nivel: 7, piscina: 25, metrosObjetivo: 3100, hueco: "4ebcd1a9-2547-45ec-a077-c0c19aabf0ed" },
  { zona: "Z4", nivel: 6, piscina: 25, metrosObjetivo: 3500 },
  { zona: "Z6", nivel: 8, piscina: 25, metrosObjetivo: 3400 },
];

/** Las zonas de las 5 reales y el nivel con que se etiquetan (el del contexto generado de esa zona). */
const ZONAS_REALES: Array<{ zona: string; nivel: number }> = [
  { zona: "Z1", nivel: 4 },
  { zona: "Z2", nivel: 6 },
  { zona: "Z3", nivel: 7 },
  { zona: "Z4", nivel: 8 },
  { zona: "Z6", nivel: 5 },
];

/* ─── Utilidades ─────────────────────────────────────────────────────────── */

/** PRNG reproducible (mulberry32). */
function prng(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function barajar<T>(xs: readonly T[], semilla: number): T[] {
  const r = prng(semilla * 7919 + 17);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const normalizar = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

/** Lo que escribe el ATLETA en su TP (no él): vocabulario que él no usa nunca. */
const DEL_ATLETA = /\baer[123]\b|\bvr\b|\bsv\b|\bps\b|c\/\d'/i;

/**
 * Cliente de SOLO LECTURA: `from(t).insert/update/upsert/delete` devuelven un
 * error sin tocar la BD (el registrador de coste lo trata como «no registrado»).
 */
function soloLectura(sb: Db, bloqueadas: string[]): Db {
  const NEGADO = (op: string, tabla: string) => {
    bloqueadas.push(`${op} ${tabla}`);
    const r = { data: null, error: { message: `solo lectura (bucle): ${op} ${tabla}`, code: "BUCLE" } };
    const thenable: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko),
    };
    for (const m of ["select", "eq", "in", "single", "maybeSingle", "match", "is"]) thenable[m] = () => thenable;
    return thenable;
  };
  return new Proxy(sb, {
    get(target, prop, recv) {
      if (prop === "from") {
        return (tabla: string) => {
          const q = target.from(tabla as never);
          return new Proxy(q, {
            get(qt, p, qr) {
              if (p === "insert" || p === "update" || p === "upsert" || p === "delete") return () => NEGADO(String(p), tabla);
              const v = Reflect.get(qt, p, qr);
              return typeof v === "function" ? v.bind(qt) : v;
            },
          });
        };
      }
      const v = Reflect.get(target, prop, recv);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

async function enTandas<T, R>(xs: readonly T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (siguiente < xs.length) {
        const i = siguiente++;
        out[i] = await f(xs[i]!, i);
      }
    }),
  );
  return out;
}

/* ─── Lo suyo: sesiones reales del corpus ───────────────────────────────── */

interface Real {
  id: string;
  dia: string;
  zona: string;
  metros: number;
  titulo: string;
  texto: string;
}

/** Sus nados planificados (2.400-4.200 m, zona en el título), sin los del atleta, deduplicados, los más recientes primero. */
async function susNadosPorZona(sb: Db): Promise<Map<string, Real[]>> {
  const filas: Array<{ id: string; workout_day: string; titulo: string | null; descripcion: string | null; distancia_planificada_m: number | string | null }> = [];
  for (let d = 0; d < 20_000; d += 1000) {
    const { data, error } = await sb
      .from("corpus_sesiones")
      .select("id, workout_day, titulo, descripcion, distancia_planificada_m")
      .eq("tipo", "Swim")
      .gte("distancia_planificada_m", 2400)
      .lte("distancia_planificada_m", 4200)
      .order("workout_day", { ascending: false })
      .order("id", { ascending: true })
      .range(d, d + 999);
    if (error) throw new Error(`corpus_sesiones: ${error.message}`);
    filas.push(...((data ?? []) as typeof filas));
    if ((data ?? []).length < 1000) break;
  }
  const vistos = new Set<string>();
  const out = new Map<string, Real[]>();
  for (const f of filas) {
    const titulo = f.titulo ?? "";
    const texto = principalDelTexto(f.descripcion ?? "");
    if (texto.length < 40 || /grupo/i.test(titulo) || DEL_ATLETA.test(texto)) continue;
    const zona = titulo.match(/z([1-7])/i)?.[1];
    if (!zona) continue;
    const k = normalizar(texto);
    if (vistos.has(k)) continue;
    vistos.add(k);
    const lista = out.get(`Z${zona}`) ?? [];
    lista.push({ id: f.id, dia: f.workout_day, zona: `Z${zona}`, metros: Number(f.distancia_planificada_m), titulo, texto });
    out.set(`Z${zona}`, lista);
  }
  return out;
}

/* ─── Main ───────────────────────────────────────────────────────────────── */

interface Sesion {
  contexto: Contexto;
  texto: string;
  origen: "generada" | "borja";
  ruta: string;
  detalle?: Record<string, unknown>;
}

async function main() {
  const vuelta = Number(process.argv.find((a) => a.startsWith("--vuelta="))?.slice("--vuelta=".length));
  if (!Number.isInteger(vuelta) || vuelta < 1) throw new Error("Falta --vuelta=N (entero ≥ 1)");
  const sinIa = process.argv.includes("--sin-ia");
  const argAlt = process.argv.find((a) => a.startsWith("--solo-alternativas"));
  const pasadasAlt = argAlt ? Math.max(1, Number(argAlt.split("=")[1] ?? 1) || 1) : 0;
  mkdirSync(SALIDA, { recursive: true });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const bloqueadas: string[] = [];
  const sb = soloLectura(createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), bloqueadas);

  const fallos: string[] = [];
  const sesiones: Sesion[] = [];

  // 1. Las suyas por zona: las MISMAS en todas las vueltas (las de la vuelta 1), para comparar entre vueltas.
  //    La primera de la lista va a la ronda; la segunda es el original de las Alternativas Z4/Z6.
  const porZona = await susNadosPorZona(sb);
  const reales: Real[] = [];
  const originalesDelCorpus = new Map<string, Real>();
  for (const { zona } of ZONAS_REALES) {
    const lista = porZona.get(zona) ?? [];
    if (lista.length === 0) {
      fallos.push(`real ${zona}: no hay nados suyos de esa zona en el corpus (2.400-4.200 m)`);
      continue;
    }
    reales.push(lista[0]!);
    if (lista.length > 1) originalesDelCorpus.set(zona, lista[1]!);
  }
  const textosReales = new Set(reales.map((r) => normalizar(r.texto)));
  for (const r of reales) {
    const nivel = ZONAS_REALES.find((z) => z.zona === r.zona)!.nivel;
    // Su TP viene aplanado en una línea: una por bloque, y los metros los que SUMAN (no distancia_planificada_m si no cuadra).
    const f = suyaEnSuFormato(r.texto, r.metros);
    sesiones.push({
      contexto: { zona: r.zona, nivel, piscina: 25, metrosObjetivo: f.metros },
      texto: f.texto,
      origen: "borja",
      ruta: `corpus_sesiones:${r.id} (${r.dia}, título «${r.titulo}»)`,
      detalle: { textoOriginal: r.texto, distanciaPlanificada: r.metros, metrosQueSuman: f.metros, ...(f.cierre ? { cierre: f.cierre } : {}), ...(f.avisos.length ? { avisos: f.avisos } : {}) },
    });
  }

  if (!sinIa && !pasadasAlt) {
    // 2a. «Pide un entreno»: generateSwimSession con los parámetros de swim-tools.ts.
    // Como una semana de verdad: cada sesión evita la forma de principal de las
    // anteriores (`formasDeUnaTanda`, backlog P2 de la vuelta 2), aunque se
    // generen a la vez — la elección es determinista y se precalcula.
    const tanda = formasDeUnaTanda(
      MATRIZ_GENERADOR.map((c, i) => ({
        levelN: c.nivel,
        objective: OBJETIVO,
        zone: c.zona,
        poolLenM: c.piscina,
        targetVolumeM: volumenDeLaPrincipalParaLaSesion(c.metrosObjetivo, c.nivel, c.zona),
        seed: `bucle-${vuelta}-${i}`,
      })),
    );
    const generadas = await enTandas(MATRIZ_GENERADOR, CONCURRENCIA, async (c, i) => {
      const params: SwimGenParams = {
        objective_code: OBJETIVO,
        zone_code: c.zona,
        level_n: c.nivel,
        pool_length_m: c.piscina,
        total_volume_m: c.metrosObjetivo,
        variety_seed: `bucle-${vuelta}-${i}`,
        ...(tanda[i]!.evitar.length > 0 ? { avoid_signatures: tanda[i]!.evitar } : {}),
        notes: NOTA_TRIATLON,
      };
      const t0 = Date.now();
      try {
        const p = await generateSwimSession(sb, params, { usageTool: "swim_pro_bucle" });
        // En su notación, una línea por bloque, sin « + » ni prosa (el juez no debe ver el origen por la forma).
        const f = estructuraEnSuFormato(p.structure);
        return {
          ok: true as const,
          c,
          texto: f.texto,
          detalle: {
            volumen: p.total_volume_m,
            metrosEnElCiego: f.metros,
            ...(f.metros !== p.total_volume_m ? { avisoFormato: `el ciego suma ${f.metros} m y la estructura ${p.total_volume_m} m` } : {}),
            ...(f.avisos.length ? { avisosFormato: f.avisos } : {}),
            enZona: p.main_zone_volume_m,
            firma: p.main_signature,
            avisos: p.warnings,
            segundos: Math.round((Date.now() - t0) / 1000),
          },
        };
      } catch (e) {
        return { ok: false as const, c, error: e instanceof Error ? e.message : String(e) };
      }
    });
    for (const g of generadas) {
      const etiqueta = `generateSwimSession ${g.c.zona} N${g.c.nivel} ${g.c.metrosObjetivo} m p${g.c.piscina}`;
      if (!g.ok) {
        fallos.push(`${etiqueta}: ${g.error}`);
        continue;
      }
      if (!g.texto.trim()) {
        fallos.push(`${etiqueta}: texto vacío tras stringifyStructure`);
        continue;
      }
      sesiones.push({ contexto: g.c, texto: g.texto, origen: "generada", ruta: `lib/ai/swim-generator.ts generateSwimSession · ${g.c.zona} N${g.c.nivel} ${g.c.metrosObjetivo} m p${g.c.piscina}`, detalle: g.detalle });
    }

  }
  if (!sinIa) {
    // 2b. «Otra con swim-pro»: el contexto de proponerConSwimPro, a mano porque los originales Z4/Z6 no son huecos.
    const [repertorio, tecnicas] = await Promise.all([
      repertorioDelGrupo(sb as unknown as SupabaseLike, GRUPO_ADARRAGA, new Set(["natacion"]), SEMANA_DEL_PLAN),
      leerTecnicasDelGrupo(sb as unknown as SupabaseLike, { grupoId: GRUPO_ADARRAGA, athleteIds: [], planId: PLAN_ADARRAGA }),
    ]);
    // Sus nados que van a la ronda NO pueden ser ejemplo (swim-pro los copiaría y el juez vería dos iguales).
    const repertorioSinLasReales = repertorio.filter((x) => !textosReales.has(normalizar(x.texto)));
    const foco = tecnicas.delGrupoEn(SEMANA_DEL_PLAN)?.carencias ?? [];

    const matriz = pasadasAlt ? Array.from({ length: pasadasAlt }, () => MATRIZ_ALTERNATIVAS).flat() : MATRIZ_ALTERNATIVAS;
    const alternativas = await enTandas(matriz, CONCURRENCIA, async (c) => {
      const t0 = Date.now();
      let original: string | null = null;
      let deDonde = "";
      if (c.hueco) {
        const { data, error } = await sb.from("group_plan_slots").select("titulo").eq("id", c.hueco).maybeSingle();
        if (error || !data?.titulo) return { ok: false as const, c, error: `no he podido leer el hueco ${c.hueco}` };
        original = principalDelTexto(data.titulo);
        deDonde = `hueco ${c.hueco} del plan Adarraga`;
      } else {
        const o = originalesDelCorpus.get(c.zona);
        if (!o) return { ok: false as const, c, error: `no hay original suyo de ${c.zona} distinto del de la ronda` };
        original = o.texto;
        deDonde = `corpus_sesiones:${o.id} (${o.dia})`;
      }
      const funcion = funcionDelNado(original, c.zona, c.metrosObjetivo);
      if (!funcion?.metros) return { ok: false as const, c, error: `funcionDelNado no lee el original (${deDonde})` };
      const ejemplos = ejemplosDeSuFuncion({ texto: original, funcion, repertorio: repertorioSinLasReales });
      const r = await escribirYComprobar(sb, {
        funcion: { zona: funcion.zona, metros: funcion.metros },
        nivel: c.nivel,
        original,
        ejemplos,
        evitar: [],
        foco,
      });
      const ms = Date.now() - t0;
      if (!r.ok) return { ok: false as const, c, error: r.error, deDonde, ms };
      return {
        ok: true as const,
        ms,
        c: { ...c, metrosObjetivo: Math.round(funcion.metros) },
        texto: enSuNotacionYa(r.data.texto).texto,
        deDonde,
        detalle: { original, ejemplos: ejemplos.length, intentos: r.data.intentos, rechazos: r.data.rechazos, arreglos: r.data.arreglos, objetivo: r.data.objetivo, costeUsd: r.data.costeUsd, foco },
      };
    });
    if (pasadasAlt) {
      const filas = alternativas.map((a) => ({
        zona: a.c.zona,
        ok: a.ok,
        ms: "ms" in a ? a.ms : null,
        intentos: a.ok ? a.detalle.intentos : null,
        arreglos: a.ok ? a.detalle.arreglos : null,
        rechazos: a.ok ? a.detalle.rechazos : null,
        error: a.ok ? null : a.error,
        texto: a.ok ? a.texto : null,
      }));
      const ms = filas.flatMap((f) => (f.ms != null ? [f.ms] : [])).sort((x, y) => x - y);
      const q = (p: number) => ms[Math.min(ms.length - 1, Math.floor((p / 100) * ms.length))] ?? null;
      const porZona = Object.fromEntries(MATRIZ_ALTERNATIVAS.map((m) => [m.zona, `${filas.filter((f) => f.zona === m.zona && f.ok).length}/${pasadasAlt}`]));
      const resumen = { pasan: `${filas.filter((f) => f.ok).length}/${filas.length}`, porZona, p50ms: q(50), p95ms: q(95), maxms: ms.at(-1) ?? null };
      console.log(resumen);
      for (const f of filas) console.log(`${f.ok ? "PASA" : "NO  "} ${f.zona} ${f.ms} ms ${f.ok ? `intentos ${f.intentos}${f.arreglos?.length ? ` arreglos ${f.arreglos.join("|")}` : ""}` : f.error}`);
      writeFileSync(path.join(SALIDA, `alternativas-${vuelta}.json`), JSON.stringify({ resumen, filas }, null, 2));
      return;
    }
    for (const a of alternativas) {
      const etiqueta = `escribirYComprobar ${a.c.zona} N${a.c.nivel} ${a.c.metrosObjetivo} m`;
      if (!a.ok) {
        fallos.push(`${etiqueta}${"deDonde" in a && a.deDonde ? ` (original: ${a.deDonde})` : ""}: ${a.error}`);
        continue;
      }
      const { hueco: _h, ...contexto } = a.c;
      sesiones.push({
        contexto,
        texto: a.texto,
        origen: "generada",
        ruta: `lib/grupos/alternativas-del-hueco-queries.ts escribirYComprobar · ${a.c.zona} N${a.c.nivel} ${a.c.metrosObjetivo} m · original: ${a.deDonde}`,
        detalle: a.detalle,
      });
    }
  }

  // 3. Barajar (semilla = vuelta), ids opacos, y los dos ficheros.
  const orden = barajar(sesiones, vuelta);
  const ids = orden.map((_, i) => `S${String(i + 1).padStart(2, "0")}`);
  const ronda = orden.map((s, i) => ({ id: ids[i]!, contexto: s.contexto, texto: s.texto }));
  const clave = orden.map((s, i) => ({ id: ids[i]!, origen: s.origen, ruta: s.ruta, ...(s.detalle ? { detalle: s.detalle } : {}) }));
  const fRonda = path.join(SALIDA, `ronda-${vuelta}.json`);
  const fClave = path.join(SALIDA, `clave-${vuelta}.json`);
  writeFileSync(fRonda, JSON.stringify(ronda, null, 2));
  writeFileSync(fClave, JSON.stringify({ vuelta, generadoEn: new Date().toISOString(), clave, fallos, escriturasBloqueadas: bloqueadas }, null, 2));
  console.log(`ronda ${vuelta}: ${ronda.length} sesiones (${sesiones.filter((s) => s.origen === "generada").length} generadas, ${reales.length} suyas)`);
  console.log("ciego:", fRonda);
  console.log("clave:", fClave);
  if (fallos.length) console.log("fallos:\n- " + fallos.join("\n- "));
  if (bloqueadas.length) console.log("escrituras bloqueadas:", bloqueadas.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
