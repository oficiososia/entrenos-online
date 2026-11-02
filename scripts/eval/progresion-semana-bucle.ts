/**
 * progresion-semana-bucle.ts — EL BANCO DE PRUEBAS de la progresión semana a
 * semana del plan de un grupo de triatlón: «dada la semana N como la escribió
 * él, propón la N+1». Se comparan (a) el motor de hoy (código puro), (b) Haiku,
 * (c) Sonnet y (d) código + modelo que lo retoca. La verdad es la N+1 que
 * escribió él de verdad.
 *
 * ESTE ARNÉS NO LLAMA A NINGÚN MODELO (orden del entrenador: no se gastan
 * créditos de OpenAI). Las respuestas de los modelos las escriben después
 * subagentes que leen los `prompt-K.md` y dejan su JSON en
 * `respuestas-<variante>/caso-K.json` (o todo en `respuestas-<variante>.json`).
 *
 * Subcomandos (salida en `scripts/eval/_bucle/progresion/`):
 *   casos    Lee (SOLO LECTURA) lo que planificó él en TrainingPeaks al grupo
 *            Adarraga (`corpus_sesiones` del perfil de referencia, nov-2024 →
 *            oct-2026; la 26-oct, de `group_plan_slots`, que la trae entera),
 *            saca ≥10 pares (N, N+1) de semanas de carga seguidas y escribe
 *            `casos.json` (lo que ve quien propone), `clave.json` (SU N+1,
 *            aparte) y `prompt-K.md` (lo que recibiría una llamada de producción).
 *   copiar   La base tonta: la N tal cual como N+1 → `respuestas-copiar.json`.
 *   codigo   El motor de hoy (`planDeDuplicarHuecos` con
 *            `progresionDeTextosDelGrupo`, el volumen de la semana y las formas,
 *            montado como `leerYPlanificar`) → `respuestas-codigo.json`, y el
 *            `prompt-K-hibrido.md` (el mismo prompt + la propuesta del código).
 *   puntuar  Puntúa cada `respuestas-<variante>` presente contra la clave
 *            (`lib/periodization/evaluar-progresion-semana.ts`) →
 *            `resultados.md` + `resultados.json`, y los ciegos para un juez:
 *            `ciegos-K.json` (su N+1 y cada propuesta, barajadas con semilla K,
 *            sin etiqueta) y `clave-ciegos.json`.
 *
 * ATAJOS frente a producción (dichos en `resultados.md`):
 *   · Las semanas salen de lo que planificó él en TP (corpus), convertidas en
 *     huecos de texto con el MISMO conversor del importador
 *     (`libreDeSesionPlanificada`); en producción el plan del grupo puede
 *     llevar además huecos de la biblioteca (el lunes 19-oct tenía dos).
 *   · El tipo de semana (CARGA / IMPACTO / REC) y el bloque: en el plan del
 *     grupo (28-sep → 26-oct-2026), los guardados; antes, DERIVADOS de sus
 *     horas (descarga = < 85 % de la media de las 3 anteriores y por debajo de
 *     la siguiente, como §1.4b de docs/investigacion/progresion-historico-vs-app.md;
 *     IMPACTO = la carga justo antes de una descarga; bloque nuevo tras cada descarga).
 *   · El objetivo de horas: el mapa del grupo (`horasDelMapaDelGrupo`) donde lo
 *     cubre; fuera, ESTIMADO con la rampa (+4 % por semana de carga del mismo
 *     bloque, IMPACTO ×1,1, el factor de `MICROCYCLE_TYPE_FACTORS`).
 *   · Fase del bloque: «base» siempre (no está en el corpus; las fases de carga
 *     suben el rodaje largo igual). La biblioteca y el repertorio: los de HOY.
 *   · La historia: 2 semanas de carga anteriores como mucho (producción mira 3);
 *     el código y los modelos ven las mismas.
 *
 * Uso:
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/progresion-semana-bucle.ts casos
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/progresion-semana-bucle.ts copiar
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/progresion-semana-bucle.ts codigo
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/progresion-semana-bucle.ts puntuar
 */

import "./shims/server-only-stub.cjs";

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  barajar,
  esResistencia,
  horasDeResistencia,
  puntuarCaso,
  resumirVariante,
  validarRespuesta,
  type PuntuacionDeCaso,
  type ResumenDeVariante,
  type SesionDelBanco,
} from "@/lib/periodization/evaluar-progresion-semana";
import { hm, objetivoDeLaSemana, promptDeLaProgresion, type ObjetivoDeLaSemana } from "@/lib/ai/progresion-semana-prompt";
import { jsonDelModelo, sesionDeLaCopia, sesionDelLibre } from "@/lib/ai/progresion-semana-revision";
import { shiftIso } from "@/lib/periodization/utils";
import { libreDeSesionPlanificada } from "@/lib/importacion-tp/planificadas-al-calendario";
import { lunesDe } from "@/lib/grupos/estructura-del-plan";
import type { HuecoDelGrupo } from "@/lib/grupos/hueco";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import {
  candidatosDelTexto,
  enlacesDeLosTextos,
  planDeDuplicarHuecos,
  progresionDeTextosDelGrupo,
  progresionPorOrdenDelGrupo,
  seriesDeLosTextos,
  type SemanaDelPlanDelGrupo,
} from "@/lib/grupos/duplicar-huecos";
import type { HorasPorDisciplina } from "@/lib/grupos/volumen-de-la-semana";

type Db = SupabaseClient<Database>;

/* ─── Constantes ─────────────────────────────────────────────────────────── */

const GRUPO_ADARRAGA = "660892d4-16d1-48dd-af1a-000258b2b284";
const PLAN_ADARRAGA = "a5832b89-4346-489d-bf33-c3caddb63a68";
/** El perfil de referencia del plan de grupo (f4ce: recibe el plan de Adarraga de nov-2024 a oct-2026). */
const PERFIL_REFERENCIA = "f4ce63ed-e8be-4190-aba1-8cca86fb80bd";
const DESDE = "2024-11-04";
/** La semana que no está en el corpus y sí en el plan del grupo (la escribió él el 25-oct). */
const SEMANA_DEL_PLAN_COMO_VERDAD = "2026-10-26";
/** Las N del plan del grupo que entran siempre (sus tipos son los guardados). */
const PARES_DEL_PLAN = ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19"];
/** Cuántos pares del corpus por categoría. */
const CUPO: Record<string, number> = { "C→C": 3, "C→I": 3, "C→C tras REC": 2 };
const HISTORIA = 2;
const SALIDA = path.resolve(process.cwd(), "scripts/eval/_bucle/progresion");
/** El vocabulario del ATLETA (sus nados registrados): no los escribió él. El de swim-pro-bucle.ts. */
const DEL_ATLETA = /\baer[123]\b|\bvr\b|\bsv\b|\bps\b|c\/\d'/i;

/* ─── Tipos del caso ─────────────────────────────────────────────────────── */

interface SesionDelCaso extends SesionDelBanco {
  id: string;
  orden: number;
  /** El título propio de TP («RODILLO»), si lo hay. */
  titulo_tp: string | null;
  /** El texto entero del Libre (con su cabecera): el `titulo` del hueco. */
  libre: string;
}

interface SemanaDelCaso {
  lunes: string;
  tipo: string;
  tipoFuente: "plan" | "derivado";
  bloque: string;
  horasResistencia: number;
  horasTotales: number;
  sesiones: SesionDelCaso[];
}

interface Caso {
  caso: number;
  categoria: string;
  historia: SemanaDelCaso[];
  n: SemanaDelCaso;
  siguiente: { lunes: string; tipo: string; tipoFuente: "plan" | "derivado"; mismoBloque: boolean; objetivo: ObjetivoDeLaSemana };
  /** Las semanas del plan que ve el motor (desde la historia más antigua hasta la N+1, descargas incluidas). */
  motor: SemanaDelPlanDelGrupo[];
}

interface ClaveDeCaso {
  lunes: string;
  tipo: string;
  horasResistencia: number;
  sesiones: SesionDelCaso[];
}

/* ─── Utilidades ─────────────────────────────────────────────────────────── */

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
      if (prop === "rpc") return () => NEGADO("rpc", "-");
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

function cliente(bloqueadas: string[]): Db {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (¿dotenvx -f .env.local?)");
  return soloLectura(createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), bloqueadas);
}

const leerJson = <T>(f: string): T => JSON.parse(readFileSync(path.join(SALIDA, f), "utf8")) as T;
const escribir = (f: string, contenido: string) => writeFileSync(path.join(SALIDA, f), contenido);
const escribirJson = (f: string, v: unknown) => escribir(f, JSON.stringify(v, null, 2) + "\n");

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (x: number | null, d = 0) => (x == null ? "—" : `${(x * 100).toFixed(d).replace(".", ",")} %`);
/* ─── 1. casos ───────────────────────────────────────────────────────────── */

interface FilaCorpus {
  workout_day: string;
  tipo: string;
  titulo: string;
  descripcion: string;
  duracion_planificada_h: number | null;
  distancia_planificada_m: number | null;
  huella: string;
}

async function leerCorpus(sb: Db): Promise<FilaCorpus[]> {
  const filas: FilaCorpus[] = [];
  // De 1.000 en 1.000: PostgREST corta ahí y `.limit()` no lo levanta.
  for (let d = 0; d < 20_000; d += 1000) {
    const { data, error } = await sb
      .from("corpus_sesiones")
      .select("workout_day, tipo, titulo, descripcion, duracion_planificada_h, distancia_planificada_m, huella")
      .eq("perfil_id", PERFIL_REFERENCIA)
      .gte("workout_day", DESDE)
      .order("workout_day", { ascending: true })
      .order("huella", { ascending: true })
      .range(d, d + 999);
    if (error) throw new Error(`leer corpus: ${error.message}`);
    filas.push(...((data ?? []) as FilaCorpus[]));
    if ((data ?? []).length < 1000) break;
  }
  return filas;
}

interface SemanaDelPlan {
  id: string;
  lunes: string;
  tipo: string | null;
  bloque: string;
}

async function leerPlan(sb: Db): Promise<{ semanas: SemanaDelPlan[]; huecosDe: (lunes: string) => Promise<SesionDelCaso[]> }> {
  const { data: mesos, error: mErr } = await sb.from("mesocycles").select("id").eq("periodization_id", PLAN_ADARRAGA);
  if (mErr) throw new Error(mErr.message);
  const { data: micros, error: sErr } = await sb
    .from("microcycles")
    .select("id, mesocycle_id, week_start, microcycle_type")
    .in("mesocycle_id", (mesos ?? []).map((m) => m.id));
  if (sErr) throw new Error(sErr.message);
  const semanas = (micros ?? [])
    .map((m) => ({ id: m.id, lunes: m.week_start, tipo: m.microcycle_type, bloque: m.mesocycle_id }))
    .sort((a, b) => a.lunes.localeCompare(b.lunes));
  const huecosDe = async (lunes: string): Promise<SesionDelCaso[]> => {
    const s = semanas.find((x) => x.lunes === lunes);
    if (!s) return [];
    const { data, error } = await sb
      .from("group_plan_slots")
      .select("day_of_week, orden, discipline, titulo, duracion_pedida_s, distancia_pedida_m, workout_id")
      .eq("microcycle_id", s.id)
      .is("borrado_en", null);
    if (error) throw new Error(error.message);
    const out: SesionDelCaso[] = [];
    for (const h of (data ?? []).sort((a, b) => a.day_of_week - b.day_of_week || a.orden - b.orden)) {
      if (!h.titulo) continue; // los de la biblioteca no son de su TP
      const d = sesionDelLibre(h.titulo, h.discipline);
      if (!d) continue;
      out.push({
        id: `${lunes}#${out.length + 1}`,
        dia: h.day_of_week,
        orden: out.filter((x) => x.dia === h.day_of_week).length,
        ...d,
        duracion_s: h.duracion_pedida_s,
        distancia_m: h.distancia_pedida_m,
        libre: h.titulo,
      });
    }
    return out;
  };
  return { semanas, huecosDe };
}

/** Las sesiones de una fila del corpus, como huecos de texto (el conversor del importador). */
function sesionesDelCorpus(filas: readonly FilaCorpus[]): Map<string, SesionDelCaso[]> {
  const porSemana = new Map<string, SesionDelCaso[]>();
  for (const f of filas) {
    if (/grupo/i.test(f.titulo ?? "") || DEL_ATLETA.test(f.descripcion ?? "")) continue;
    const r = libreDeSesionPlanificada(f);
    if (!r.ok) continue;
    const disciplina = r.libre.clase === "fuerza" ? "gimnasio" : r.libre.clase;
    const d = sesionDelLibre(r.libre.texto, disciplina);
    if (!d) continue;
    const lunes = lunesDe(f.workout_day);
    const lista = porSemana.get(lunes) ?? [];
    const dia = diasEntre(lunes, f.workout_day) + 1;
    lista.push({
      id: `${lunes}#${lista.length + 1}`,
      dia,
      orden: lista.filter((x) => x.dia === dia).length,
      ...d,
      duracion_s: r.libre.duracionS,
      distancia_m: r.libre.distanciaM,
      libre: r.libre.texto,
    });
    porSemana.set(lunes, lista);
  }
  return porSemana;
}

const horasTotales = (s: readonly SesionDelCaso[]) => s.reduce((n, x) => n + (x.duracion_s ?? 0), 0) / 3600;
const deResistenciaConTexto = (s: readonly SesionDelCaso[]) => s.filter((x) => esResistencia(x.disciplina)).length;

/** ⚠️ Una semana «irregular» (vacaciones, carrera, huecos de datos): no es de carga ni de descarga. */
const SEMANA_IRREGULAR = { horasMinimas: 6, sesionesMinimas: 5 };

async function casos() {
  mkdirSync(SALIDA, { recursive: true });
  const bloqueadas: string[] = [];
  const sb = cliente(bloqueadas);
  const [filas, plan] = await Promise.all([leerCorpus(sb), leerPlan(sb)]);
  const porSemana = sesionesDelCorpus(filas);
  porSemana.set(SEMANA_DEL_PLAN_COMO_VERDAD, await plan.huecosDe(SEMANA_DEL_PLAN_COMO_VERDAD));

  // Las semanas seguidas, de DESDE a la última.
  const lunes: string[] = [];
  for (let l = DESDE; l <= SEMANA_DEL_PLAN_COMO_VERDAD; l = shiftIso(l, 7)) lunes.push(l);
  const tot = lunes.map((l) => horasTotales(porSemana.get(l) ?? []));
  const irregular = lunes.map((l, i) => tot[i]! < SEMANA_IRREGULAR.horasMinimas || deResistenciaConTexto(porSemana.get(l) ?? []) < SEMANA_IRREGULAR.sesionesMinimas);
  const descarga = lunes.map((_, i) => {
    if (irregular[i] || i < 3) return false;
    const previas = [tot[i - 1]!, tot[i - 2]!, tot[i - 3]!];
    const m = previas.reduce((a, b) => a + b, 0) / 3;
    return tot[i]! < 0.85 * m && (i + 1 >= lunes.length || tot[i]! < tot[i + 1]!);
  });
  // Tipo y bloque derivados; el plan del grupo manda en sus semanas.
  const planPorLunes = new Map(plan.semanas.map((s) => [s.lunes, s] as const));
  let bloque = 1;
  const semanas: SemanaDelCaso[] = lunes.map((l, i) => {
    const p = planPorLunes.get(l);
    const derivado = irregular[i] ? "IRREG" : descarga[i] ? "REC" : descarga[i + 1] ? "IMPACTO" : "CARGA";
    const s: SemanaDelCaso = {
      lunes: l,
      tipo: p?.tipo ?? derivado,
      tipoFuente: p ? "plan" : "derivado",
      bloque: p ? p.bloque : `derivado-${bloque}`,
      horasResistencia: r2(horasDeResistencia(porSemana.get(l) ?? [])),
      horasTotales: r2(tot[i]!),
      sesiones: porSemana.get(l) ?? [],
    };
    if (!p && (derivado === "REC" || derivado === "IRREG")) bloque += 1;
    return s;
  });
  const esCarga = (s: SemanaDelCaso | undefined) => !!s && (s.tipo === "CARGA" || s.tipo === "IMPACTO");
  const esDescargaOIrregular = (s: SemanaDelCaso) => !esCarga(s);

  // Los candidatos: N y N+1 de carga seguidas, con historia de 2 cargas en las 5 semanas anteriores.
  interface Candidato { i: number; categoria: string; historia: number[] }
  const candidatos: Candidato[] = [];
  for (let i = 1; i < semanas.length - 1; i++) {
    const n = semanas[i]!;
    const s = semanas[i + 1]!;
    if (!esCarga(n) || !esCarga(s)) continue;
    if (s.lunes > SEMANA_DEL_PLAN_COMO_VERDAD) continue;
    const historia: number[] = [];
    for (let k = i - 1; k >= Math.max(0, i - 5) && historia.length < HISTORIA; k--) if (esCarga(semanas[k])) historia.unshift(k);
    if (historia.length < HISTORIA) continue;
    const categoria =
      n.tipo === "CARGA" && s.tipo === "IMPACTO"
        ? "C→I"
        : n.tipo === "IMPACTO" && s.tipo === "CARGA"
          ? "I→C"
          : n.tipo === "CARGA" && s.tipo === "CARGA"
            ? esDescargaOIrregular(semanas[i - 1]!)
              ? "C→C tras REC"
              : "C→C"
            : null;
    if (categoria) candidatos.push({ i, categoria, historia });
  }
  const elegidos: Candidato[] = candidatos.filter((c) => PARES_DEL_PLAN.includes(semanas[c.i]!.lunes));
  const delCorpus = candidatos.filter((c) => semanas[c.i + 1]!.tipoFuente === "derivado" && semanas[c.i]!.tipoFuente === "derivado");
  for (const [categoria, cupo] of Object.entries(CUPO)) {
    const lista = delCorpus.filter((c) => c.categoria === categoria && !elegidos.some((e) => Math.abs(e.i - c.i) < 2));
    // Repartidos en el tiempo (de la primera a la última), sin repetir semana.
    for (let k = 0; k < cupo && lista.length > 0; k++) {
      const j = Math.round((k * (lista.length - 1)) / Math.max(1, cupo - 1));
      const c = lista[j]!;
      if (!elegidos.some((e) => Math.abs(e.i - c.i) < 2)) elegidos.push(c);
    }
  }
  elegidos.sort((a, b) => a.i - b.i);
  if (elegidos.length < 10) console.warn(`⚠ solo ${elegidos.length} casos (se piden ≥10)`);

  // El objetivo de horas: el mapa del grupo donde lo hay.
  let mapa: Record<string, HorasPorDisciplina> | null = null;
  try {
    const { horasDelMapaDelGrupo } = await import("@/lib/grupos/volumen-de-la-semana-queries");
    mapa = await horasDelMapaDelGrupo(sb as unknown as SupabaseLike, GRUPO_ADARRAGA, PLAN_ADARRAGA, "2026-11-02");
  } catch (e) {
    console.warn("⚠ el mapa del grupo no se lee; todo el objetivo será estimado:", (e as Error).message);
  }

  const salida: Caso[] = [];
  const clave: Record<string, ClaveDeCaso> = {};
  elegidos.forEach((c, k) => {
    const caso = k + 1;
    const n = semanas[c.i]!;
    const s = semanas[c.i + 1]!;
    const mN = mapa?.[n.lunes];
    const mS = mapa?.[s.lunes];
    const mismoBloque = n.bloque === s.bloque;
    const objetivo: ObjetivoDeLaSemana = objetivoDeLaSemana({ sesionesDeN: n.sesiones, mapaN: mN, mapaS: mS, tipoN: n.tipo, tipoS: s.tipo, mismoBloque });
    const primera = c.historia[0]!;
    const motor: SemanaDelPlanDelGrupo[] = semanas.slice(primera, c.i + 2).map((x) => ({
      id: `w-${x.lunes}`,
      weekStart: x.lunes,
      microcycleType: x.tipo === "IRREG" ? "REC" : x.tipo,
      mesocycleId: x.bloque,
      descarga: !esCarga(x),
      fase: "base",
    }));
    salida.push({
      caso,
      categoria: c.categoria,
      historia: c.historia.map((h) => semanas[h]!),
      n,
      siguiente: { lunes: s.lunes, tipo: s.tipo, tipoFuente: s.tipoFuente, mismoBloque, objetivo },
      motor,
    });
    clave[String(caso)] = { lunes: s.lunes, tipo: s.tipo, horasResistencia: s.horasResistencia, sesiones: s.sesiones };
  });

  escribirJson("casos.json", { generado: new Date().toISOString(), perfil: PERFIL_REFERENCIA.slice(0, 4), casos: salida });
  escribirJson("clave.json", clave);
  for (const c of salida) escribir(`prompt-${c.caso}.md`, promptDeLaProgresion(c));
  console.log(`casos: ${salida.length} · semanas ${semanas.length} (REC ${semanas.filter((s) => s.tipo === "REC").length}, IRREG ${semanas.filter((s) => s.tipo === "IRREG").length}) · candidatos ${candidatos.length}`);
  for (const c of salida) {
    console.log(
      `  ${c.caso}. ${c.n.lunes} → ${c.siguiente.lunes}  ${c.categoria.padEnd(13)} ${c.n.tipo}→${c.siguiente.tipo} (${c.n.tipoFuente})  ` +
        `${hm(c.n.horasResistencia)} → su ${hm(clave[String(c.caso)]!.horasResistencia)} · objetivo ${hm(c.siguiente.objetivo.total)} (${c.siguiente.objetivo.fuente})`,
    );
  }
  if (bloqueadas.length) console.log("escrituras bloqueadas:", bloqueadas);
}

/* ─── El prompt ──────────────────────────────────────────────────────────── */
// Vive en `lib/ai/progresion-semana-prompt.ts` (`promptDeLaProgresion`): el MISMO
// que usa «Revisar con IA» en producción. Aquí solo se escribe en `prompt-K.md`.

/* ─── 2. copiar ──────────────────────────────────────────────────────────── */

const aRespuesta = (s: SesionDelCaso, cambio: string): SesionDelBanco => ({
  dia: s.dia,
  disciplina: s.disciplina,
  texto: s.texto,
  duracion_s: s.duracion_s,
  distancia_m: s.distancia_m,
  cambio,
});

function copiar() {
  const { casos } = leerJson<{ casos: Caso[] }>("casos.json");
  const out: Record<string, SesionDelBanco[]> = {};
  for (const c of casos) out[String(c.caso)] = c.n.sesiones.map((s) => aRespuesta(s, "igual (copia)"));
  escribirJson("respuestas-copiar.json", { variante: "copiar", casos: out });
  console.log(`copiar: ${casos.length} casos → respuestas-copiar.json`);
}

/* ─── 3. codigo ──────────────────────────────────────────────────────────── */

function hueco(s: SesionDelCaso, semanaId: string, lunes: string): HuecoDelGrupo {
  return {
    id: s.id,
    microcycleId: semanaId,
    weekStart: lunes,
    dia: s.dia,
    orden: s.orden,
    hora: null,
    disciplina: s.disciplina === "fuerza" ? "gimnasio" : s.disciplina,
    zona: null,
    familyId: null,
    peldano: null,
    workoutId: null,
    nivelRef: null,
    titulo: s.libre,
    fijado: true,
    notas: null,
    revision: 1,
    borrado: false,
    duracionPedidaS: s.duracion_s,
    distanciaPedidaM: s.distancia_m,
    ...(s.disciplina === "fuerza" ? { tipoSesion: "gym" as const } : {}),
  };
}

async function codigo() {
  const { casos } = leerJson<{ casos: Caso[] }>("casos.json");
  const bloqueadas: string[] = [];
  const sb = cliente(bloqueadas);
  const sl = sb as unknown as SupabaseLike;
  const { cargarIndiceDelCatalogo } = await import("@/lib/periodization/duplicar-semanas");
  const { cargarTraducciones } = await import("@/lib/grupos/plan-del-grupo-queries");
  const { cargarEscalerasParaElegir } = await import("@/lib/periodization/escaleras-para-elegir");
  const { frecuenciaDelGrupo } = await import("@/lib/grupos/volumen-de-la-semana-queries");
  const { repertorioDelGrupo } = await import("@/lib/grupos/forma-nueva-queries");
  const { formaRepetida, funcionDeLaSerie } = await import("@/lib/grupos/forma-nueva");
  const [index, trad] = await Promise.all([cargarIndiceDelCatalogo(sl), cargarTraducciones(sl)]);
  console.log(`biblioteca: ${index.length} filas del índice`);
  const duraciones = new Map(index.map((r) => [r.workoutId, r.targetDurationS ?? null] as const));

  const out: Record<string, SesionDelBanco[]> = {};
  const trazas: Record<string, unknown> = {};
  for (const c of casos) {
    const semanas = c.motor;
    const origen = semanas.find((s) => s.weekStart === c.n.lunes)!;
    const destino = semanas.find((s) => s.weekStart === c.siguiente.lunes)!;
    const delOrigen = c.n.sesiones.map((s) => hueco(s, origen.id, origen.weekStart));
    const historial = new Map<string, HuecoDelGrupo[]>();
    for (const h of c.historia) historial.set(`w-${h.lunes}`, h.sesiones.map((s) => hueco(s, `w-${h.lunes}`, h.lunes)));

    // Enlazar los textos a sus peldaños (como `leerYPlanificar`).
    const candidatos = new Set<number>();
    for (const h of delOrigen) for (const r of candidatosDelTexto(h, index, trad.discIdPorCodigo)?.filas ?? []) candidatos.add(r.workoutId);
    let textos = new Map<number, string>();
    if (candidatos.size > 0) {
      const leido = await cargarEscalerasParaElegir(sl, [], candidatos);
      if (leido.ok) textos = leido.data.textos;
    }
    const enlaces = enlacesDeLosTextos({ huecos: delOrigen, index, textos, discIdPorCodigo: trad.discIdPorCodigo, nByLevelId: trad.nByLevelId });
    const progresion = progresionPorOrdenDelGrupo({ index, levelIdByN: trad.levelIdByN, semanas, origen });
    const progresarTexto = progresionDeTextosDelGrupo({ semanas, origen, enlaces, progresion, huecosDelOrigen: delOrigen, historial });

    // Otra forma: las series que repiten forma y su repertorio (hasta la N, sin mirar el futuro).
    const series = seriesDeLosTextos({ semanas, origen, huecosDelOrigen: delOrigen, historial });
    const repetidas = delOrigen.filter((h) => formaRepetida(series.get(h.id) ?? []));
    const funciones = repetidas.flatMap((h) => {
      const f = h.titulo ? funcionDeLaSerie(h.titulo, h.disciplina, undefined, h.distanciaPedidaM ?? null) : null;
      return f ? [`${h.disciplina}|${f.zona}`] : [];
    });
    let formas: { repertorio: Awaited<ReturnType<typeof repertorioDelGrupo>>; series: typeof series } | undefined;
    if (funciones.length > 0) {
      const rep = await repertorioDelGrupo(sl, GRUPO_ADARRAGA, new Set(repetidas.map((h) => h.disciplina)), origen.weekStart);
      formas = { repertorio: rep.filter((x) => funciones.includes(`${x.disciplina}|${x.funcion.zona}`)), series };
    }
    const frecuencia = await frecuenciaDelGrupo(sl, GRUPO_ADARRAGA, origen.weekStart);
    const o = c.siguiente.objetivo;
    const plan = planDeDuplicarHuecos({
      origen,
      huecosDelOrigen: delOrigen,
      destinos: [destino],
      existentes: new Map(),
      hoy: "2000-01-01",
      sustituir: false,
      elegirPeldano: progresion.elegirPeldano,
      referenciaEnPeldano: progresion.referenciaEnPeldano,
      progresarTexto,
      volumen: {
        horasOrigen: o.horasOrigen,
        horasPorSemana: new Map([[destino.id, o.horasDestino]]),
        duracionDe: (id) => duraciones.get(id) ?? null,
        frecuencia,
      },
      formas,
    });
    const d = plan.destinos[0]!;
    // Lo que entra por un peldaño de la biblioteca: su texto.
    const ids = d.nuevos.filter((n) => n.workoutId != null).map((n) => n.workoutId!);
    const textoDe = new Map<number, string>();
    if (ids.length > 0) {
      const { data } = await sb.from("workouts").select("id, description").in("id", ids);
      for (const w of data ?? []) textoDe.set(w.id, w.description ?? "");
    }
    out[String(c.caso)] = d.nuevos.flatMap((n) => sesionDeLaCopia(n, (id) => textoDe.get(id)) ?? []);
    trazas[String(c.caso)] = {
      volumen: d.volumen,
      fueraPorVolumen: (d.fuera ?? []).map((n) => `${n.dia} ${n.disciplina} ${n.titulo}`),
      enlaces: enlaces.size,
      formas: formas?.repertorio.length ?? 0,
      series: series.size,
    };
    escribir(`prompt-${c.caso}-hibrido.md`, promptDeLaProgresion(c, out[String(c.caso)]));
    console.log(`  ${c.caso}. ${c.n.lunes}→${c.siguiente.lunes}: ${out[String(c.caso)]!.length} sesiones · progresadas ${d.progresados} · enlaces ${enlaces.size} · series ${series.size}`);
  }
  escribirJson("respuestas-codigo.json", { variante: "codigo", casos: out, trazas });
  if (bloqueadas.length) console.log("escrituras bloqueadas:", bloqueadas);
}

/* ─── 4. puntuar ─────────────────────────────────────────────────────────── */

/** Las respuestas de cada variante: `respuestas-<v>.json` ({casos:{K:[…]}}) o `respuestas-<v>/caso-K.json` (el array). */
function leerRespuestas(): Map<string, Map<string, { crudo: unknown; error?: string }>> {
  const out = new Map<string, Map<string, { crudo: unknown; error?: string }>>();
  for (const f of readdirSync(SALIDA)) {
    const m = f.match(/^respuestas-(.+?)(\.json)?$/);
    if (!m) continue;
    const variante = m[1]!;
    const porCaso = out.get(variante) ?? new Map<string, { crudo: unknown; error?: string }>();
    const ruta = path.join(SALIDA, f);
    if (statSync(ruta).isDirectory()) {
      for (const g of readdirSync(ruta)) {
        const k = g.match(/^caso-(\d+)\.json$/)?.[1];
        if (!k) continue;
        const j = jsonDelModelo(readFileSync(path.join(ruta, g), "utf8"));
        porCaso.set(k, j.ok ? { crudo: j.valor } : { crudo: null, error: j.error });
      }
    } else if (m[2]) {
      const j = JSON.parse(readFileSync(ruta, "utf8")) as { casos?: Record<string, unknown> };
      for (const [k, v] of Object.entries(j.casos ?? {})) porCaso.set(k, { crudo: v });
    }
    out.set(variante, porCaso);
  }
  return out;
}

function puntuar() {
  const { casos } = leerJson<{ casos: Caso[] }>("casos.json");
  const clave = leerJson<Record<string, ClaveDeCaso>>("clave.json");
  const respuestas = leerRespuestas();
  const variantes = [...respuestas.keys()].sort((a, b) => (a === "codigo" ? -1 : b === "codigo" ? 1 : a.localeCompare(b)));
  if (variantes.length === 0) throw new Error("No hay ninguna respuestas-<variante> en " + SALIDA);

  const resumen: Record<string, ResumenDeVariante> = {};
  const porCaso: Record<string, Record<string, (PuntuacionDeCaso & { valida: true }) | { valida: false; errores: string[] }>> = {};
  for (const v of variantes) {
    const ps: PuntuacionDeCaso[] = [];
    let realesInv = 0;
    let realesResInv = 0;
    for (const c of casos) {
      const k = String(c.caso);
      const real = clave[k]!;
      const r = respuestas.get(v)!.get(k);
      const val = r?.error ? ({ ok: false, errores: [r.error] } as const) : r ? validarRespuesta(r.crudo) : ({ ok: false, errores: ["sin respuesta"] } as const);
      porCaso[k] ??= {};
      if (!val.ok) {
        realesInv += real.sesiones.length;
        realesResInv += real.sesiones.filter((s) => esResistencia(s.disciplina)).length;
        porCaso[k]![v] = { valida: false, errores: [...val.errores] };
        continue;
      }
      const p = puntuarCaso({ n: c.n.sesiones, reales: real.sesiones, propuestas: val.sesiones, horasObjetivo: c.siguiente.objetivo.total });
      ps.push(p);
      porCaso[k]![v] = { ...p, valida: true };
    }
    resumen[v] = resumirVariante(casos.length, ps, realesInv, realesResInv);
  }
  // La referencia: SU N+1 contra su N (cuánto «viola» él la vara).
  const deEl = casos.map((c) => puntuarCaso({ n: c.n.sesiones, reales: clave[String(c.caso)]!.sesiones, propuestas: clave[String(c.caso)]!.sesiones, horasObjetivo: c.siguiente.objetivo.total }));
  const suyo = resumirVariante(casos.length, deEl);

  const filas = variantes.map((v) => {
    const s = resumen[v]!;
    return `| ${v} | ${s.casosValidos}/${s.casos} | **${s.aciertos}/${s.reales} (${pct(s.aciertos / s.reales)})** | ${s.aciertosDeResistencia}/${s.realesDeResistencia} (${pct(s.aciertosDeResistencia / s.realesDeResistencia)}) | ${pct(s.aciertos / Math.max(1, s.emparejadas))} | ${pct(s.mismoMolde / Math.max(1, s.reales))} | ${pct(s.errorDuracionP50, 1)} | ${pct(s.errorDistanciaP50, 1)} | ${pct(s.errorHorasVsReal, 1)} | ${pct(s.sesgoHoras, 1)} | ${pct(s.errorHorasVsObjetivo, 1)} | ${pct(s.copiadas / Math.max(1, s.propuestas))} | ${s.faltan}/${s.sobran} |`;
  });
  const viol = (nombre: string, s: ResumenDeVariante) =>
    `| ${nombre} | ${s.deResistencia} | ${pct(s.legibles / Math.max(1, s.deResistencia))} | ${s.violaciones.salto_sobre_techo} | ${s.violaciones.zonas_en_suave} | ${s.violaciones.ilegible} | ${s.violaciones.sin_duracion} |`;
  const tablaCasos = casos.map((c) => {
    const k = String(c.caso);
    const celdas = variantes.map((v) => {
      const p = porCaso[k]![v]!;
      return p.valida ? `${p.aciertos}/${p.reales} · ${r1(p.horasPropuesta)} h` : "inválida";
    });
    return `| ${c.caso} | ${c.n.lunes}→${c.siguiente.lunes} | ${c.categoria} | ${c.n.tipo}→${c.siguiente.tipo} | ${r1(c.n.horasResistencia)} → **${r1(clave[k]!.horasResistencia)}** (obj. ${r1(c.siguiente.objetivo.total)}, ${c.siguiente.objetivo.fuente}) | ${celdas.join(" | ")} |`;
  });
  const invalidas = variantes.flatMap((v) =>
    casos.flatMap((c) => {
      const p = porCaso[String(c.caso)]![v]!;
      return p.valida ? [] : [`- ${v}, caso ${c.caso}: ${p.errores.slice(0, 3).join("; ")}`];
    }),
  );
  const md = [
    `# Banco de progresión semana a semana — resultados`,
    `Generado ${new Date().toISOString().slice(0, 16).replace("T", " ")} · ${casos.length} casos (grupo Adarraga, perfil de referencia ${PERFIL_REFERENCIA.slice(0, 4)}) · variantes: ${variantes.join(", ")}.`,
    `Acierto = el texto normalizado de la sesión igual al suyo (emparejado por día + disciplina), sobre TODAS sus sesiones de la N+1 (lo que falta cuenta como fallo); «sobre emparejadas» se parece más al 53 % del 25-oct, que medía solo las sesiones que seguían su familia. Molde = misma forma con otros números. Errores de duración/distancia: P50 de |p − r| / r en las parejas. Horas = resistencia (nado + bici + carrera); sesgo + = se pasa. Copia = propuestas idénticas a la sesión de N del mismo día.`,
    `## Resumen`,
    [
      `| variante | válidas | acierto | acierto resistencia | acierto sobre emparejadas | molde | err. duración P50 | err. distancia P50 | err. horas vs suyas | sesgo horas | err. horas vs objetivo | copia | faltan/sobran |`,
      `|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
      ...filas,
    ].join("\n"),
    `## Violaciones de doctrina (contra la sesión de N del mismo día y deporte)`,
    [
      `| quién | sesiones de resistencia | legibles | salto > techo | zonas cambiadas en suave | ilegibles | bici/carrera sin duración |`,
      `|---|---|---|---|---|---|---|`,
      ...variantes.map((v) => viol(v, resumen[v]!)),
      viol("**él (su N+1, referencia)**", suyo),
    ].join("\n"),
    `## Por caso (aciertos/sesiones · horas propuestas)`,
    [
      `| caso | N→N+1 | categoría | tipos | horas N → suyas (objetivo) | ${variantes.join(" | ")} |`,
      `|---|---|---|---|---|${variantes.map(() => "---").join("|")}|`,
      ...tablaCasos,
    ].join("\n"),
    ...(invalidas.length ? [`## Respuestas inválidas`, invalidas.join("\n")] : []),
    `## Atajos frente a producción`,
    `- Las semanas salen de lo que planificó él en TP (\`corpus_sesiones\` del perfil ${PERFIL_REFERENCIA.slice(0, 4)}), convertidas en huecos de texto con el conversor del importador (\`libreDeSesionPlanificada\`); la 26-oct sale del plan del grupo (la escribió él el 25-oct). Sin los nados que registra el atleta («GRUPO», aer1-3…).`,
    `- Tipo de semana y bloque: los guardados en el plan del grupo (28-sep → 26-oct-2026); antes, DERIVADOS de sus horas (descarga < 85 % de la media de las 3 previas y por debajo de la siguiente; IMPACTO = la carga antes de una descarga; bloque nuevo tras cada descarga).`,
    `- Objetivo de horas: el mapa del grupo donde lo cubre; fuera, estimado con la rampa (+4 % por semana de carga del mismo bloque, IMPACTO ×1,1).`,
    `- Fase «base» siempre; biblioteca, repertorio de formas y frecuencia: los de HOY (el repertorio y la frecuencia, solo hasta la N). Historia: 2 semanas de carga (producción mira 3). \`hoy\` = 2000-01-01 (nada es pasado). Sin cambios individuales ni ediciones.`,
  ].join("\n\n");
  escribir("resultados.md", md + "\n");
  escribirJson("resultados.json", { resumen, suyo, porCaso });

  // Los ciegos: su N+1 y cada propuesta válida, barajadas, sin etiqueta.
  const claveCiegos: Record<string, Record<string, string>> = {};
  for (const c of casos) {
    const k = String(c.caso);
    const opciones: Array<{ origen: string; sesiones: SesionDelBanco[] }> = [
      { origen: "real", sesiones: clave[k]!.sesiones.map((s) => ({ dia: s.dia, disciplina: s.disciplina, texto: s.texto, duracion_s: s.duracion_s, distancia_m: s.distancia_m })) },
    ];
    for (const v of variantes) {
      const r = respuestas.get(v)!.get(k);
      const val = r && !r.error ? validarRespuesta(r.crudo) : null;
      if (val?.ok) opciones.push({ origen: v, sesiones: val.sesiones.map((s) => ({ dia: s.dia, disciplina: s.disciplina, texto: s.texto, duracion_s: s.duracion_s, distancia_m: s.distancia_m })) });
    }
    const barajadas = barajar(opciones, c.caso);
    const etiquetas = barajadas.map((_, i) => `P${i + 1}`);
    claveCiegos[k] = Object.fromEntries(barajadas.map((o, i) => [etiquetas[i]!, o.origen]));
    escribirJson(`ciegos-${k}.json`, {
      caso: c.caso,
      instrucciones: "Cada propuesta es una semana N+1 posible para el grupo. Juzga cuál escribiría el entrenador y si sigue su doctrina (prompt-K.md). Una de ellas es la que escribió él.",
      semanaN: { lunes: c.n.lunes, tipo: c.n.tipo, sesiones: c.n.sesiones.map((s) => ({ dia: s.dia, disciplina: s.disciplina, texto: s.texto, duracion_s: s.duracion_s, distancia_m: s.distancia_m })) },
      siguiente: { lunes: c.siguiente.lunes, tipo: c.siguiente.tipo, mismoBloque: c.siguiente.mismoBloque, objetivoHoras: c.siguiente.objetivo.total },
      propuestas: barajadas.map((o, i) => ({ id: etiquetas[i], horasResistencia: r2(horasDeResistencia(o.sesiones)), sesiones: o.sesiones })),
    });
  }
  escribirJson("clave-ciegos.json", claveCiegos);
  console.log(md.split("## Por caso")[0]);
}

/* ─── main ───────────────────────────────────────────────────────────────── */

async function main() {
  const sub = process.argv[2];
  mkdirSync(SALIDA, { recursive: true });
  if (sub === "casos") return casos();
  if (sub === "copiar") return copiar();
  if (sub === "codigo") return codigo();
  if (sub === "puntuar") return puntuar();
  console.error("Uso: progresion-semana-bucle.ts casos | copiar | codigo | puntuar");
  process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
