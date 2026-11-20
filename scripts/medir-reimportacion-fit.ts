/**
 * scripts/medir-reimportacion-fit.ts — MIDE, sobre los ZIP reales de «Export
 * Data» de TrainingPeaks que el entrenador tiene en su disco, lo que hace
 * falta saber ANTES de que la importación guarde la traza resumida de cada
 * fichero (`docs/specs/mis-rutas/REIMPORTAR-FIT-TP.md` §3.3, medidas M1-M9, y
 * la precisión de un paso sobre una traza de .FIT que pide su paso R2).
 *
 * NO ESCRIBE NADA: ni en el disco (los ZIP se abren por trozos, solo lectura,
 * sin extraer nada a ninguna carpeta) ni en la base (sin `--base` ni siquiera
 * se conecta; con `--base`, solo consultas de lectura).
 *
 * NO IMPRIME DATOS PERSONALES: ni un nombre, ni una coordenada, ni una fecha
 * de una sesión. Solo recuentos, duraciones, tamaños y diferencias. Cada
 * persona es una letra (por orden del nombre del ZIP) y cada ZIP, un número.
 *
 * Lee con LAS MISMAS funciones que la pantalla (`abrirZip`, `leerEntreno`,
 * `serieDeRegistrosFit`, `trazaResumidaDeLaSerie`, `casarEntrenos`) y, además,
 * vuelve a leer cada fichero en crudo para mirar lo que la pantalla no guarda:
 * los eventos del cronómetro y los totales de la sesión del reloj.
 *
 * QUÉ MIDE SIN BASE (lo que puede ejecutar cualquiera con los ZIP):
 *   M3 · `mov_s` de la traza (pausa = hueco de más de 10 s) contra el
 *        cronómetro del reloj (`total_timer_time`); cuántos huecos de más de
 *        10 s NO son una pausa del cronómetro (la «grabación inteligente»);
 *   M4 · la distancia final de la traza contra la de la sesión del reloj;
 *   M5 · potencia media, NP y pulso medio de la traza entera contra los de la
 *        sesión del reloj;
 *   M7 · tamaño de la traza (KB, KB por hora, vértices, las que tocan el tope);
 *   M8 · tiempo por fichero y por ZIP, y memoria;
 *   M9 · reparto (con recorrido · interior · sin GPS · GPS quieto ·
 *        multideporte · otro deporte · dañados) y lo que el primer registro se
 *        lleva con `start_time`;
 *   M1 (parte) · días con dos ficheros del mismo deporte y duración parecida
 *        (donde el casado podría cruzarlos);
 *   R2 · el detector de pasos sobre la traza resumida del fichero contra la
 *        serie a 1 s del MISMO fichero (propios y cruzados), con el porcentaje
 *        de `gps_dudoso` y `con_pausa`.
 *
 * QUÉ AÑADE `--base` (pide `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY` en el entorno; nunca se imprimen):
 *   M1 · cada fichero casa con una sesión guardada (`casarEntrenos`);
 *   M2 · el instante del fichero contra `detalle.salida.instante`;
 *   M3-M5 · lo mismo, contra las columnas de `trainingpeaks_activities` y la
 *        NP de `trainingpeaks_mmp`;
 *   M6 · las sesiones con gemela de intervals.icu: la traza del fichero contra
 *        la de icu de la misma salida (duración, distancia y el detector sobre
 *        un segmento cortado de la de icu).
 *
 * USO (sin base):
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/medir-reimportacion-fit.ts --carpeta="C:\ruta\a\los\zip"
 *   …  --personas=A,F        solo esas personas (por defecto, todas)
 *   …  --ficheros=20         como mucho N ficheros por ZIP, repartidos (por defecto, todos)
 *   …  --pasos=20            a cuántos pasos cruzados para la medida del detector
 *   …  --pantalla            SOLO M8: cada ZIP por el camino de la pantalla (`leerFicheroDeTp`), con su tiempo y su memoria
 * USO (con base, lo lanza el dueño):
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/medir-reimportacion-fit.ts --carpeta="…" --base
 */
import { openAsBlob, readdirSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ParsedFit } from "fit-file-parser";

import { emparejarTp, familiaDeporte, type FilaIntervals, type FilaTp } from "@/lib/actividades/fusion";
import { PAUSA_S, serieDeRegistrosFit, type SerieActividad } from "@/lib/actividades/serie";
import { TRAZA_RESUMIDA, trazaDeLaFila, trazaResumidaDeLaSerie, type FilaDeTraza, type TrazaResumida } from "@/lib/actividades/traza-resumida";
import { decodificarPolilinea } from "@/lib/actividades/traza";
import { casarEntrenos } from "@/lib/importacion-tp/casar-entrenos";
import { emparejar } from "@/lib/importacion-tp/emparejar";
import { BYTES_DE_TRAZAS_POR_LLAMADA, pesoDeLaTraza, trocearPorBytes } from "@/lib/importacion-tp/entrenos";
import { esRuido, leerEntreno, registrosParaLaSerie, type EntrenoLeido } from "@/lib/importacion-tp/fichero-de-entreno";
import { leerFicheroDeTp } from "@/lib/importacion-tp/leer-fichero";
import { leerNombreDelZip } from "@/lib/importacion-tp/nombre-del-fichero";
import { TOLERANCIA_DURACION, TOLERANCIA_DURACION_TP_S } from "@/lib/actividades/reglas";
import { cajaContiene, deporteDeLaActividad, detectarPasos, PARAMETROS_DE_DETECCION } from "@/lib/segmentos/detectar";
import { compararPasos, resumenDeLaMedida, segmentoDeUnTrozo, tiempoPorDistancia, trazaDeReferencia, type PasoComparado } from "@/lib/segmentos/precision";
import type { DeporteDeSegmento } from "@/lib/segmentos/segmento";
import { abrirZip, descomprimirGzip, esGzip, type EntradaDeZip, type ZipAbierto } from "@/lib/workouts/tp-zip";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const CARPETA = arg("carpeta");
const PERSONAS = (arg("personas") ?? "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
const FICHEROS = arg("ficheros") ? Number(arg("ficheros")) : null;
const PASOS = Number(arg("pasos") ?? "20") || 20;
const CON_BASE = process.argv.includes("--base");

/* ------------------------------------------------------------ Estadística */

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const ms = (v: unknown): number | null => (v instanceof Date && Number.isFinite(v.getTime()) ? v.getTime() : null);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

function reparto(valores: readonly number[], unidad = ""): string {
  if (valores.length === 0) return "sin datos";
  const v = [...valores].sort((a, b) => a - b);
  const p = (q: number) => v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))];
  const media = v.reduce((s, x) => s + x, 0) / v.length;
  return `n ${v.length} · media ${r2(media)}${unidad} · mediana ${r2(p(0.5))}${unidad} · p90 ${r2(p(0.9))}${unidad} · p99 ${r2(p(0.99))}${unidad} · máx ${r2(v[v.length - 1])}${unidad} · mín ${r2(v[0])}${unidad}`;
}

/** Cuántos están a ±`tol` (relativo) de su referencia, y el reparto de la diferencia relativa en %. */
function contra(pares: ReadonlyArray<readonly [number, number]>, tol: number): string {
  if (pares.length === 0) return "sin datos";
  const rel = pares.map(([a, b]) => (b !== 0 ? ((a - b) / b) * 100 : 0));
  const dentro = rel.filter((x) => Math.abs(x) <= tol * 100).length;
  return `${dentro} de ${pares.length} a ±${tol * 100} % (${Math.round((dentro / pares.length) * 100)} %) · |dif| ${reparto(rel.map(Math.abs), " %")}`;
}

/* ------------------------------------------------------------ Un fichero */

type Clase = "recorrido" | "interior" | "sin_gps" | "gps_quieto" | "multideporte" | "otro_deporte" | "sin_serie" | "no_se_lee";

interface Medida {
  persona: string;
  zip: number;
  entrada: number;
  clase: Clase;
  motivo?: string;
  entreno?: EntrenoLeido;
  deporte?: DeporteDeSegmento | null;
  /** Tiempo de leerlo entero (lo que hace la pantalla) y de la traza sola, en ms. */
  msLeer?: number;
  msTraza?: number;
  /** Segundos entre registros: la mediana. */
  dtMediana?: number;
  /** Huecos de más de `PAUSA_S` entre registros: cuántos, cuántos caen en una parada del cronómetro, y sus segundos. */
  huecos?: number;
  huecosEnPausa?: number;
  huecosSinPausaS?: number;
  /** El cronómetro del reloj y lo que da la traza. */
  timerS?: number | null;
  movS?: number;
  /** `mov_s` de antes de rellenar los huecos de la «grabación inteligente» (pausa = cualquier hueco de más de `PAUSA_S`). */
  movSinRellenoS?: number;
  /** La traza que calcula este script por su cuenta es la que da `leerEntreno` (la que la app guardaría). */
  mismaTraza?: boolean;
  /** La potencia media de la serie contando solo las muestras con vatios > 0. */
  wSinCeros?: number | null;
  /** El tiempo en marcha según los eventos del cronómetro: la pared menos sus paradas. */
  movPorEventosS?: number | null;
  paredS?: number;
  /** Primer registro − `start_time` (s). */
  desfaseS?: number | null;
  distTrazaM?: number;
  distSesionM?: number | null;
  wTraza?: number | null;
  wSesion?: number | null;
  npTraza?: number | null;
  npSesion?: number | null;
  fcTraza?: number | null;
  fcSesion?: number | null;
  /** Parte de las muestras de la serie que traen vatios y pulso (0-1): lo que falta cuenta como 0 en la traza. */
  conVatios?: number | null;
  conPulso?: number | null;
  bytes?: number;
  vertices?: number;
  alTope?: boolean;
  traza?: TrazaResumida;
}

const EN_INTERIOR = new Set(["indoor_cycling", "virtual_activity", "treadmill", "indoor_running", "indoor_rowing", "spin", "indoor_walking"]);

async function crudo(bytes: Uint8Array): Promise<ParsedFit | null> {
  try {
    const b = esGzip(bytes) ? await descomprimirGzip(bytes) : bytes;
    const { default: FitParser } = await import("fit-file-parser");
    return await new FitParser({ force: false, mode: "list" }).parseAsync(b.slice().buffer);
  } catch {
    return null;
  }
}

/** El cronómetro del reloj (la suma del `total_timer_time` de sus sesiones), como lo lee `leerEntreno`; `null` si no lo trae. */
function cronoDe(sesiones: ReadonlyArray<Record<string, unknown>>): number | null {
  const v = sesiones.map((s) => num(s.total_timer_time)).filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

/** Los tramos [desde, hasta] (ms) en que el cronómetro estuvo PARADO, de sus eventos `timer`. */
function paradasDelCronometro(datos: ParsedFit): Array<[number, number]> {
  const eventos = ((datos.events ?? []) as unknown as Array<Record<string, unknown>>)
    .filter((e) => e.event === "timer" && ms(e.timestamp) != null)
    .sort((a, b) => ms(a.timestamp)! - ms(b.timestamp)!);
  const out: Array<[number, number]> = [];
  let parado: number | null = null;
  for (const e of eventos) {
    const tipo = String(e.event_type ?? "");
    const t = ms(e.timestamp)!;
    if (tipo.startsWith("stop")) parado ??= t;
    else if (tipo === "start" && parado != null) {
      out.push([parado, t]);
      parado = null;
    }
  }
  return out;
}

async function medir(persona: string, zip: number, entrada: number, nombre: string, bytes: Uint8Array): Promise<{ medida: Medida; serie: SerieActividad | null }> {
  const base: Medida = { persona, zip, entrada, clase: "no_se_lee" };
  const t0 = performance.now();
  const r = await leerEntreno(nombre, bytes, "Europe/Madrid");
  base.msLeer = performance.now() - t0;
  if (!r.ok) return { medida: { ...base, motivo: r.motivo }, serie: null };
  base.entreno = r.entreno;

  const datos = await crudo(bytes);
  if (!datos) return { medida: { ...base, motivo: "danado" }, serie: null };
  const sesiones = (datos.sessions ?? []) as unknown as Array<Record<string, unknown>>;
  const registros = ((datos.records ?? []) as unknown as Array<Record<string, unknown>>).filter((x) => ms(x.timestamp) != null);

  // Qué fichero lleva traza y cuál no lo decide LA APP (`trazaDelFichero`, dentro de `leerEntreno`): aquí solo se cuenta.
  const interior = sesiones.some((s) => typeof s.sub_sport === "string" && EN_INTERIOR.has(s.sub_sport));
  const deporte = deporteDeLaActividad({ tipo: r.entreno.deporte, rodillo: interior });
  base.deporte = deporte;
  const motivo = r.entreno.sinTraza ?? null;
  if (motivo === "multideporte") return { medida: { ...base, clase: "multideporte" }, serie: null };
  if (motivo === "otro_deporte") return { medida: { ...base, clase: "otro_deporte" }, serie: null };
  if (motivo === "interior") return { medida: { ...base, clase: "interior" }, serie: null };

  // La serie y la traza, otra vez y por el mismo camino, para cronometrarlas y tener la serie a 1 s.
  const t1 = performance.now();
  const serie = serieDeRegistrosFit(registrosParaLaSerie(registros, (datos.events ?? []) as unknown as Array<Record<string, unknown>>, cronoDe(sesiones)));
  const aparte = trazaResumidaDeLaSerie(serie);
  base.msTraza = performance.now() - t1;
  if (!serie) return { medida: { ...base, clase: "sin_serie" }, serie: null };
  const traza = r.entreno.traza ? trazaDeLaFila(r.entreno.traza) : null;
  if (!traza) {
    const conGps = !!serie.lat?.some((x) => x != null);
    return { medida: { ...base, clase: conGps ? "gps_quieto" : "sin_gps" }, serie: null };
  }
  // Lo que mide este script tiene que ser lo que la app guardaría.
  const mismaTraza = !!aparte && aparte.polilinea === traza.polilinea && aparte.mov_s[aparte.mov_s.length - 1] === traza.mov_s[traza.mov_s.length - 1];
  // El tiempo en marcha de ANTES del relleno: cada hueco de más de `PAUSA_S` entre registros, fuera.
  let movSinRelleno = 0;
  for (let i = 1; i < registros.length; i++) {
    const dt = (ms(registros[i].timestamp)! - ms(registros[i - 1].timestamp)!) / 1000;
    if (dt > 0 && dt <= PAUSA_S) movSinRelleno += dt;
  }
  // La potencia media SIN los ceros (por si el reloj da la suya así).
  let julios = 0;
  let segundos = 0;
  for (let i = 1; i < serie.t.length; i++) {
    const dt = serie.t[i] - serie.t[i - 1];
    const w = serie.vatios?.[i];
    if (w != null && w > 0 && dt > 0 && dt <= PAUSA_S) {
      julios += w * dt;
      segundos += dt;
    }
  }

  // Los huecos entre registros y el cronómetro.
  const tiempos = registros.map((x) => ms(x.timestamp)!);
  const dts: number[] = [];
  const paradas = paradasDelCronometro(datos);
  let huecos = 0;
  let huecosEnPausa = 0;
  let huecosSinPausaS = 0;
  for (let i = 1; i < tiempos.length; i++) {
    const dt = (tiempos[i] - tiempos[i - 1]) / 1000;
    if (dt <= 0) continue;
    dts.push(dt);
    if (dt > PAUSA_S) {
      huecos++;
      const enPausa = paradas.some(([a, b]) => a <= tiempos[i] + 1000 && b >= tiempos[i - 1] - 1000);
      if (enPausa) huecosEnPausa++;
      else huecosSinPausaS += dt;
    }
  }
  dts.sort((a, b) => a - b);
  const pared = (tiempos[tiempos.length - 1] - tiempos[0]) / 1000;
  // El tiempo en marcha si la pausa saliera de los eventos: la pared menos lo que el cronómetro estuvo parado dentro de la serie.
  let parado = 0;
  for (const [a, b] of paradas) parado += Math.max(0, Math.min(b, tiempos[tiempos.length - 1]) - Math.max(a, tiempos[0])) / 1000;

  const ultimo = traza.t_s.length - 1;
  const mov = traza.mov_s[ultimo];
  const suma = (campo: string) => {
    const v = sesiones.map((s) => num(s[campo])).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  const parte = (v: Array<number | null> | null) => (v ? v.filter((x) => x != null).length / v.length : null);
  const fila = r.entreno.traza!;
  const inicio = ms(sesiones[0]?.start_time);
  const medida: Medida = {
    ...base,
    clase: "recorrido",
    dtMediana: dts.length ? dts[Math.floor(dts.length / 2)] : 0,
    huecos,
    huecosEnPausa,
    huecosSinPausaS,
    timerS: suma("total_timer_time"),
    movS: mov,
    movSinRellenoS: movSinRelleno,
    mismaTraza,
    wSinCeros: segundos > 0 ? julios / segundos : null,
    movPorEventosS: paradas.length > 0 || huecos === 0 ? pared - parado : null,
    paredS: pared,
    desfaseS: inicio != null ? (tiempos[0] - inicio) / 1000 : null,
    distTrazaM: traza.d_m[ultimo],
    distSesionM: suma("total_distance"),
    wTraza: traza.trabajo_j && mov > 0 ? traza.trabajo_j[ultimo] / mov : null,
    wSesion: num(sesiones[0]?.avg_power),
    npTraza: traza.np4 && mov > 0 ? 10 * (traza.np4[ultimo] / mov) ** 0.25 : null,
    npSesion: num(sesiones[0]?.normalized_power),
    fcTraza: traza.latidos && mov > 0 ? (60 * traza.latidos[ultimo]) / mov : null,
    fcSesion: num(sesiones[0]?.avg_heart_rate),
    conVatios: parte(serie.vatios),
    conPulso: parte(serie.fc),
    bytes: Buffer.byteLength(JSON.stringify({ polilinea: fila.polilinea, canales: fila.canales })),
    vertices: traza.t_s.length,
    // Tocó el tope si, con la tolerancia de partida, habrían salido más vértices de los que caben.
    alTope: traza.t_s.length > TRAZA_RESUMIDA.verticesMaximos * 0.95,
    traza,
  };
  return { medida, serie };
}

/* ------------------------------------------------------------ Los ZIP */

interface ZipDelDisco {
  n: number;
  ruta: string;
  persona: string;
  palabras: string[];
  desde: string | null;
  hasta: string | null;
}

function zipsDeLaCarpeta(carpeta: string): ZipDelDisco[] {
  const nombres = readdirSync(carpeta).filter((f) => /^WorkoutFileExport-.*\.zip$/i.test(f)).sort((a, b) => a.localeCompare(b));
  const letraDe = new Map<string, string>();
  return nombres.map((nombre, i) => {
    const leido = leerNombreDelZip(nombre);
    const clave = (leido?.palabras ?? [nombre]).join(" ").toLowerCase();
    if (!letraDe.has(clave)) letraDe.set(clave, String.fromCharCode(65 + letraDe.size));
    return { n: i + 1, ruta: path.join(carpeta, nombre), persona: letraDe.get(clave)!, palabras: leido?.palabras ?? [], desde: leido?.desde ?? null, hasta: leido?.hasta ?? null };
  });
}

/** Como mucho `max` entradas, repartidas por todo el ZIP (no las primeras). */
function muestra<T>(xs: readonly T[], max: number | null): T[] {
  if (max == null || xs.length <= max) return [...xs];
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(xs[Math.floor((i * xs.length) / max)]);
  return out;
}

interface DeUnZip {
  zip: ZipDelDisco;
  abierto: ZipAbierto;
  entradas: EntradaDeZip[];
  medidas: Medida[];
}

/* ------------------------------------------------------------ La base (solo lectura) */

interface SesionDeLaBase {
  id: string;
  workout_day: string;
  sport_type: string | null;
  moving_time_s: number | null;
  distance_m: number | null;
  average_watts: number | null;
  average_heartrate: number | null;
}

async function todas<T>(pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await pedir(d, d + 999);
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < 1000) return out;
  }
}

async function conLaBase(sb: SupabaseClient, porPersona: Map<string, DeUnZip[]>) {
  console.log(`\n════════ CON LA BASE (solo lectura) ════════`);
  const { data: atletas, error } = await sb.from("athletes").select("id, first_name, last_name");
  if (error) throw new Error(`atletas: ${error.message}`);
  const roster = (atletas ?? []).map((a) => ({ ref: String(a.id), origen: "atleta" as const, nombre: String(a.first_name ?? ""), apellidos: String(a.last_name ?? "") }));

  for (const [persona, zips] of porPersona) {
    const e = emparejar(zips[0].zip.palabras, roster);
    if (!e.propuesto) {
      console.log(`\nPersona ${persona}: su nombre no casa con UN atleta (${e.motivo}); no se mide contra la base.`);
      continue;
    }
    const atletaId = e.propuesto.ref;
    const medidas = zips.flatMap((z) => z.medidas).filter((m) => m.entreno);
    // El mismo fichero en dos ZIP es uno (mismo comienzo y duración), como en la pantalla.
    const vistos = new Set<string>();
    const unicas = medidas.filter((m) => {
      const k = `${m.entreno!.inicioMs}|${m.entreno!.duracionS ?? ""}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
    const dias = unicas.map((m) => m.entreno!.dia).sort();
    if (dias.length === 0) continue;
    const sesiones = await todas<SesionDeLaBase>((d, h) =>
      sb.from("trainingpeaks_activities").select("id, workout_day, sport_type, moving_time_s, distance_m, average_watts, average_heartrate").eq("athlete_id", atletaId).gte("workout_day", dias[0]).lte("workout_day", dias[dias.length - 1]).order("id").range(d, h),
    );
    const casados = casarEntrenos(
      unicas.map((m) => ({ dia: m.entreno!.dia, deporte: m.entreno!.deporte, duracionS: m.entreno!.duracionS })),
      sesiones.map((s) => ({ id: s.id, dia: String(s.workout_day).slice(0, 10), deporte: s.sport_type, duracionS: s.moving_time_s })),
    );
    const porId = new Map(sesiones.map((s) => [s.id, s]));
    const casan = casados.filter(Boolean).length;
    const conTraza = unicas.map((m, i) => ({ m, id: casados[i] })).filter((x) => x.m.clase === "recorrido");
    const conTrazaQueCasan = conTraza.filter((x) => x.id);
    console.log(`\nPersona ${persona} · sesiones guardadas en el rango: ${sesiones.length}`);
    console.log(`  M1 · ficheros leídos ${unicas.length} · casan con una sesión ${casan} (${Math.round((casan / unicas.length) * 100)} %) · con recorrido ${conTraza.length}, de ellos casan ${conTrazaQueCasan.length}`);
    // Con el día distinto no puede casar (la regla lo exige): se cuenta por si acaso.
    const diaDistinto = unicas.filter((m, i) => casados[i] && String(porId.get(casados[i]!)?.workout_day).slice(0, 10) !== m.entreno!.dia).length;
    console.log(`       casados con el día distinto: ${diaDistinto}`);

    // M2 · el instante del fichero contra el del detalle guardado.
    const ids = conTrazaQueCasan.map((x) => x.id!);
    const instantes = new Map<string, number>();
    const np = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 100) {
      const trozo = ids.slice(i, i + 100);
      const d = await sb.from("trainingpeaks_detalle").select("actividad_id, instante:detalle->salida->>instante").in("actividad_id", trozo);
      if (d.error) throw new Error(`detalle: ${d.error.message}`);
      for (const f of (d.data ?? []) as unknown as Array<{ actividad_id: string; instante: string | null }>) {
        const t = f.instante ? Date.parse(f.instante) : NaN;
        if (Number.isFinite(t)) instantes.set(f.actividad_id, t);
      }
      const p = await sb.from("trainingpeaks_mmp").select("actividad_id, np_watts").in("actividad_id", trozo);
      if (p.error) throw new Error(`mmp: ${p.error.message}`);
      for (const f of p.data ?? []) if (typeof f.np_watts === "number") np.set(String(f.actividad_id), f.np_watts);
    }
    const difInstante = conTrazaQueCasan.filter((x) => instantes.has(x.id!)).map((x) => Math.abs(x.m.entreno!.inicioMs - instantes.get(x.id!)!) / 1000);
    console.log(`  M2 · con detalle guardado ${difInstante.length} de ${conTrazaQueCasan.length} · instante del fichero − el guardado: a ≤ 2 s ${difInstante.filter((x) => x <= 2).length} · ${reparto(difInstante, " s")}`);

    const par = (a: (m: Medida) => number | null | undefined, b: (s: SesionDeLaBase) => number | null | undefined) =>
      conTrazaQueCasan.flatMap((x) => {
        const va = a(x.m);
        const vb = b(porId.get(x.id!)!);
        return va != null && vb != null && vb > 0 ? [[va, Number(vb)] as const] : [];
      });
    console.log(`  M3 · mov_s de la traza contra moving_time_s de TrainingPeaks: ${contra(par((m) => m.movS, (s) => s.moving_time_s), 0.02)}`);
    console.log(`  M4 · distancia de la traza contra distance_m: ${contra(par((m) => m.distTrazaM, (s) => s.distance_m), 0.02)}`);
    console.log(`  M5 · potencia media contra average_watts: ${contra(par((m) => m.wTraza, (s) => s.average_watts), 0.02)}`);
    console.log(`       pulso medio contra average_heartrate: ${contra(par((m) => m.fcTraza, (s) => s.average_heartrate), 0.02)}`);
    const pares = conTrazaQueCasan.flatMap((x) => (x.m.npTraza != null && np.has(x.id!) ? [[x.m.npTraza, np.get(x.id!)!] as const] : []));
    console.log(`       NP contra trainingpeaks_mmp.np_watts: ${contra(pares, 0.03)}`);

    // M6 · las gemelas de intervals.icu con traza guardada.
    const vivas = await todas<FilaIntervals & { trainer?: boolean | null }>((d, h) =>
      sb.from("intervals_activities").select("id, athlete_id, start_date_local, type, moving_time_s, trainer").eq("athlete_id", atletaId).gte("start_date_local", `${dias[0]}T00:00:00`).lte("start_date_local", `${dias[dias.length - 1]}T23:59:59`).order("id").range(d, h),
    );
    const filasTp: FilaTp[] = conTrazaQueCasan.map((x) => {
      const s = porId.get(x.id!)!;
      return { id: s.id, athlete_id: atletaId, workout_day: String(s.workout_day).slice(0, 10), start_date_local: `${String(s.workout_day).slice(0, 10)}T00:00:00+00:00`, sport_type: s.sport_type, moving_time_s: s.moving_time_s };
    });
    const pareja = emparejarTp(vivas.map((v) => ({ intervals: v, tp: null })), filasTp);
    const gemelas = conTrazaQueCasan.flatMap((x) => {
      const i = pareja.get(x.id!);
      return i != null ? [{ m: x.m, viva: vivas[i] }] : [];
    });
    const trazasIcu = new Map<string, TrazaResumida>();
    const idsIcu = gemelas.map((g) => g.viva.id);
    for (let i = 0; i < idsIcu.length; i += 50) {
      const t = await sb.from("actividad_trazas").select("actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon").in("actividad_id", idsIcu.slice(i, i + 50));
      if (t.error) throw new Error(`trazas: ${t.error.message}`);
      for (const f of (t.data ?? []) as unknown as FilaDeTraza[]) {
        const traza = trazaDeLaFila(f);
        if (traza) trazasIcu.set(f.actividad_id, traza);
      }
    }
    const conLasDos = gemelas.filter((g) => trazasIcu.has(g.viva.id) && g.m.traza);
    console.log(`  M6 · sesiones con recorrido que tienen gemela en intervals.icu: ${gemelas.length} · con la traza de icu guardada: ${conLasDos.length}`);
    if (conLasDos.length > 0) {
      const difT: number[] = [];
      const difD: number[] = [];
      let segmentos = 0;
      let mismosPasos = 0;
      const difPaso: number[] = [];
      let dudososFit = 0;
      let dudososIcu = 0;
      let pasosFit = 0;
      let pasosIcu = 0;
      for (const g of conLasDos) {
        const icu = trazasIcu.get(g.viva.id)!;
        const fit = g.m.traza!;
        difT.push(Math.abs(fit.t_s[fit.t_s.length - 1] - icu.t_s[icu.t_s.length - 1]));
        difD.push(Math.abs(fit.d_m[fit.d_m.length - 1] - icu.d_m[icu.d_m.length - 1]));
        const deporte = deporteDeLaActividad({ tipo: g.viva.type ?? null, rodillo: g.viva.trainer ?? null });
        if (!deporte) continue;
        const total = icu.d_m[icu.d_m.length - 1];
        for (const centro of CORTES) {
          const largo = Math.max(400, Math.min(4000, total * 0.08));
          const desde = Math.round(total * centro - largo / 2);
          const segmento = segmentoDeUnTrozo(icu, deporte, desde, Math.round(desde + largo));
          if (!segmento) continue;
          segmentos++;
          const a = detectarPasos(segmento, icu);
          const b = detectarPasos(segmento, fit);
          pasosIcu += a.length;
          pasosFit += b.length;
          dudososIcu += a.filter((p) => p.calidad === "gps_dudoso").length;
          dudososFit += b.filter((p) => p.calidad === "gps_dudoso").length;
          if (a.length === b.length) mismosPasos++;
          if (a.length === 1 && b.length === 1) difPaso.push(Math.abs(a[0].duracion_s - b[0].duracion_s));
        }
      }
      console.log(`       duración total |fichero − icu|: a ≤ 2 s ${difT.filter((x) => x <= 2).length} de ${difT.length} · ${reparto(difT, " s")}`);
      console.log(`       distancia total |fichero − icu|: ${reparto(difD, " m")}`);
      console.log(`       segmentos cortados de la de icu: ${segmentos} · con el mismo n.º de pasos en las dos: ${mismosPasos}`);
      console.log(`       tiempo del paso |fichero − icu|: a ≤ 1 s ${difPaso.filter((x) => x <= 1).length} de ${difPaso.length} · ${reparto(difPaso, " s")}`);
      console.log(`       gps_dudoso: fichero ${dudososFit} de ${pasosFit} · icu ${dudososIcu} de ${pasosIcu}`);
    }
  }
}

/* ------------------------------------------------------------ El detector sobre trazas de .FIT */

const CORTES = [0.3, 0.65];

async function precisionDelDetector(porPersona: Map<string, DeUnZip[]>) {
  console.log(`\n════════ EL DETECTOR SOBRE TRAZAS DE .FIT (paso R2; referencia: la serie a 1 s del propio fichero) ════════`);
  const propios: PasoComparado[] = [];
  const cruzados: PasoComparado[] = [];
  let segmentos = 0;
  let fallos = 0;
  let desiguales = 0;
  const series = new Map<string, SerieActividad | null>();
  const serieDe = async (z: DeUnZip, m: Medida): Promise<SerieActividad | null> => {
    const clave = `${z.zip.n}:${m.entrada}`;
    if (series.has(clave)) return series.get(clave)!;
    const datos = await crudo(await z.abierto.extraer(z.entradas[m.entrada]));
    const registros = datos ? ((datos.records ?? []) as unknown as Array<Record<string, unknown>>).filter((x) => ms(x.timestamp) != null) : [];
    const serie = datos
      ? serieDeRegistrosFit(registrosParaLaSerie(registros, (datos.events ?? []) as unknown as Array<Record<string, unknown>>, cronoDe((datos.sessions ?? []) as unknown as Array<Record<string, unknown>>)))
      : null;
    if (series.size > 40) series.clear(); // la caché de series es de la memoria del script, no de ninguna base
    series.set(clave, serie);
    return serie;
  };

  for (const zips of porPersona.values()) {
    const salidas = zips.flatMap((z) => z.medidas.filter((m) => m.clase === "recorrido" && m.traza && m.deporte).map((m) => ({ z, m })));
    // Las más recientes primero.
    salidas.sort((a, b) => b.m.entreno!.inicioMs - a.m.entreno!.inicioMs);
    const quedan = () => PASOS - cruzados.length;
    for (const origen of salidas.slice(0, 12)) {
      if (quedan() <= 0) break;
      const traza = origen.m.traza!;
      const total = traza.d_m[traza.d_m.length - 1];
      const serie = await serieDe(origen.z, origen.m);
      for (const centro of CORTES) {
        const largo = Math.max(400, Math.min(4000, total * 0.08));
        const desde = Math.round(total * centro - largo / 2);
        const hasta = Math.round(desde + largo);
        const segmento = segmentoDeUnTrozo(traza, origen.m.deporte!, desde, hasta);
        if (!segmento) continue;
        segmentos++;
        const suyos = detectarPasos(segmento, traza, PARAMETROS_DE_DETECCION, desde);
        const real = tiempoPorDistancia(serie, desde, hasta);
        if (suyos.length !== 1) fallos++;
        else propios.push({ indice: 1, resumidaS: suyos[0].duracion_s, referenciaS: real, diferenciaS: real != null ? r1(suyos[0].duracion_s - real) : null, calidad: suyos[0].calidad });
        for (const otra of salidas) {
          if (quedan() <= 0) break;
          if (otra === origen || otra.m.deporte !== origen.m.deporte) continue;
          if (!cajaContiene(otra.m.traza!.caja, segmento.caja, segmento.toleranciaM)) continue;
          if (detectarPasos(segmento, otra.m.traza!).length === 0) continue;
          const c = compararPasos(segmento, otra.m.traza!, trazaDeReferencia(await serieDe(otra.z, otra.m)));
          if (c.enLaResumida !== c.enLaReferencia) desiguales++;
          cruzados.push(...c.pasos);
        }
      }
    }
  }
  const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)} %`);
  for (const [titulo, pasos] of [["PROPIOS (la salida de la que se cortó; contra la serie a 1 s por distancia)", propios], ["CRUZADOS (otro día por el mismo sitio; contra el mismo detector sobre la serie a 1 s)", cruzados]] as const) {
    const r = resumenDeLaMedida(pasos);
    console.log(`\n${titulo}`);
    console.log(`  pasos ${r.pasos} · comparados ${r.comparados} · error media ${r.errorMedioS ?? "—"} s · mediana ${r.errorMedianoS ?? "—"} s · p90 ${r.errorP90S ?? "—"} s · máx ${r.errorMaximoS ?? "—"} s`);
    console.log(`  a ≤ 1 s de la serie: ${pct(r.aUnSegundo)} · gps_dudoso ${pct(r.dudosos)} · con_pausa ${pct(r.conPausa)}`);
  }
  console.log(`\nSegmentos de prueba: ${segmentos} · cuya propia salida NO dio exactamente un paso: ${fallos} · salidas con distinto n.º de pasos en la traza y en la serie: ${desiguales}`);
}

/* ------------------------------------------------------------ Como la pantalla (M8) */

/**
 * Cada ZIP por el MISMO camino que la pantalla (`leerFicheroDeTp`, que ya
 * calcula la traza): cuánto tarda, cuánta memoria pide el proceso mientras lo
 * lee y cuánto ocupa lo que se queda en memoria al acabar (lo leído, en JSON).
 * Es Node, no un iPad: sirve para comparar ZIP entre sí y con la lectura de
 * antes de la traza, no como cifra del navegador.
 */
async function comoLaPantalla(zips: readonly ZipDelDisco[]) {
  console.log(`\n════════ M8 · cada ZIP por el camino de la pantalla (leerFicheroDeTp) ════════`);
  for (const zip of zips) {
    const blob = await openAsBlob(zip.ruta);
    const antes = process.memoryUsage();
    let picoRss = antes.rss;
    let picoHeap = antes.heapUsed;
    const t0 = performance.now();
    const f = await leerFicheroDeTp(path.basename(zip.ruta), blob, () => {
      const m = process.memoryUsage();
      picoRss = Math.max(picoRss, m.rss);
      picoHeap = Math.max(picoHeap, m.heapUsed);
    });
    const total = performance.now() - t0;
    const leidos = f.entrenos?.leidos ?? [];
    const conTraza = leidos.filter((e) => e.traza);
    const kb = (x: unknown) => Buffer.byteLength(JSON.stringify(x)) / 1024;
    const trazas = conTraza.map((e) => kb(e.traza));
    console.log(
      `  ZIP ${String(zip.n).padStart(2)} · persona ${zip.persona} · ${Math.round(blob.size / 1e6)} MB · ${leidos.length} ficheros leídos · ${r1(total / 1000)} s (${Math.round(total / Math.max(1, leidos.length))} ms/fichero)` +
        ` · con recorrido ${conTraza.length} · lo que queda en memoria: ${r1(kb(leidos) / 1024)} MB (de ellos, trazas ${r1(trazas.reduce((a, b) => a + b, 0) / 1024)} MB)` +
        ` · pico del proceso: +${Math.round((picoRss - antes.rss) / 1e6)} MB (RSS), montón de JS ${Math.round(picoHeap / 1e6)} MB` +
        ` · llamadas de ≤ ${BYTES_DE_TRAZAS_POR_LLAMADA / 1000} KB que harían falta: ${trocearPorBytes(leidos.map((e) => ({ dia: e.dia, deporte: e.deporte, duracionS: e.duracionS, inicioMs: e.inicioMs, traza: e.traza ?? null })), pesoDeLaTraza).length}`,
    );
  }
}

/* ------------------------------------------------------------ Principal */

async function main() {
  if (!CARPETA) throw new Error('Falta la carpeta de los ZIP: --carpeta="C:\\ruta"');
  const zips = zipsDeLaCarpeta(CARPETA).filter((z) => PERSONAS.length === 0 || PERSONAS.includes(z.persona));
  if (zips.length === 0) throw new Error("En esa carpeta no hay ningún WorkoutFileExport-*.zip (o ninguna persona de las pedidas).");
  console.log(`ZIP de ficheros de entreno: ${zips.length} de ${new Set(zips.map((z) => z.persona)).size} persona(s)${FICHEROS ? ` · como mucho ${FICHEROS} ficheros por ZIP` : ""}`);

  if (process.argv.includes("--pantalla")) return comoLaPantalla(zips);

  const porPersona = new Map<string, DeUnZip[]>();
  const todasLasMedidas: Medida[] = [];
  let picoRss = 0;
  let picoHeap = 0;

  for (const zip of zips) {
    const blob = await openAsBlob(zip.ruta);
    const abierto = await abrirZip(blob);
    const candidatas = abierto.entradas.filter((e) => !esRuido(e.nombre) && !e.nombre.toLowerCase().endsWith(".csv"));
    const elegidas = muestra(candidatas.map((e, i) => ({ e, i })), FICHEROS);
    const medidas: Medida[] = [];
    const t0 = performance.now();
    let descomprimidos = 0;
    for (const { e, i } of elegidas) {
      const bytes = await abierto.extraer(e);
      descomprimidos += e.tamOriginal;
      const { medida } = await medir(zip.persona, zip.n, i, e.nombre, bytes);
      medidas.push(medida);
      const mem = process.memoryUsage();
      picoRss = Math.max(picoRss, mem.rss);
      picoHeap = Math.max(picoHeap, mem.heapUsed);
    }
    const total = performance.now() - t0;
    const deLeer = medidas.reduce((s, m) => s + (m.msLeer ?? 0), 0);
    const deTraza = medidas.reduce((s, m) => s + (m.msTraza ?? 0), 0);
    const rango = zip.desde && zip.hasta ? `${zip.desde.slice(0, 7)} → ${zip.hasta.slice(0, 7)}` : "sin rango";
    console.log(
      `  ZIP ${String(zip.n).padStart(2)} · persona ${zip.persona} · ${rango} · ${candidatas.length} ficheros (${Math.round(blob.size / 1e6)} MB), leídos ${elegidas.length} (${Math.round(descomprimidos / 1e6)} MB dentro del ZIP) · ${r1(total / 1000)} s en total · la lectura de la pantalla ${r1(deLeer / 1000)} s (${Math.round(deLeer / Math.max(1, elegidas.length))} ms/fichero) · la traza ${r1(deTraza / 1000)} s`,
    );
    // Los ficheros de un ZIP proyectados al ZIP entero.
    porPersona.set(zip.persona, [...(porPersona.get(zip.persona) ?? []), { zip, abierto, entradas: candidatas, medidas }]);
    todasLasMedidas.push(...medidas);
  }

  const m = todasLasMedidas;
  const con = m.filter((x) => x.clase === "recorrido");
  console.log(`\n════════ M8 · tiempo y memoria ════════`);
  console.log(`  lectura de la pantalla por fichero: ${reparto(m.flatMap((x) => (x.msLeer != null ? [x.msLeer] : [])), " ms")}`);
  console.log(`  la traza resumida sola (serie + traza), por fichero con recorrido: ${reparto(con.flatMap((x) => (x.msTraza != null ? [x.msTraza] : [])), " ms")}`);
  console.log(`  memoria del proceso: pico ${Math.round(picoRss / 1e6)} MB (RSS) · ${Math.round(picoHeap / 1e6)} MB (montón de JS). Este script guarda además cada traza en memoria.`);

  console.log(`\n════════ M9 · reparto de los ${m.length} ficheros ════════`);
  const clases: Clase[] = ["recorrido", "interior", "sin_gps", "gps_quieto", "multideporte", "otro_deporte", "sin_serie", "no_se_lee"];
  for (const c of clases) {
    const n = m.filter((x) => x.clase === c).length;
    if (n > 0) console.log(`  ${c.padEnd(13)} ${String(n).padStart(5)}  (${r1((n / m.length) * 100)} %)`);
  }
  const motivos = new Map<string, number>();
  for (const x of m) if (x.clase === "no_se_lee") motivos.set(x.motivo ?? "?", (motivos.get(x.motivo ?? "?") ?? 0) + 1);
  if (motivos.size > 0) console.log(`  no se leen, por motivo: ${[...motivos].map(([k, n]) => `${k} ${n}`).join(" · ")}`);
  const biciYCarrera = m.filter((x) => x.clase === "recorrido" || x.clase === "interior" || x.clase === "sin_gps" || x.clase === "gps_quieto" || x.clase === "sin_serie");
  console.log(`  de bici y carrera (${biciYCarrera.length}): con recorrido ${con.length} (${Math.round((con.length / Math.max(1, biciYCarrera.length)) * 100)} %) · bici ${con.filter((x) => x.deporte === "bici").length} · carrera ${con.filter((x) => x.deporte === "carrera").length}`);
  for (const persona of porPersona.keys()) {
    const suyas = m.filter((x) => x.persona === persona);
    console.log(`  persona ${persona}: ${suyas.length} ficheros · con recorrido ${suyas.filter((x) => x.clase === "recorrido").length} · interior ${suyas.filter((x) => x.clase === "interior").length} · sin GPS o quieto ${suyas.filter((x) => x.clase === "sin_gps" || x.clase === "gps_quieto").length} · multideporte ${suyas.filter((x) => x.clase === "multideporte").length} · otro deporte ${suyas.filter((x) => x.clase === "otro_deporte").length}`);
  }
  const desfases = con.flatMap((x) => (x.desfaseS != null ? [x.desfaseS] : []));
  console.log(`  primer registro − start_time: ${reparto(desfases, " s")}`);
  console.log(`     a 0 s: ${desfases.filter((x) => x === 0).length} · a ≤ 1 s: ${desfases.filter((x) => Math.abs(x) <= 1).length} · a ≤ 2 s: ${desfases.filter((x) => Math.abs(x) <= 2).length} · a > 2 s: ${desfases.filter((x) => Math.abs(x) > 2).length} · negativos: ${desfases.filter((x) => x < 0).length} · sin start_time: ${con.length - desfases.length}`);

  console.log(`\n════════ M3 · mov_s (pausa = hueco de más de ${PAUSA_S} s) contra el cronómetro del reloj ════════`);
  const dt = con.flatMap((x) => (x.dtMediana != null ? [x.dtMediana] : []));
  console.log(`  segundos entre registros (mediana de cada fichero): a 1 s ${dt.filter((x) => x <= 1).length} · entre 1 y 3 s ${dt.filter((x) => x > 1 && x <= 3).length} · más de 3 s ${dt.filter((x) => x > 3).length}`);
  const conTimer = con.filter((x) => x.timerS != null && x.timerS > 0);
  console.log(`  la traza de este script es la que da leerEntreno (la que la app guardaría): ${con.filter((x) => x.mismaTraza).length} de ${con.length}`);
  console.log(`  ANTES de rellenar los huecos (pausa = cualquier hueco de más de ${PAUSA_S} s): ${contra(conTimer.map((x) => [x.movSinRellenoS!, x.timerS!] as const), 0.02)}`);
  console.log(`     por debajo en más del 2 %: ${conTimer.filter((x) => (x.timerS! - x.movSinRellenoS!) / x.timerS! > 0.02).length} · diferencia |s|: ${reparto(conTimer.map((x) => Math.abs(x.movSinRellenoS! - x.timerS!)), " s")}`);
  console.log(`  ficheros en los que la app rellena huecos (el relleno acerca el tiempo en marcha al cronómetro): ${conTimer.filter((x) => Math.abs(x.movS! - x.movSinRellenoS!) > 1).length}`);
  console.log(`  LO QUE GUARDA LA APP (huecos sin parada del cronómetro, rellenos si acercan al cronómetro) — mov_s contra total_timer_time: ${contra(conTimer.map((x) => [x.movS!, x.timerS!] as const), 0.02)}`);
  console.log(`     a ±0,5 %: ${conTimer.filter((x) => Math.abs(x.movS! - x.timerS!) / x.timerS! <= 0.005).length} · a ±1 %: ${conTimer.filter((x) => Math.abs(x.movS! - x.timerS!) / x.timerS! <= 0.01).length} · mov_s por debajo en más del 2 %: ${conTimer.filter((x) => (x.timerS! - x.movS!) / x.timerS! > 0.02).length} · por encima en más del 2 %: ${conTimer.filter((x) => (x.movS! - x.timerS!) / x.timerS! > 0.02).length}`);
  console.log(`     diferencia en segundos |mov_s − cronómetro|: ${reparto(conTimer.map((x) => Math.abs(x.movS! - x.timerS!)), " s")}`);
  const conEventos = conTimer.filter((x) => x.movPorEventosS != null);
  console.log(`  si la pausa saliera de los eventos del cronómetro (${conEventos.length} con eventos): ${contra(conEventos.map((x) => [x.movPorEventosS!, x.timerS!] as const), 0.02)}`);
  const huecos = con.reduce((s, x) => s + (x.huecos ?? 0), 0);
  const enPausa = con.reduce((s, x) => s + (x.huecosEnPausa ?? 0), 0);
  const conHuecoSinPausa = con.filter((x) => (x.huecos ?? 0) > (x.huecosEnPausa ?? 0));
  console.log(`  huecos de más de ${PAUSA_S} s entre registros: ${huecos} en ${con.filter((x) => (x.huecos ?? 0) > 0).length} ficheros · caen en una parada del cronómetro ${enPausa} · NO (${huecos - enPausa}) en ${conHuecoSinPausa.length} ficheros`);
  console.log(`     segundos de hueco sin parada, por fichero que los tiene: ${reparto(conHuecoSinPausa.map((x) => x.huecosSinPausaS ?? 0), " s")}`);
  console.log(`     … como parte del cronómetro de ese fichero: ${reparto(conHuecoSinPausa.filter((x) => x.timerS).map((x) => ((x.huecosSinPausaS ?? 0) / x.timerS!) * 100), " %")}`);

  console.log(`\n════════ M4 · distancia final de la traza contra la de la sesión del reloj ════════`);
  console.log(`  ${contra(con.filter((x) => x.distSesionM != null && x.distSesionM > 0).map((x) => [x.distTrazaM!, x.distSesionM!] as const), 0.02)}`);

  console.log(`\n════════ M5 · medias de la traza entera contra las de la sesión del reloj ════════`);
  console.log(`  potencia media: ${contra(con.filter((x) => x.wTraza != null && x.wSesion != null && x.wSesion > 0).map((x) => [x.wTraza!, x.wSesion!] as const), 0.02)}`);
  console.log(`  NP: ${contra(con.filter((x) => x.npTraza != null && x.npSesion != null && x.npSesion > 0).map((x) => [x.npTraza!, x.npSesion!] as const), 0.03)}`);
  console.log(`  pulso medio: ${contra(con.filter((x) => x.fcTraza != null && x.fcSesion != null && x.fcSesion > 0).map((x) => [x.fcTraza!, x.fcSesion!] as const), 0.02)}`);
  // Los que se salen: ¿es que al canal le faltan muestras? (una muestra sin dato cuenta como 0 en la traza, como en la de intervals.icu)
  const fueraW = con.filter((x) => x.wTraza != null && x.wSesion != null && x.wSesion > 0 && Math.abs(x.wTraza - x.wSesion) / x.wSesion > 0.02);
  const fueraFc = con.filter((x) => x.fcTraza != null && x.fcSesion != null && x.fcSesion > 0 && Math.abs(x.fcTraza - x.fcSesion) / x.fcSesion > 0.02);
  console.log(`  potencia fuera de ±2 % (${fueraW.length}): la traza por debajo en ${fueraW.filter((x) => x.wTraza! < x.wSesion!).length} · con menos del 98 % de muestras con vatios ${fueraW.filter((x) => (x.conVatios ?? 1) < 0.98).length} · parte de muestras con vatios: ${reparto(fueraW.map((x) => (x.conVatios ?? 1) * 100), " %")}`);
  console.log(`     de esas, a ±2 % si se compara la media SIN ceros de la serie: ${fueraW.filter((x) => x.wSinCeros != null && Math.abs(x.wSinCeros - x.wSesion!) / x.wSesion! <= 0.02).length}`);
  console.log(`  pulso fuera de ±2 % (${fueraFc.length}): la traza por debajo en ${fueraFc.filter((x) => x.fcTraza! < x.fcSesion!).length} · con menos del 98 % de muestras con pulso ${fueraFc.filter((x) => (x.conPulso ?? 1) < 0.98).length} · parte de muestras con pulso: ${reparto(fueraFc.map((x) => (x.conPulso ?? 1) * 100), " %")}`);

  console.log(`\n════════ M7 · tamaño de la traza ════════`);
  console.log(`  KB (polilínea + canales): ${reparto(con.map((x) => x.bytes! / 1024), " KB")}`);
  console.log(`  KB por hora grabando: ${reparto(con.filter((x) => x.movS! > 600).map((x) => x.bytes! / 1024 / (x.movS! / 3600)), " KB/h")}`);
  console.log(`  vértices: ${reparto(con.map((x) => x.vertices!))} · a más del 95 % del tope de ${TRAZA_RESUMIDA.verticesMaximos}: ${con.filter((x) => x.alTope).length}`);
  const horas = con.reduce((s, x) => s + x.movS! / 3600, 0);
  const kb = con.reduce((s, x) => s + x.bytes! / 1024, 0);
  console.log(`  en total: ${con.length} trazas · ${Math.round(horas)} h · ${r1(kb / 1024)} MB · ${r2(kb / Math.max(1, horas))} KB por hora`);
  // Cuántas pasan de lo que cabe en una llamada con la polilínea decodificada (sanidad: no se imprime ningún punto).
  const masLarga = con.reduce((a, b) => (a && a.bytes! >= b.bytes! ? a : b), con[0]);
  if (masLarga?.traza) console.log(`  la mayor: ${r1(masLarga.bytes! / 1024)} KB · ${decodificarPolilinea(masLarga.traza.polilinea).length} vértices · ${r1(masLarga.movS! / 3600)} h`);

  console.log(`\n════════ M1 (sin base) · días en los que el casado podría cruzar dos ficheros ════════`);
  for (const [persona, deLaPersona] of porPersona) {
    const leidos = deLaPersona.flatMap((z) => z.medidas).flatMap((x) => (x.entreno ? [x.entreno] : []));
    const porDia = new Map<string, EntrenoLeido[]>();
    for (const e of leidos) {
      const k = `${e.dia}|${familiaDeporte(e.deporte) ?? "?"}`;
      porDia.set(k, [...(porDia.get(k) ?? []), e]);
    }
    let dobles = 0;
    let parecidas = 0;
    for (const del of porDia.values()) {
      if (del.length < 2) continue;
      dobles++;
      const cerca = del.some((a, i) =>
        del.some((b, j) => {
          if (j <= i || !a.duracionS || !b.duracionS || a.inicioMs === b.inicioMs) return false;
          const dif = Math.abs(a.duracionS - b.duracionS);
          return dif / Math.max(a.duracionS, b.duracionS) <= TOLERANCIA_DURACION || dif <= TOLERANCIA_DURACION_TP_S;
        }),
      );
      if (cerca) parecidas++;
    }
    console.log(`  persona ${persona}: ${leidos.length} ficheros leídos · días con dos o más del mismo deporte ${dobles} · de ellos, con duraciones dentro de la tolerancia del casado ${parecidas}`);
  }

  await precisionDelDetector(porPersona);

  if (CON_BASE) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY para --base");
    await conLaBase(createClient(url, key, { auth: { persistSession: false } }), porPersona);
  } else {
    console.log(`\nSin --base: M1 (casado con las sesiones guardadas), M2 (instante contra el detalle) y M6 (gemelas de intervals.icu) no se han medido.`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
