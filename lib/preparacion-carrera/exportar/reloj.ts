/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/reloj.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * LA CARRERA AL RELOJ (PROPUESTA-MEJORAS-2026-11-30 A5): un ENTRENO .FIT de carrera a
 * pie con el ritmo objetivo por tramo y un paso nuevo en el km de cada toma. Junta el
 * PacePro de Garmin (ritmo por desnivel) y los avisos de comer de COROS, pero sabiendo
 * dónde están los puestos: el reloj avisa al cambiar de paso y enseña su nombre
 * («Toma A km 10») y el ritmo del tramo siguiente.
 *
 * LOS PASOS: la distancia se corta en los límites de los tramos de ritmo (los del
 * informe: por desnivel o parejo, `plan-para-llevar.ts`) y en el km de cada toma a
 * pie. Cada paso dura una DISTANCIA y lleva de objetivo la VELOCIDAD del rango de su
 * tramo (el rápido y el lento del informe, sin estrecharlo ni inventar un punto medio).
 * Como mucho `MAX_PASOS` (lo que aguantan los relojes de Garmin): si hubiera más, se
 * juntan los tramos de ritmo más cortos que no empiezan en una toma.
 *
 * LA TOMA DE ANTES DE LA SALIDA (`previa`, D3 6-dic): un entreno del reloj empieza en el
 * km 0 y no tiene pasos antes de la salida (uno abierto obligaría a pulsar vuelta al
 * salir), así que va al principio de la NOTA del primer paso: «−0:10 Marca · Gel · 50 g ·
 * con agua que lleves.» (sin el nombre si no cabe en `BYTES.notas`).
 *
 * Lo que NO hace: no lo manda a ningún sitio (se descarga; el puente de intervals.icu
 * tiene su último tramo sin cerrar); no corrige la distancia del GPS (el reloj suele
 * marcar un poco más que los carteles: el aviso puede llegar unos metros antes); no va
 * en triatlón (R7 no da ritmo a pie tras la bici).
 *
 * Puro: la hora de creación entra como dato. Test al lado (lo lee `fit-file-parser`).
 */
import { escribirFit, fechaFit, MENSAJE, type MensajeFit, type ValoresFit } from "./fit";
import { horaDeLaPrevia, vaAlReloj, type PlanParaLlevar, type RangoRapidoLento, type TomaParaLlevar, type TramoDeRitmoParaLlevar } from "./plan-para-llevar";
import { fmtKm } from "../pintar-tomas";

/** Los pasos que aguanta un entreno en los relojes de Garmin (los de gama media; los nuevos, 100). */
export const MAX_PASOS = 50;

export interface PasoDelEntreno {
  desde_km: number;
  hasta_km: number;
  s_km: RangoRapidoLento;
  /** Lo que enseña el reloj al empezar el paso (corto). */
  nombre: string;
  /** Lo que sale en la app del reloj (largo). */
  notas: string;
  /** La toma que se hace al empezar el paso, si la hay. */
  toma: TomaParaLlevar | null;
}

const TIPO: Record<TramoDeRitmoParaLlevar["tipo"], string> = { subida: "Subida", bajada: "Bajada", llano: "Llano", parejo: "Ritmo" };
const EPS = 0.005;

/** 334 s/km → «5:34». */
export const fmtPaso = (s_km: number): string => `${Math.floor(Math.round(s_km) / 60)}:${String(Math.round(s_km) % 60).padStart(2, "0")}`;
const fmtRangoPaso = (r: RangoRapidoLento) => (fmtPaso(r.rapido) === fmtPaso(r.lento) ? fmtPaso(r.rapido) : `${fmtPaso(r.rapido)}-${fmtPaso(r.lento)}`);

function textoDeLaToma(t: TomaParaLlevar, plan: PlanParaLlevar): string {
  const p = plan.productos.find((x) => x.letra === t.letra);
  return [p?.nombre ?? "—", `${t.g} g`, t.cafeina_mg > 0 ? `${t.cafeina_mg} mg caf` : null, t.agua === true ? "con agua" : t.agua === false ? "lejos del agua" : null]
    .filter(Boolean)
    .join(" · ");
}

/** «−0:10 Maurten · Gel 100 · 50 g · con agua que lleves.»: la de antes de la salida, en la nota del primer paso. */
function notaDeLaPrevia(plan: PlanParaLlevar, resto: string): string {
  const v = plan.previa;
  if (!v) return resto;
  const nombre = plan.productos.find((x) => x.letra === v.letra)?.nombre ?? null;
  const de = (n: string | null) => `${horaDeLaPrevia(v)} ${[n, `${v.g} g`, v.cafeina_mg > 0 ? `${v.cafeina_mg} mg caf` : null, "con agua que lleves"].filter(Boolean).join(" · ")}. ${resto}`;
  const larga = de(nombre);
  return new TextEncoder().encode(larga).length < BYTES.notas ? larga : de(null);
}

/** Los pasos del entreno (vacío si no va al reloj). */
export function pasosDelEntreno(plan: PlanParaLlevar): PasoDelEntreno[] {
  if (!vaAlReloj(plan)) return [];
  const total = plan.carrera.distancia_km!;
  const tomas = plan.tomas.filter((t) => t.tramo === "carrera" && t.km !== null && t.km > EPS && t.km < total - EPS);
  const tomaEn = (km: number) => tomas.find((t) => Math.abs(t.km! - km) < EPS) ?? null;
  const tramos = [...plan.tramos].sort((a, b) => a.desde_km - b.desde_km);
  const tramoEn = (km: number) => tramos.find((t) => km >= t.desde_km - EPS && km < t.hasta_km - EPS) ?? tramos.at(-1)!;

  const cortes = [0, total, ...tramos.flatMap((t) => [t.desde_km, t.hasta_km]), ...tomas.map((t) => t.km!)].filter((k) => k >= -EPS && k <= total + EPS);
  const limites = [...new Set(cortes.map((k) => Math.round(Math.min(Math.max(k, 0), total) * 1000) / 1000))].sort((a, b) => a - b);
  let pasos: Array<{ desde: number; hasta: number; s_km: RangoRapidoLento; tipo: TramoDeRitmoParaLlevar["tipo"]; viento: TramoDeRitmoParaLlevar["viento"]; toma: TomaParaLlevar | null }> = [];
  for (let i = 0; i < limites.length - 1; i++) {
    const desde = limites[i]!;
    const hasta = limites[i + 1]!;
    if (hasta - desde < EPS) continue;
    const t = tramoEn((desde + hasta) / 2);
    pasos.push({ desde, hasta, s_km: { ...t.s_km }, tipo: t.tipo, viento: t.viento ?? null, toma: tomaEn(desde) });
  }

  // Más de los que aguanta el reloj: se junta el más corto que no empieza en una toma con el de antes.
  while (pasos.length > MAX_PASOS) {
    let peor = -1;
    for (let i = 1; i < pasos.length; i++) if (!pasos[i]!.toma && (peor < 0 || pasos[i]!.hasta - pasos[i]!.desde < pasos[peor]!.hasta - pasos[peor]!.desde)) peor = i;
    if (peor < 0) peor = pasos.length - 1; // solo tomas: se pierde la última (no pasa con los topes de TM)
    const a = pasos[peor - 1]!;
    const b = pasos[peor]!;
    const la = a.hasta - a.desde;
    const lb = b.hasta - b.desde;
    const media = (x: number, y: number) => Math.round((x * la + y * lb) / (la + lb));
    pasos = [...pasos.slice(0, peor - 1), { ...a, hasta: b.hasta, s_km: { rapido: media(a.s_km.rapido, b.s_km.rapido), lento: media(a.s_km.lento, b.s_km.lento) } }, ...pasos.slice(peor + 1)];
  }

  return pasos.map((p, i) => {
    const ritmo = `${fmtRangoPaso(p.s_km)} /km`;
    const tramo = `km ${fmtKm(p.desde)}–${fmtKm(p.hasta)}`;
    if (p.toma) {
      const km = p.toma.km_texto ?? fmtKm(p.desde);
      return { desde_km: p.desde, hasta_km: p.hasta, s_km: p.s_km, nombre: `Toma ${p.toma.letra} km ${km}`, notas: `${textoDeLaToma(p.toma, plan)}. Luego ${ritmo}`, toma: p.toma };
    }
    const nombre = i === 0 ? `Salida ${fmtRangoPaso(p.s_km)}` : `${TIPO[p.tipo]} ${fmtRangoPaso(p.s_km)}`;
    const viento = p.viento === "cara" ? " con viento de cara" : p.viento === "favor" ? " con viento a favor" : "";
    const notas = `${TIPO[p.tipo]}${viento} · ${tramo} · ${ritmo}`;
    return { desde_km: p.desde, hasta_km: p.hasta, s_km: p.s_km, nombre, notas: i === 0 ? notaDeLaPrevia(plan, notas) : notas, toma: null };
  });
}

/* ── El fichero ──────────────────────────────────────────────────────────── */

const FILE_ID: MensajeFit = {
  global: MENSAJE.file_id,
  campos: [
    { num: 0, tipo: "enum" }, // type: 5 = workout
    { num: 1, tipo: "uint16" }, // manufacturer: 255 = development
    { num: 2, tipo: "uint16" }, // product
    { num: 3, tipo: "uint32z" }, // serial_number
    { num: 4, tipo: "uint32" }, // time_created
  ],
};

/** Bytes de las cadenas (con el 0 final). */
export const BYTES = { nombre_entreno: 32, nombre_paso: 24, notas: 96 } as const;

const WORKOUT: MensajeFit = {
  global: MENSAJE.workout,
  campos: [
    { num: 8, tipo: "string", bytes: BYTES.nombre_entreno }, // wkt_name
    { num: 4, tipo: "enum" }, // sport: 1 = running
    { num: 11, tipo: "enum" }, // sub_sport: 0 = generic
    { num: 6, tipo: "uint16" }, // num_valid_steps
  ],
};

const WORKOUT_STEP: MensajeFit = {
  global: MENSAJE.workout_step,
  campos: [
    { num: 254, tipo: "uint16" }, // message_index
    { num: 0, tipo: "string", bytes: BYTES.nombre_paso }, // wkt_step_name
    { num: 1, tipo: "enum" }, // duration_type: 1 = distance
    { num: 2, tipo: "uint32" }, // duration_value: distance en cm (escala 100)
    { num: 3, tipo: "enum" }, // target_type: 0 = speed
    { num: 4, tipo: "uint32" }, // target_value: 0 = a medida
    { num: 5, tipo: "uint32" }, // custom_target_value_low: velocidad en mm/s (escala 1000)
    { num: 6, tipo: "uint32" }, // custom_target_value_high
    { num: 7, tipo: "enum" }, // intensity: 0 = active
    { num: 8, tipo: "string", bytes: BYTES.notas }, // notes
  ],
};

/** «Valencia Trinidad Alfonso Maratón» → «Valencia Trinidad» (por palabras, hasta `max` letras). */
export function nombreCorto(nombre: string, max = 22): string {
  let fuera = "";
  for (const p of nombre.trim().split(/\s+/)) {
    const otra = fuera ? `${fuera} ${p}` : p;
    if (otra.length > max) break;
    fuera = otra;
  }
  return fuera || nombre.trim().slice(0, max);
}

/** Un número de serie estable para el fichero (FNV-1a del nombre y la hora), nunca 0. */
function serie(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h || 1;
}

/** mm/s del FIT para un ritmo en s/km. */
export const mmPorSegundo = (s_km: number): number => Math.round(1_000_000 / s_km);

export interface FicheroDelReloj {
  bytes: Uint8Array;
  /** «valencia-trinidad-alfonso-maraton.fit». */
  nombre: string;
  pasos: PasoDelEntreno[];
}

/** El .FIT del entreno «carrera», o null si no va al reloj (sin ritmo, triatlón). */
export function ficheroDelReloj(plan: PlanParaLlevar, ahora: Date): FicheroDelReloj | null {
  const pasos = pasosDelEntreno(plan);
  if (pasos.length === 0) return null;
  const creado = fechaFit(ahora);
  const filas: ValoresFit[] = pasos.map((p, i) => ({
    254: i,
    0: p.nombre,
    1: 1,
    2: Math.round(p.hasta_km * 100_000) - Math.round(p.desde_km * 100_000), // por los extremos: la suma cierra al cm
    3: 0,
    4: 0,
    5: mmPorSegundo(p.s_km.lento),
    6: mmPorSegundo(p.s_km.rapido),
    7: 0,
    8: p.notas,
  }));
  const bytes = escribirFit([
    { mensaje: FILE_ID, filas: [{ 0: 5, 1: 255, 2: 0, 3: serie(`${plan.carrera.clave}|${creado}`), 4: creado }] },
    { mensaje: WORKOUT, filas: [{ 8: nombreCorto(plan.carrera.nombre), 4: 1, 11: 0, 6: pasos.length }] },
    { mensaje: WORKOUT_STEP, filas },
  ]);
  return { bytes, nombre: `${plan.carrera.clave}.fit`, pasos };
}
