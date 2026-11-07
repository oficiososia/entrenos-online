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
 * Subcomandos (salida en `scripts/eval/_bucle/progresion/`, o en `--dir <d>`
 * para copiar / codigo / puntuar / pares):
 *   casos    Lee (SOLO LECTURA) lo que planificó él en TrainingPeaks al grupo
 *            Adarraga (`corpus_sesiones` del perfil de referencia, nov-2024 →
 *            oct-2026; la 26-oct, de `group_plan_slots`, que la trae entera),
 *            saca ≥10 pares (N, N+1) de semanas de carga seguidas y escribe
 *            `casos.json` (lo que ve quien propone), `clave.json` (SU N+1,
 *            aparte) y `prompt-K.md` (lo que recibiría una llamada de producción).
 *            Banco v1: los 12 de siempre (las rondas anteriores se comparan ahí).
 *   casos --banco v2
 *            TODOS los pares válidos (las mismas reglas), repartidos con semilla
 *            fija y por tramos de semanas contiguas en `_bucle/progresion-v2/ajuste/`
 *            (~60 %, el que se mira para afinar) y `.../prueba/` (~40 %, el que
 *            NUNCA se mira para afinar: solo da la nota), mismo formato, más
 *            `progresion-v2/reparto.json` (qué par va a cada montón y por qué).
 *            Incluye los D→C (N = la descarga, N+1 = la primera carga del bloque
 *            nuevo; historia hasta la base del bloque anterior). LO REPARTIDO NO
 *            SE MUEVE: con un `reparto.json` ya escrito, cada par conserva su
 *            montón y su número; lo nuevo se añade al final.
 *            El reparto vive en `progresion-banco-v2.ts`.
 *   copiar   La base tonta: la N tal cual como N+1 → `respuestas-copiar.json`.
 *   codigo   El motor de hoy (`planDeDuplicarHuecos` con
 *            `progresionDeTextosDelGrupo`, el volumen de la semana y las formas,
 *            montado como `leerYPlanificar`) → `respuestas-codigo.json`, y el
 *            `prompt-K-hibrido.md` (el mismo prompt + la propuesta del código).
 *   puntuar  Puntúa cada `respuestas-<variante>` presente contra la clave
 *            (`lib/periodization/evaluar-progresion-semana.ts`) →
 *            `resultados.md` + `resultados.json` (con un resumen por tipo de
 *            semana: CARGA / IMPACTO / bloque nuevo / test), y los ciegos para un
 *            juez: `ciegos-K.json` (su N+1 y cada propuesta, barajadas con
 *            semilla K, sin etiqueta) y `clave-ciegos.json`. Cada ciego va
 *            AISLADO: lleva la doctrina, la historia, la N y el objetivo, así el
 *            juez no abre ningún `prompt-*.md` ni otro caso.
 *   pares    `--viejo <respuestas> --nuevo <respuestas> [--semilla s] [--salida pares]`:
 *            duelos ciegos A/B por caso (aislados como los ciegos) en
 *            `<dir>/<salida>/par-K.json`, con la posición al azar con semilla y
 *            la clave aparte en `<dir>/clave-<salida>.json`. Las respuestas: un
 *            `{casos:{K:[…]}}` o un directorio de `caso-K.json`.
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
 *   … casos --banco v2
 *   … codigo --dir scripts/eval/_bucle/progresion-v2/prueba      (o `--dir progresion-v2/prueba`)
 *   … pares --dir progresion-v2/ajuste --viejo <viejo.json> --nuevo respuestas-codigo.json
 */

import "./shims/server-only-stub.cjs";

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import {
  barajar,
  esResistencia,
  horasDeResistencia,
  prng,
  puntuarCaso,
  resumirVariante,
  validarRespuesta,
  type PuntuacionDeCaso,
  type ResumenDeVariante,
  type SesionDelBanco,
} from "@/lib/periodization/evaluar-progresion-semana";
import { DOCTRINA, hm, objetivoDeLaSemana, promptDeLaProgresion, type ObjetivoDeLaSemana } from "@/lib/ai/progresion-semana-prompt";
import { repartirEnMontones, TIPOS_DE_SEMANA, type Monton, type ParDelBanco, type TipoDeSemana } from "./progresion-banco-v2";
import { jsonDelModelo, sesionDeLaCopia, sesionDelLibre } from "@/lib/ai/progresion-semana-revision";
import { shiftIso } from "@/lib/periodization/utils";
import { bloqueAnteriorDe } from "@/lib/periodization/duplicate-week";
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
  semanasQueLeeLaProgresion,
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
  /* Solo en el banco v2: */
  /** El lunes de la N (el id estable del par; el número de caso cambia con el montón). */
  id?: string;
  tipoSemana?: TipoDeSemana;
  temporada?: number;
  /** Alguna sesión de SU N+1 es un test. */
  test?: boolean;
  monton?: Monton;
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

const leerJson = <T>(dir: string, f: string): T => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as T;
const escribir = (dir: string, f: string, contenido: string) => writeFileSync(path.join(dir, f), contenido);
const escribirJson = (dir: string, f: string, v: unknown) => escribir(dir, f, JSON.stringify(v, null, 2) + "\n");

/** El valor de una opción `--nombre valor` de la línea de órdenes. */
function opcion(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** `--dir`: ruta tal cual (absoluta o desde el cwd) o relativa a `scripts/eval/_bucle/`; sin él, el banco de los 12. */
function dirDeTrabajo(): string {
  const d = opcion("dir");
  if (!d) return SALIDA;
  const tal = path.resolve(process.cwd(), d);
  if (existsSync(tal)) return tal;
  const enBucle = path.resolve(process.cwd(), "scripts/eval/_bucle", d);
  if (existsSync(enBucle)) return enBucle;
  throw new Error(`--dir ${d}: no existe (ni desde el cwd ni en scripts/eval/_bucle/)`);
}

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

/** Un par candidato (N, N+1): índice de la N, su categoría y los índices de su historia. */
interface Candidato {
  i: number;
  categoria: string;
  historia: number[];
}

interface Corpus {
  semanas: SemanaDelCaso[];
  candidatos: Candidato[];
  mapa: Record<string, HorasPorDisciplina> | null;
  bloqueadas: string[];
}

const esCarga = (s: SemanaDelCaso | undefined) => !!s && (s.tipo === "CARGA" || s.tipo === "IMPACTO");

/** Las semanas seguidas de DESDE a la 26-oct (tipo y bloque) y TODOS los pares válidos. SOLO LECTURA. */
async function leerSemanasYCandidatos(): Promise<Corpus> {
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
  const esDescargaOIrregular = (s: SemanaDelCaso) => !esCarga(s);

  // Los candidatos: N y N+1 de carga seguidas, con historia de 2 cargas en las 5 semanas anteriores.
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

  // El objetivo de horas: el mapa del grupo donde lo hay.
  let mapa: Record<string, HorasPorDisciplina> | null = null;
  try {
    const { horasDelMapaDelGrupo } = await import("@/lib/grupos/volumen-de-la-semana-queries");
    mapa = await horasDelMapaDelGrupo(sb as unknown as SupabaseLike, GRUPO_ADARRAGA, PLAN_ADARRAGA, "2026-11-02");
  } catch (e) {
    console.warn("⚠ el mapa del grupo no se lee; todo el objetivo será estimado:", (e as Error).message);
  }
  return { semanas, candidatos, mapa, bloqueadas };
}

/** El caso (lo que ve quien propone) y su clave (SU N+1) de un candidato. */
function montarCaso(corpus: Corpus, c: Candidato, caso: number): { caso: Caso; clave: ClaveDeCaso } {
  const { semanas, mapa } = corpus;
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
  return {
    caso: {
      caso,
      categoria: c.categoria,
      historia: c.historia.map((h) => semanas[h]!),
      n,
      siguiente: { lunes: s.lunes, tipo: s.tipo, tipoFuente: s.tipoFuente, mismoBloque, objetivo },
      motor,
    },
    clave: { lunes: s.lunes, tipo: s.tipo, horasResistencia: s.horasResistencia, sesiones: s.sesiones },
  };
}

function escribirBanco(dir: string, salida: Caso[], clave: Record<string, ClaveDeCaso>, extra: Record<string, unknown> = {}) {
  mkdirSync(dir, { recursive: true });
  escribirJson(dir, "casos.json", { generado: new Date().toISOString(), perfil: PERFIL_REFERENCIA.slice(0, 4), ...extra, casos: salida });
  escribirJson(dir, "clave.json", clave);
  for (const c of salida) escribir(dir, `prompt-${c.caso}.md`, promptDeLaProgresion(c));
}

function listarCasos(salida: Caso[], clave: Record<string, ClaveDeCaso>) {
  for (const c of salida) {
    console.log(
      `  ${c.caso}. ${c.n.lunes} → ${c.siguiente.lunes}  ${c.categoria.padEnd(13)} ${c.n.tipo}→${c.siguiente.tipo} (${c.n.tipoFuente})  ` +
        `${hm(c.n.horasResistencia)} → su ${hm(clave[String(c.caso)]!.horasResistencia)} · objetivo ${hm(c.siguiente.objetivo.total)} (${c.siguiente.objetivo.fuente})`,
    );
  }
}

/** Banco v1: los 12 de siempre (4 del plan del grupo + cupo por categoría repartido en el tiempo). */
async function casos() {
  const corpus = await leerSemanasYCandidatos();
  const { semanas, candidatos } = corpus;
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

  const salida: Caso[] = [];
  const clave: Record<string, ClaveDeCaso> = {};
  elegidos.forEach((c, k) => {
    const m = montarCaso(corpus, c, k + 1);
    salida.push(m.caso);
    clave[String(k + 1)] = m.clave;
  });
  escribirBanco(SALIDA, salida, clave);
  console.log(`casos: ${salida.length} · semanas ${semanas.length} (REC ${semanas.filter((s) => s.tipo === "REC").length}, IRREG ${semanas.filter((s) => s.tipo === "IRREG").length}) · candidatos ${candidatos.length}`);
  listarCasos(salida, clave);
  if (corpus.bloqueadas.length) console.log("escrituras bloqueadas:", corpus.bloqueadas);
}

/* ─── 1b. casos --banco v2 ───────────────────────────────────────────────── */

const SALIDA_V2 = path.resolve(process.cwd(), "scripts/eval/_bucle/progresion-v2");
/** ⚠️ La semilla del reparto AJUSTE / PRUEBA: NO se cambia (cambiarla mezcla los montones). */
const SEMILLA_REPARTO = 20261107;
const FRACCION_PRUEBA = 0.4;
/** Un tramo de carga más largo se parte en unidades de reparto de este tamaño como mucho. */
const MAX_SEMANAS_POR_UNIDAD = 6;
/**
 * La temporada de un par, por el lunes de su N: la 2.ª empieza tras el parón de
 * septiembre de 2025 (última carga de la 1.ª: 1-sep; primera de la 2.ª: 29-sep).
 */
const TEMPORADA_2_DESDE = "2025-09-15";
/** Una semana de test: alguna sesión de SU N+1 lo dice. */
const ES_TEST = /\btests?\b/i;

/** El tipo de semana de un caso (la N+1 que se propone): tras descarga, IMPACTO, bloque nuevo o CARGA. */
function tipoDelCaso(c: Pick<Caso, "categoria" | "siguiente"> & { tipoSemana?: string }): TipoDeSemana {
  if (c.tipoSemana) return c.tipoSemana as TipoDeSemana;
  if (c.categoria === "D→C") return "tras descarga";
  if (!c.siguiente.mismoBloque || c.categoria === "C→C tras REC") return "bloque nuevo";
  if (c.categoria === "C→I") return "IMPACTO";
  return "CARGA";
}
const esSemanaDeTest = (sesiones: readonly SesionDelCaso[]) => sesiones.some((s) => ES_TEST.test(s.texto) || ES_TEST.test(s.titulo_tp ?? ""));

/**
 * Los pares D→C: N = la semana de DESCARGA (REC) y N+1 = la primera CARGA del
 * bloque nuevo, la que ejercita «bloque nuevo tras una descarga → punto medio
 * entre la base y el impacto del bloque anterior» (`bloqueAnteriorDe`). Su
 * historia es la que lee el motor en producción (`semanasQueLeeLaProgresion`:
 * las 3 de carga anteriores y la base y el impacto del bloque anterior), así
 * llega hasta la base. Solo si ese bloque anterior tiene base e impacto distintos.
 */
function candidatosTrasDescarga(semanas: readonly SemanaDelCaso[]): { candidatos: Candidato[]; sinBloqueAnterior: string[] } {
  const delGrupo: SemanaDelPlanDelGrupo[] = semanas.map((x) => ({
    id: `w-${x.lunes}`,
    weekStart: x.lunes,
    microcycleType: x.tipo === "IRREG" ? "REC" : x.tipo,
    mesocycleId: x.bloque,
    descarga: !esCarga(x),
    fase: "base",
  }));
  const paraDuplicar = semanas.map((x) => ({
    id: `w-${x.lunes}`,
    week_start: x.lunes,
    mesocycle_id: x.bloque,
    deload: !esCarga(x),
    entrada: x.tipo === "ENTRADA",
    impacto: x.tipo === "IMPACTO",
  }));
  const candidatos: Candidato[] = [];
  const sinBloqueAnterior: string[] = [];
  for (let i = 1; i < semanas.length - 1; i++) {
    const n = semanas[i]!;
    const s = semanas[i + 1]!;
    if ((n.tipo !== "REC" && n.tipo !== "RECU") || s.tipo !== "CARGA") continue;
    if (s.lunes > SEMANA_DEL_PLAN_COMO_VERDAD) continue;
    const ba = bloqueAnteriorDe(paraDuplicar, s.lunes);
    if (!ba) {
      sinBloqueAnterior.push(n.lunes);
      continue;
    }
    const leidas = semanasQueLeeLaProgresion(delGrupo, delGrupo[i]!, [delGrupo[i + 1]!]);
    const historia = leidas.map((x) => semanas.findIndex((y) => y.lunes === x.weekStart)).sort((a, b) => a - b);
    if (historia.length < HISTORIA || !historia.includes(semanas.findIndex((y) => y.lunes === ba.base))) {
      sinBloqueAnterior.push(n.lunes);
      continue;
    }
    candidatos.push({ i, categoria: "D→C", historia });
  }
  return { candidatos, sinBloqueAnterior };
}

interface RepartoGuardado {
  semilla: number;
  intentoElegido: number;
  puntuacion: number;
  pares: Array<{ n: string; monton: Monton | "fuera"; caso: number | null; porque?: string; añadido?: string }>;
}

async function casosV2() {
  const corpus = await leerSemanasYCandidatos();
  const { semanas, candidatos } = corpus;
  // La unidad de reparto: el tramo de semanas de carga contiguas (cambia en cada
  // descarga/irregular); los tramos de más de MAX_SEMANAS_POR_UNIDAD se parten en
  // trozos contiguos casi iguales (si no, un tramo de 10 semanas decide medio banco).
  const unidadDe: number[] = semanas.map(() => -1);
  let u = 0;
  for (let i = 0; i < semanas.length; ) {
    if (!esCarga(semanas[i])) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < semanas.length && esCarga(semanas[j])) j += 1;
    const trozos = Math.ceil((j - i) / MAX_SEMANAS_POR_UNIDAD);
    for (let k = i; k < j; k++) unidadDe[k] = u + Math.floor(((k - i) * trozos) / (j - i));
    u += trozos;
    i = j;
  }
  // Los 12 del banco v1 ya se han mirado al afinar el motor: van siempre al AJUSTE.
  let yaVistos = new Set<string>();
  try {
    yaVistos = new Set(leerJson<{ casos: Caso[] }>(SALIDA, "casos.json").casos.map((c) => c.n.lunes));
  } catch {
    console.warn("⚠ no se lee el banco v1 (progresion/casos.json): ningún par se marca como ya visto");
  }
  const aPar = (c: Candidato, unidad: number): ParDelBanco => {
    const m = montarCaso(corpus, c, 0);
    return {
      id: semanas[c.i]!.lunes,
      unidad,
      tipo: tipoDelCaso(m.caso),
      temporada: semanas[c.i]!.lunes >= TEMPORADA_2_DESDE ? 2 : 1,
      test: esSemanaDeTest(m.clave.sesiones),
      vistas: [...c.historia, c.i],
      verdad: c.i + 1,
      yaVisto: yaVistos.has(semanas[c.i]!.lunes),
    };
  };
  const pares: ParDelBanco[] = candidatos.map((c) => aPar(c, unidadDe[c.i]!));
  const reparto = repartirEnMontones(pares, SEMILLA_REPARTO, FRACCION_PRUEBA);

  // LO YA REPARTIDO NO SE MUEVE: si hay `reparto.json`, manda él (montón y número de caso).
  const rutaReparto = path.join(SALIDA_V2, "reparto.json");
  const previo = existsSync(rutaReparto) ? (JSON.parse(readFileSync(rutaReparto, "utf8")) as RepartoGuardado) : null;
  const montonDe = new Map<string, Monton | "fuera">();
  const casoDe = new Map<string, number>();
  const motivoDe = new Map<string, string>();
  const añadidoDe = new Map<string, string>();
  if (previo) {
    for (const p of previo.pares) {
      montonDe.set(p.n, p.monton);
      if (p.caso != null) casoDe.set(p.n, p.caso);
      if (p.porque && p.monton === "fuera") motivoDe.set(p.n, p.porque);
      if (p.añadido) añadidoDe.set(p.n, p.añadido);
    }
    const distintos = pares.filter((p) => montonDe.has(p.id) && montonDe.get(p.id) !== reparto.monton.get(p.id));
    const nuevos = pares.filter((p) => !montonDe.has(p.id));
    if (distintos.length) console.warn(`⚠ el reparto recalculado difiere del guardado en ${distintos.length} pares: manda el guardado`);
    if (nuevos.length) console.warn(`⚠ ${nuevos.length} pares de carga no estaban en reparto.json (¿cambió el corpus?): quedan FUERA`, nuevos.map((p) => p.id));
    for (const p of nuevos) {
      montonDe.set(p.id, "fuera");
      motivoDe.set(p.id, "no estaba en el reparto guardado (lo repartido no se mueve)");
    }
  } else {
    for (const m of ["ajuste", "prueba"] as const) {
      let k = 0;
      for (const p of pares) if (reparto.monton.get(p.id) === m) casoDe.set(p.id, ++k);
    }
    for (const p of pares) {
      montonDe.set(p.id, reparto.monton.get(p.id)!);
      const mot = reparto.motivoFuera.get(p.id);
      if (mot) motivoDe.set(p.id, mot);
    }
  }

  // LOS D→C, AÑADIDOS al final de su montón (numerados a continuación), con la misma lógica:
  // su unidad = la de su N+1; van al montón de su unidad (o, si su unidad no tiene ninguno, al que
  // no choque, buscando el 40 % en PRUEBA); si chocan con un par del otro montón, FUERA (nunca se mueve otro).
  const dc = candidatosTrasDescarga(semanas);
  const paresDC = dc.candidatos.map((c) => aPar(c, unidadDe[c.i + 1]!));
  const todos = [...pares, ...paresDC];
  const delMonton = (m: Monton) => todos.filter((p) => montonDe.get(p.id) === m);
  const montonDeLaUnidad = (un: number) => {
    const ms = new Set(pares.filter((p) => p.unidad === un && montonDe.get(p.id) !== "fuera").map((p) => montonDe.get(p.id) as Monton));
    return ms.size === 1 ? [...ms][0]! : null;
  };
  const seVen = (p: ParDelBanco, q: ParDelBanco) => q.vistas.includes(p.verdad) || p.vistas.includes(q.verdad);
  // Entre dos D→C que se ven, la frontera la paga el AJUSTE: primero los de unidad en PRUEBA, después los libres.
  const prioridad = (p: ParDelBanco) => ({ prueba: 0, libre: 1, ajuste: 2 })[montonDeLaUnidad(p.unidad) ?? "libre"];
  const nuevosDC = paresDC.filter((p) => !montonDe.has(p.id)); // los ya añadidos en una vuelta anterior no se mueven
  for (const p of [...nuevosDC].sort((a, b) => prioridad(a) - prioridad(b) || a.verdad - b.verdad)) {
    const fijo = montonDeLaUnidad(p.unidad);
    const enPruebaDC = paresDC.filter((x) => montonDe.get(x.id) === "prueba").length;
    const dentroDC = paresDC.filter((x) => montonDe.get(x.id) === "prueba" || montonDe.get(x.id) === "ajuste").length;
    const opciones: Monton[] = fijo ? [fijo] : enPruebaDC < FRACCION_PRUEBA * (dentroDC + 1) ? ["prueba", "ajuste"] : ["ajuste", "prueba"];
    let elegido: Monton | null = null;
    let choque = "";
    for (const m of opciones) {
      const otro: Monton = m === "ajuste" ? "prueba" : "ajuste";
      const c = delMonton(otro).find((q) => seVen(p, q));
      const visto = m === "prueba" ? todos.find((q) => q.yaVisto && seVen(p, q)) : undefined;
      if (!c && !visto) {
        elegido = m;
        break;
      }
      choque += `${choque ? "; " : "frontera (lo repartido no se mueve): "}en ${m.toUpperCase()} se vería con ${(c ?? visto)!.id} (${c ? otro.toUpperCase() : "ya visto"})`;
    }
    añadidoDe.set(p.id, "2026-11-07 (D→C)");
    if (!elegido) {
      montonDe.set(p.id, "fuera");
      motivoDe.set(p.id, choque);
      continue;
    }
    montonDe.set(p.id, elegido);
  }
  // Numerados a continuación de su montón, por fecha.
  for (const p of nuevosDC) {
    const m = montonDe.get(p.id)!;
    if (m === "fuera") continue;
    casoDe.set(p.id, Math.max(0, ...todos.filter((q) => montonDe.get(q.id) === m && q.id !== p.id).map((q) => casoDe.get(q.id) ?? 0)) + 1);
  }

  const candidatoDe = new Map<string, Candidato>([...candidatos, ...dc.candidatos].map((c) => [semanas[c.i]!.lunes, c] as const));
  const porMonton: Record<Monton, { salida: Caso[]; clave: Record<string, ClaveDeCaso> }> = { ajuste: { salida: [], clave: {} }, prueba: { salida: [], clave: {} } };
  for (const p of todos) {
    const m = montonDe.get(p.id)!;
    if (m === "fuera") continue;
    const k = casoDe.get(p.id)!;
    const { caso, clave } = montarCaso(corpus, candidatoDe.get(p.id)!, k);
    porMonton[m].salida.push({ ...caso, id: p.id, tipoSemana: p.tipo, temporada: p.temporada, test: p.test, monton: m });
    porMonton[m].clave[String(k)] = clave;
  }
  for (const m of ["ajuste", "prueba"] as const) {
    porMonton[m].salida.sort((a, b) => a.caso - b.caso);
    const nums = porMonton[m].salida.map((c) => c.caso);
    if (nums.some((n, i) => n !== i + 1)) throw new Error(`${m}: números de caso no correlativos (${nums.join(",")})`);
    escribirBanco(path.join(SALIDA_V2, m), porMonton[m].salida, porMonton[m].clave, {
      banco: "v2",
      monton: m,
      aviso:
        m === "prueba"
          ? "PRUEBA: NUNCA se mira para afinar el motor; solo da la nota."
          : "AJUSTE: el montón que se mira para mejorar el motor.",
    });
  }

  // reparto.json: qué semanas van a cada montón y por qué.
  const cuenta = (m: Monton | "fuera", f: (p: ParDelBanco) => boolean = () => true) => todos.filter((p) => montonDe.get(p.id) === m && f(p)).length;
  const desglose = (m: Monton | "fuera") => ({
    pares: cuenta(m),
    porTipo: Object.fromEntries(TIPOS_DE_SEMANA.map((t) => [t, cuenta(m, (p) => p.tipo === t)])),
    porTemporada: Object.fromEntries([1, 2].map((t) => [String(t), cuenta(m, (p) => p.temporada === t)])),
    test: cuenta(m, (p) => p.test),
    yaVistos: cuenta(m, (p) => p.yaVisto),
  });
  const unidades = [...new Set(todos.map((p) => p.unidad))].sort((a, b) => a - b).map((un) => {
    const ix = semanas.flatMap((_, i) => (unidadDe[i] === un ? [i] : []));
    return {
      unidad: un,
      monton: montonDeLaUnidad(un),
      semanasDeCarga: { desde: semanas[ix[0]!]!.lunes, hasta: semanas[ix[ix.length - 1]!]!.lunes, n: ix.length },
      pares: todos.filter((p) => p.unidad === un).map((p) => p.id),
    };
  });
  const unidadTxt = (un: number) => {
    const x = unidades.find((y) => y.unidad === un)!;
    return `su unidad ${un} (${x.semanasDeCarga.desde} → ${x.semanasDeCarga.hasta})`;
  };
  escribirJson(SALIDA_V2, "reparto.json", {
    generado: new Date().toISOString(),
    semilla: previo?.semilla ?? SEMILLA_REPARTO,
    intentoElegido: previo?.intentoElegido ?? reparto.intento,
    puntuacion: previo?.puntuacion ?? r2(reparto.puntuacion),
    fraccionPrueba: FRACCION_PRUEBA,
    temporada2Desde: TEMPORADA_2_DESDE,
    como: [
      "Todos los pares (N, N+1) válidos del corpus: N y N+1 de carga (CARGA/IMPACTO) seguidas, con 2 semanas de carga de historia en las 5 anteriores (las reglas del banco v1).",
      "Unidad de reparto = tramo de semanas de carga contiguas entre dos descargas/irregulares (los de más de 6 semanas, partidos en trozos contiguos casi iguales). Cada unidad va entera a un montón, al azar con la semilla; de 4000 repartos se queda el que mejor estratifica (tipo de semana × temporada, test) cerca del 40 % en PRUEBA, con CARGA, IMPACTO, bloque nuevo y las dos temporadas en los dos montones.",
      "Ya vistos: los 12 pares del banco v1 (progresion/casos.json) se han mirado al afinar el motor ronda tras ronda; su tramo entero va al AJUSTE y ningún par de PRUEBA puede verlos ni ser visto por ellos (si chocan, sale el de PRUEBA).",
      "Frontera: un par del AJUSTE que ve (historia o N) la verdad de un par de PRUEBA, o cuya verdad ve uno de PRUEBA, se queda FUERA (la frontera la paga el AJUSTE, salvo con los ya vistos).",
      "Tipo de semana: IMPACTO = la N+1 es IMPACTO; bloque nuevo = la N es la primera de carga tras una descarga (C→C tras REC) o la N+1 cambia de bloque; tras descarga = la N ES la descarga (D→C); CARGA = el resto. Test = alguna sesión de SU N+1 dice «test».",
      "LO REPARTIDO NO SE MUEVE: con un reparto.json ya escrito, cada par conserva su montón y su número de caso; lo nuevo se añade al final de su montón.",
      "D→C (añadidos el 7-nov-2026): N = la descarga (REC), N+1 = la primera CARGA del bloque nuevo; su historia es la que lee el motor (`semanasQueLeeLaProgresion`: las 3 de carga anteriores + la base y el impacto del bloque anterior), así llega hasta la base. Su unidad es la de su N+1: van al montón de esa unidad; si su historia (el bloque anterior entero) choca con un par del otro montón, quedan FUERA.",
    ],
    resumen: { total: todos.length, ajuste: desglose("ajuste"), prueba: desglose("prueba"), fuera: desglose("fuera") },
    dcSinBloqueAnterior: dc.sinBloqueAnterior,
    unidades,
    pares: todos.map((p) => {
      const m = montonDe.get(p.id)!;
      return {
        n: p.id,
        n1: semanas[p.verdad]!.lunes,
        categoria: candidatoDe.get(p.id)!.categoria,
        tipo: p.tipo,
        temporada: p.temporada,
        test: p.test,
        yaVisto: p.yaVisto,
        unidad: p.unidad,
        monton: m,
        caso: m === "fuera" ? null : casoDe.get(p.id)!,
        ...(añadidoDe.has(p.id) ? { añadido: añadidoDe.get(p.id) } : {}),
        porque: m === "fuera" ? motivoDe.get(p.id) : `${unidadTxt(p.unidad)} va en ${m.toUpperCase()}`,
      };
    }),
  });

  console.log(`banco v2: ${todos.length} pares (${pares.length} de carga + ${paresDC.length} D→C; ${dc.sinBloqueAnterior.length} descargas sin bloque anterior medible) · semanas ${semanas.length} · unidades ${unidades.length}${previo ? " · reparto guardado respetado" : ""}`);
  for (const m of ["ajuste", "prueba", "fuera"] as const) {
    const d = desglose(m);
    console.log(`  ${m.padEnd(6)} ${String(d.pares).padStart(3)} · ${TIPOS_DE_SEMANA.map((t) => `${t} ${d.porTipo[t]}`).join(" · ")} · temporadas ${d.porTemporada["1"]}/${d.porTemporada["2"]} · test ${d.test} · ya vistos ${d.yaVistos}`);
  }
  for (const p of paresDC) console.log(`  D→C ${p.id} → ${semanas[p.verdad]!.lunes}: ${montonDe.get(p.id)}${montonDe.get(p.id) === "fuera" ? ` (${motivoDe.get(p.id)})` : ` caso ${casoDe.get(p.id)}`} · historia ${p.vistas.length - 1} semanas`);
  if (corpus.bloqueadas.length) console.log("escrituras bloqueadas:", corpus.bloqueadas);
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

function copiar(dir: string) {
  const { casos } = leerJson<{ casos: Caso[] }>(dir, "casos.json");
  const out: Record<string, SesionDelBanco[]> = {};
  for (const c of casos) out[String(c.caso)] = c.n.sesiones.map((s) => aRespuesta(s, "igual (copia)"));
  escribirJson(dir, "respuestas-copiar.json", { variante: "copiar", casos: out });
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

async function codigo(dir: string) {
  const { casos } = leerJson<{ casos: Caso[] }>(dir, "casos.json");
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
      puntoMedio: d.nuevos.filter((n) => n.porQue === "punto medio").length,
    };
    escribir(dir, `prompt-${c.caso}-hibrido.md`, promptDeLaProgresion(c, out[String(c.caso)]));
    const pm = d.nuevos.filter((n) => n.porQue === "punto medio").length;
    console.log(`  ${c.caso}. ${c.n.lunes}→${c.siguiente.lunes}: ${out[String(c.caso)]!.length} sesiones · progresadas ${d.progresados} · enlaces ${enlaces.size} · series ${series.size}${pm ? ` · punto medio ${pm}` : ""}`);
  }
  escribirJson(dir, "respuestas-codigo.json", { variante: "codigo", casos: out, trazas });
  if (bloqueadas.length) console.log("escrituras bloqueadas:", bloqueadas);
}

/* ─── 4. puntuar ─────────────────────────────────────────────────────────── */

type Crudas = Map<string, { crudo: unknown; error?: string }>;

/** Las respuestas de UNA variante: un `{casos:{K:[…]}}` o un directorio de `caso-K.json` (el array). */
function leerRespuestasDe(ruta: string): Crudas {
  const porCaso: Crudas = new Map();
  if (statSync(ruta).isDirectory()) {
    for (const g of readdirSync(ruta)) {
      const k = g.match(/^caso-(\d+)\.json$/)?.[1];
      if (!k) continue;
      const j = jsonDelModelo(readFileSync(path.join(ruta, g), "utf8"));
      porCaso.set(k, j.ok ? { crudo: j.valor } : { crudo: null, error: j.error });
    }
  } else {
    const j = JSON.parse(readFileSync(ruta, "utf8")) as { casos?: Record<string, unknown> };
    for (const [k, v] of Object.entries(j.casos ?? {})) porCaso.set(k, { crudo: v });
  }
  return porCaso;
}

/** Las respuestas de cada variante del directorio: `respuestas-<v>.json` o `respuestas-<v>/caso-K.json`. */
function leerRespuestas(dir: string): Map<string, Crudas> {
  const out = new Map<string, Crudas>();
  for (const f of readdirSync(dir)) {
    const m = f.match(/^respuestas-(.+?)(\.json)?$/);
    if (!m) continue;
    const ruta = path.join(dir, f);
    if (!m[2] && !statSync(ruta).isDirectory()) continue;
    out.set(m[1]!, leerRespuestasDe(ruta));
  }
  return out;
}

const sesionParaElJuez = (s: SesionDelBanco & { titulo_tp?: string | null }) => ({
  dia: s.dia,
  disciplina: s.disciplina,
  texto: s.texto,
  ...(s.titulo_tp ? { titulo_tp: s.titulo_tp } : {}),
  duracion_s: s.duracion_s,
  distancia_m: s.distancia_m,
});
const semanaParaElJuez = (s: SemanaDelCaso) => ({ lunes: s.lunes, tipo: s.tipo, horasResistencia: s.horasResistencia, sesiones: s.sesiones.map(sesionParaElJuez) });

/** Todo lo que un juez necesita de UN caso (así no abre ningún prompt ni otro caso). */
function contextoDelJuez(c: Caso) {
  const o = c.siguiente.objetivo;
  return {
    doctrina: DOCTRINA,
    historia: c.historia.map(semanaParaElJuez),
    semanaN: semanaParaElJuez(c.n),
    siguiente: {
      lunes: c.siguiente.lunes,
      tipo: c.siguiente.tipo,
      mismoBloque: c.siguiente.mismoBloque,
      objetivoHoras: o.total,
      objetivo: { total: o.total, porDisciplina: o.porDisciplina, explicacion: o.explicacion },
    },
  };
}

const sesionesLimpias = (ss: readonly SesionDelBanco[]) =>
  ss.map((s) => ({ dia: s.dia, disciplina: s.disciplina, texto: s.texto, duracion_s: s.duracion_s, distancia_m: s.distancia_m }));

const esTestDelCaso = (c: Caso, real: ClaveDeCaso) => c.test ?? esSemanaDeTest(real.sesiones);

function puntuar(dir: string) {
  const banco = leerJson<{ casos: Caso[]; banco?: string; monton?: string }>(dir, "casos.json");
  const { casos } = banco;
  const clave = leerJson<Record<string, ClaveDeCaso>>(dir, "clave.json");
  const respuestas = leerRespuestas(dir);
  const variantes = [...respuestas.keys()].sort((a, b) => (a === "codigo" ? -1 : b === "codigo" ? 1 : a.localeCompare(b)));
  if (variantes.length === 0) throw new Error("No hay ninguna respuestas-<variante> en " + dir);

  const porCaso: Record<string, Record<string, (PuntuacionDeCaso & { valida: true }) | { valida: false; errores: string[] }>> = {};
  for (const v of variantes) {
    for (const c of casos) {
      const k = String(c.caso);
      const real = clave[k]!;
      const r = respuestas.get(v)!.get(k);
      const val = r?.error ? ({ ok: false, errores: [r.error] } as const) : r ? validarRespuesta(r.crudo) : ({ ok: false, errores: ["sin respuesta"] } as const);
      porCaso[k] ??= {};
      porCaso[k]![v] = val.ok
        ? { ...puntuarCaso({ n: c.n.sesiones, reales: real.sesiones, propuestas: val.sesiones, horasObjetivo: c.siguiente.objetivo.total }), valida: true }
        : { valida: false, errores: [...val.errores] };
    }
  }
  /** El resumen de una variante sobre un subconjunto de casos (los inválidos cuentan como fallo entero). */
  const resumirSobre = (v: string, sub: readonly Caso[]): ResumenDeVariante => {
    const ps: PuntuacionDeCaso[] = [];
    let realesInv = 0;
    let realesResInv = 0;
    for (const c of sub) {
      const k = String(c.caso);
      const p = porCaso[k]![v]!;
      if (p.valida) ps.push(p);
      else {
        realesInv += clave[k]!.sesiones.length;
        realesResInv += clave[k]!.sesiones.filter((s) => esResistencia(s.disciplina)).length;
      }
    }
    return resumirVariante(sub.length, ps, realesInv, realesResInv);
  };
  const resumen: Record<string, ResumenDeVariante> = Object.fromEntries(variantes.map((v) => [v, resumirSobre(v, casos)]));
  // La referencia: SU N+1 contra su N (cuánto «viola» él la vara).
  const deEl = casos.map((c) => puntuarCaso({ n: c.n.sesiones, reales: clave[String(c.caso)]!.sesiones, propuestas: clave[String(c.caso)]!.sesiones, horasObjetivo: c.siguiente.objetivo.total }));
  const suyo = resumirVariante(casos.length, deEl);

  // Por tipo de semana (CARGA / IMPACTO / bloque nuevo, y test aparte: un caso de test cuenta también en su tipo).
  const grupos: Array<{ tipo: string; casos: Caso[] }> = [
    ...TIPOS_DE_SEMANA.map((t) => ({ tipo: t as string, casos: casos.filter((c) => tipoDelCaso(c) === t) })),
    { tipo: "test", casos: casos.filter((c) => esTestDelCaso(c, clave[String(c.caso)]!)) },
  ];
  const porTipo: Record<string, { casos: number; resumen: Record<string, ResumenDeVariante> }> = Object.fromEntries(
    grupos.map((g) => [g.tipo, { casos: g.casos.length, resumen: Object.fromEntries(variantes.map((v) => [v, resumirSobre(v, g.casos)])) }]),
  );
  const filasPorTipo = grupos.flatMap((g) =>
    g.casos.length === 0
      ? [`| ${g.tipo} | 0 | — | — | — | — | — | — | — | — | — |`]
      : variantes.map((v) => {
          const s = porTipo[g.tipo]!.resumen[v]!;
          return `| ${g.tipo} | ${g.casos.length} | ${v} | **${s.aciertos}/${s.reales} (${pct(s.aciertos / Math.max(1, s.reales))})** | ${pct(s.aciertosDeResistencia / Math.max(1, s.realesDeResistencia))} | ${pct(s.mismoMolde / Math.max(1, s.reales))} | ${pct(s.errorHorasVsReal, 1)} | ${pct(s.sesgoHoras, 1)} | ${pct(s.errorHorasVsObjetivo, 1)} | ${pct(s.copiadas / Math.max(1, s.propuestas))} | ${s.violaciones.salto_sobre_techo} |`;
        }),
  );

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
    const tipo = `${tipoDelCaso(c)}${esTestDelCaso(c, clave[k]!) ? " · test" : ""}`;
    return `| ${c.caso} | ${c.n.lunes}→${c.siguiente.lunes} | ${c.categoria} | ${tipo} | ${c.n.tipo}→${c.siguiente.tipo} | ${r1(c.n.horasResistencia)} → **${r1(clave[k]!.horasResistencia)}** (obj. ${r1(c.siguiente.objetivo.total)}, ${c.siguiente.objetivo.fuente}) | ${celdas.join(" | ")} |`;
  });
  const invalidas = variantes.flatMap((v) =>
    casos.flatMap((c) => {
      const p = porCaso[String(c.caso)]![v]!;
      return p.valida ? [] : [`- ${v}, caso ${c.caso}: ${p.errores.slice(0, 3).join("; ")}`];
    }),
  );
  const queBanco = banco.banco ? ` · banco ${banco.banco}, montón **${(banco.monton ?? "?").toUpperCase()}**` : "";
  const md = [
    `# Banco de progresión semana a semana — resultados`,
    `Generado ${new Date().toISOString().slice(0, 16).replace("T", " ")} · ${casos.length} casos (grupo Adarraga, perfil de referencia ${PERFIL_REFERENCIA.slice(0, 4)})${queBanco} · variantes: ${variantes.join(", ")}.`,
    ...(banco.monton === "prueba" ? [`> **PRUEBA**: este montón NUNCA se mira para afinar el motor; solo da la nota.`] : []),
    `Acierto = el texto normalizado de la sesión igual al suyo (emparejado por día + disciplina), sobre TODAS sus sesiones de la N+1 (lo que falta cuenta como fallo); «sobre emparejadas» se parece más al 53 % del 25-oct, que medía solo las sesiones que seguían su familia. Molde = misma forma con otros números. Errores de duración/distancia: P50 de |p − r| / r en las parejas. Horas = resistencia (nado + bici + carrera); sesgo + = se pasa. Copia = propuestas idénticas a la sesión de N del mismo día.`,
    `## Resumen`,
    [
      `| variante | válidas | acierto | acierto resistencia | acierto sobre emparejadas | molde | err. duración P50 | err. distancia P50 | err. horas vs suyas | sesgo horas | err. horas vs objetivo | copia | faltan/sobran |`,
      `|---|---|---|---|---|---|---|---|---|---|---|---|---|`,
      ...filas,
    ].join("\n"),
    `## Por tipo de semana`,
    `IMPACTO = la N+1 es IMPACTO; bloque nuevo = la N es la primera de carga tras una descarga o la N+1 cambia de bloque; tras descarga = la N ES la descarga y la N+1 la primera carga del bloque nuevo (D→C: el punto medio entre la base y el impacto del bloque anterior); CARGA = el resto. «test» = alguna sesión de SU N+1 dice test (esos casos cuentan también en su tipo).`,
    [
      `| tipo | casos | variante | acierto | acierto resistencia | molde | err. horas vs suyas | sesgo horas | err. horas vs objetivo | copia | salto > techo |`,
      `|---|---|---|---|---|---|---|---|---|---|---|`,
      ...filasPorTipo,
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
      `| caso | N→N+1 | categoría | tipo | tipos | horas N → suyas (objetivo) | ${variantes.join(" | ")} |`,
      `|---|---|---|---|---|---|${variantes.map(() => "---").join("|")}|`,
      ...tablaCasos,
    ].join("\n"),
    ...(invalidas.length ? [`## Respuestas inválidas`, invalidas.join("\n")] : []),
    `## Atajos frente a producción`,
    `- Las semanas salen de lo que planificó él en TP (\`corpus_sesiones\` del perfil ${PERFIL_REFERENCIA.slice(0, 4)}), convertidas en huecos de texto con el conversor del importador (\`libreDeSesionPlanificada\`); la 26-oct sale del plan del grupo (la escribió él el 25-oct). Sin los nados que registra el atleta («GRUPO», aer1-3…).`,
    `- Tipo de semana y bloque: los guardados en el plan del grupo (28-sep → 26-oct-2026); antes, DERIVADOS de sus horas (descarga < 85 % de la media de las 3 previas y por debajo de la siguiente; IMPACTO = la carga antes de una descarga; bloque nuevo tras cada descarga).`,
    `- Objetivo de horas: el mapa del grupo donde lo cubre; fuera, estimado con la rampa (+4 % por semana de carga del mismo bloque, IMPACTO ×1,1).`,
    `- Fase «base» siempre; biblioteca, repertorio de formas y frecuencia: los de HOY (el repertorio y la frecuencia, solo hasta la N). Historia: 2 semanas de carga (producción mira 3). \`hoy\` = 2000-01-01 (nada es pasado). Sin cambios individuales ni ediciones.`,
  ].join("\n\n");
  escribir(dir, "resultados.md", md + "\n");
  escribirJson(dir, "resultados.json", { resumen, porTipo, suyo, porCaso });

  // Los ciegos AISLADOS: su N+1 y cada propuesta válida, barajadas, sin etiqueta,
  // con TODO lo que el juez necesita de ese caso (doctrina, historia, objetivo).
  const claveCiegos: Record<string, Record<string, string>> = {};
  for (const c of casos) {
    const k = String(c.caso);
    const opciones: Array<{ origen: string; sesiones: ReturnType<typeof sesionesLimpias> }> = [{ origen: "real", sesiones: sesionesLimpias(clave[k]!.sesiones) }];
    for (const v of variantes) {
      const r = respuestas.get(v)!.get(k);
      const val = r && !r.error ? validarRespuesta(r.crudo) : null;
      if (val?.ok) opciones.push({ origen: v, sesiones: sesionesLimpias(val.sesiones) });
    }
    const barajadas = barajar(opciones, c.caso);
    const etiquetas = barajadas.map((_, i) => `P${i + 1}`);
    claveCiegos[k] = Object.fromEntries(barajadas.map((o, i) => [etiquetas[i]!, o.origen]));
    escribirJson(dir, `ciegos-${k}.json`, {
      caso: c.caso,
      instrucciones:
        "Cada propuesta es una semana N+1 posible para el grupo; una de ellas es la que escribió el entrenador. Juzga cuál escribiría él y si cada una sigue su doctrina (en `doctrina`), a la vista de su historia (`historia`, de la más antigua a la más reciente), la semana N (`semanaN`) y lo que pide la N+1 (`siguiente`). Todo lo que necesitas de este caso está en este fichero: no abras ningún otro caso ni ningún prompt.",
      ...contextoDelJuez(c),
      propuestas: barajadas.map((o, i) => ({ id: etiquetas[i], horasResistencia: r2(horasDeResistencia(o.sesiones)), sesiones: o.sesiones })),
    });
  }
  escribirJson(dir, "clave-ciegos.json", claveCiegos);
  console.log(md.split("## Violaciones")[0]);
}

/* ─── 5. pares (duelos ciegos A/B) ───────────────────────────────────────── */

/** Una ruta de respuestas: tal cual (desde el cwd) o dentro del directorio de trabajo. */
function rutaDeRespuestas(dir: string, r: string | undefined, nombre: string): string {
  if (!r) throw new Error(`pares: falta --${nombre} <respuestas.json | directorio de caso-K.json>`);
  for (const p of [path.resolve(process.cwd(), r), path.resolve(dir, r)]) if (existsSync(p)) return p;
  throw new Error(`pares: --${nombre} ${r} no existe`);
}

/**
 * Duelos ciegos A/B por caso entre dos juegos de respuestas (p. ej. el motor de
 * la ronda anterior contra el de ahora): `<salida>/par-K.json` (aislado, con
 * todo el contexto del caso) + `clave-<salida>.json` aparte. La posición de
 * cada una, al azar con semilla.
 */
function pares(dir: string) {
  const { casos } = leerJson<{ casos: Caso[] }>(dir, "casos.json");
  const rViejo = rutaDeRespuestas(dir, opcion("viejo"), "viejo");
  const rNuevo = rutaDeRespuestas(dir, opcion("nuevo"), "nuevo");
  const viejo = leerRespuestasDe(rViejo);
  const nuevo = leerRespuestasDe(rNuevo);
  const semilla = Number(opcion("semilla") ?? 7919);
  const nombre = opcion("salida") ?? "pares";
  const salida = path.join(dir, nombre);
  mkdirSync(salida, { recursive: true });
  const clave: Record<string, { A: "viejo" | "nuevo"; B: "viejo" | "nuevo"; iguales?: true } | { omitido: string }> = {};
  let escritos = 0;
  for (const c of casos) {
    const k = String(c.caso);
    const valida = (r: { crudo: unknown; error?: string } | undefined) => (!r ? null : r.error ? null : validarRespuesta(r.crudo));
    const v = valida(viejo.get(k));
    const n = valida(nuevo.get(k));
    if (!v?.ok || !n?.ok) {
      clave[k] = { omitido: `${!v?.ok ? "viejo" : ""}${!v?.ok && !n?.ok ? " y " : ""}${!n?.ok ? "nuevo" : ""} sin respuesta válida` };
      continue;
    }
    const a = sesionesLimpias(v.sesiones);
    const b = sesionesLimpias(n.sesiones);
    const nuevoPrimero = prng(semilla * 31 + c.caso)() < 0.5;
    const [pa, pb] = nuevoPrimero ? [b, a] : [a, b];
    const iguales = JSON.stringify(a) === JSON.stringify(b);
    clave[k] = { A: nuevoPrimero ? "nuevo" : "viejo", B: nuevoPrimero ? "viejo" : "nuevo", ...(iguales ? { iguales: true as const } : {}) };
    escribirJson(salida, `par-${k}.json`, {
      caso: c.caso,
      instrucciones:
        "Dos propuestas (A y B) de la semana N+1 para el grupo; ninguna es necesariamente la del entrenador. Di cuál escribiría él y cuál sigue mejor su doctrina (en `doctrina`), a la vista de su historia, la semana N y lo que pide la N+1 (`siguiente`), o si empatan. Todo lo que necesitas de este caso está en este fichero: no abras ningún otro caso ni ningún prompt.",
      ...contextoDelJuez(c),
      propuestas: [
        { id: "A", horasResistencia: r2(horasDeResistencia(pa)), sesiones: pa },
        { id: "B", horasResistencia: r2(horasDeResistencia(pb)), sesiones: pb },
      ],
    });
    escritos += 1;
  }
  const ficheroClave = `clave-${nombre}.json`;
  escribirJson(dir, ficheroClave, { viejo: path.relative(process.cwd(), rViejo), nuevo: path.relative(process.cwd(), rNuevo), semilla, pares: clave });
  const iguales = Object.values(clave).filter((x) => "iguales" in x).length;
  console.log(`pares: ${escritos} duelos en ${path.relative(process.cwd(), salida)} (${iguales} idénticos) · clave aparte en ${ficheroClave} · omitidos ${casos.length - escritos}`);
}

/* ─── main ───────────────────────────────────────────────────────────────── */

async function main() {
  const sub = process.argv[2];
  if (sub === "casos") return opcion("banco") === "v2" ? casosV2() : casos();
  const dir = dirDeTrabajo();
  if (sub === "copiar") return copiar(dir);
  if (sub === "codigo") return codigo(dir);
  if (sub === "puntuar") return puntuar(dir);
  if (sub === "pares") return pares(dir);
  console.error("Uso: progresion-semana-bucle.ts casos [--banco v2] | copiar | codigo | puntuar | pares --viejo <r> --nuevo <r>   [--dir <directorio>]");
  process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
