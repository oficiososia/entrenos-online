/**
 * diferencia.ts — QUÉ CAMBIÓ entre lo que propuso la IA y lo que guardó el
 * entrenador, y cuánto (distancia 0-1). §4 del diseño
 * (docs/ia/retroalimentacion-fase1.md). Puro, sin modelo ni BD.
 *
 * No hay una segunda definición de «es el mismo entreno» ni de «qué cambió»:
 *   1. `firmaExacta` (lib/library/firma-exacta.ts) decide «tal cual» —la misma
 *      que «Descartar», la rejilla y todas las puertas que escriben peldaños—.
 *   2. Si no firman igual, se leen las dos con `leerSesion` y `diferencias`
 *      (lib/workouts/sesion-leida.ts) da los cambios campo a campo.
 *   3. Si la forma cambió (`"forma"`/`"otro"`), los pasos se alinean por su
 *      firma de paso (tipo + zona + magnitud) con LCS: añadido · quitado ·
 *      cambiado.
 *   4. Siempre un resumen: volumen de trabajo (`volumenDeTrabajo`), trabajo
 *      por zona, nº de series y si solo cambiaron las notas (que no cuenta
 *      como edición de contenido).
 *
 * La distancia sirve para ORDENAR y MEDIR, nunca para decidir nada; sus pesos
 * son parámetros con nombre (norma del dueño: los parámetros son variables).
 *
 * Lo llaman `registro-queries.ts` (al decidir, en el servidor) y el `medir`
 * del banco (`scripts/eval/banco-del-entrenador.ts`), con la MISMA función.
 */

import { firmaExacta } from "@/lib/library/firma-exacta";
import { diferencias, leerSesion, normalizarTexto, volumenDeTrabajo, type SesionLeida } from "@/lib/workouts/sesion-leida";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";

import type { Desenlace, EntrenoEscrito, EntrenosEscritos, SemanaEscrita } from "./tipos";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/** ⚠️ PARÁMETRO — peso del cambio de volumen de trabajo en la distancia. */
export const PESO_VOLUMEN = 0.5;
/** ⚠️ PARÁMETRO — peso de las zonas cuyo trabajo cambió. */
export const PESO_ZONAS = 0.3;
/** ⚠️ PARÁMETRO — peso de los pasos tocados (cambiados, añadidos o quitados). */
export const PESO_PASOS = 0.2;

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export interface CambioDeCampo {
  ruta: string;
  campo: string;
  de: number;
  a: number;
}

export interface CambioDePaso {
  tipo: "añadido" | "quitado" | "cambiado";
  de?: string;
  a?: string;
}

export interface ResumenDeLaDiferencia {
  unidad: "m" | "s";
  volumen_de: number;
  volumen_a: number;
  /** Δ en %, redondeado; `null` si el de partida es 0 o cambia la unidad. */
  volumen_pct: number | null;
  zonas_de: Record<string, number>;
  zonas_a: Record<string, number>;
  zonas_cambiadas: number;
  series_de: number;
  series_a: number;
  solo_notas: boolean;
}

export interface DiferenciaDeEntreno {
  tipo: "entreno";
  /** Misma `firmaExacta` (o, sin lector para la disciplina, el mismo texto normalizado). */
  igual: boolean;
  /** El lector no leyó alguno de los dos: va al banco sin distancia. */
  ilegible?: true;
  cambios: CambioDeCampo[];
  pasos: CambioDePaso[];
  resumen: ResumenDeLaDiferencia | null;
  distancia: number | null;
}

export interface DiferenciaDeEntrenos {
  tipo: "entrenos";
  igual: boolean;
  /** Una por posición; sobrantes como añadido/quitado. */
  porEntreno: Array<DiferenciaDeEntreno | { tipo: "añadido" | "quitado"; texto_len: number }>;
  distancia: number | null;
}

export interface DiferenciaDeSemana {
  tipo: "semana";
  igual: boolean;
  porHueco: Array<{ clave: string; quitado?: true; diferencia?: DiferenciaDeEntreno }>;
  /** Ediciones suyas en huecos que la IA no tocó (no cuentan en la distancia). */
  otras_ediciones: number;
  distancia: number | null;
}

export interface DiferenciaDeCampos {
  tipo: "campos";
  igual: boolean;
  cambios: Array<{ campo: string; de: unknown; a: unknown }>;
  distancia: number;
}

/** Del borrador de mensajes, SOLO métricas: ningún texto (§6). */
export interface DiferenciaDeTexto {
  tipo: "texto";
  igual: boolean;
  palabras_de: number;
  palabras_a: number;
  longitud_de: number;
  longitud_a: number;
  distancia: number;
}

export type Diferencia =
  | DiferenciaDeEntreno
  | DiferenciaDeEntrenos
  | DiferenciaDeSemana
  | DiferenciaDeCampos
  | DiferenciaDeTexto;

/* -------------------------------------------------------------------------- */
/* Entreno                                                                     */
/* -------------------------------------------------------------------------- */

const LEIBLES = new Set<string>(["natacion", "ciclismo", "carrera"]);

function disciplinaLeible(d: EntrenoEscrito["disciplina"]): DisciplineCode | null {
  return d && LEIBLES.has(d) ? (d as DisciplineCode) : null;
}

/** El trabajo por zona (misma unidad que `volumenDeTrabajo`: metros si los hay). */
function trabajoPorZona(steps: readonly Step[], unidad: "m" | "s"): Record<string, number> {
  const out: Record<string, number> = {};
  const visit = (xs: readonly Step[], mult: number) => {
    for (const st of xs) {
      if (st.type === "repeat" && st.children) {
        visit(st.children, mult * (st.reps ?? 1));
        continue;
      }
      if (st.type !== "interval" && st.type !== "ramp") continue;
      const v = unidad === "m" ? st.distance_m : st.duration_s;
      if (v === undefined) continue;
      const z = st.target?.zone ?? st.ramp_to?.zone ?? "—";
      out[z] = (out[z] ?? 0) + mult * v;
    }
  };
  visit(steps, 1);
  return out;
}

/** La firma de UN paso para alinear: tipo + zona + magnitud (+ reps del repeat). */
function firmaDePaso(st: Step): string {
  if (st.type === "repeat") return `repeat×${st.reps ?? 1}`;
  const zona = st.target?.zone ?? st.ramp_to?.zone ?? "";
  const mag = st.distance_m !== undefined ? `${st.distance_m}m` : st.duration_s !== undefined ? `${st.duration_s}s` : "";
  return `${st.type}|${zona}|${mag}`;
}

/** Los pasos en preorden (repeat y sus hijos), como firmas. */
function pasosAplanados(steps: readonly Step[]): string[] {
  const out: string[] = [];
  const visit = (xs: readonly Step[]) => {
    for (const st of xs) {
      out.push(firmaDePaso(st));
      if (st.children) visit(st.children);
    }
  };
  visit(steps);
  return out;
}

/** LCS de dos listas de firmas → lo añadido, lo quitado y lo cambiado (quitado+añadido del mismo tipo, juntos). */
export function alinearPasos(a: readonly string[], b: readonly string[]): CambioDePaso[] {
  const n = a.length;
  const m = b.length;
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    }
  }
  const crudo: CambioDePaso[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (t[i + 1]![j]! >= t[i]![j + 1]!) {
      crudo.push({ tipo: "quitado", de: a[i++] });
    } else {
      crudo.push({ tipo: "añadido", a: b[j++] });
    }
  }
  while (i < n) crudo.push({ tipo: "quitado", de: a[i++] });
  while (j < m) crudo.push({ tipo: "añadido", a: b[j++] });

  // Un quitado seguido de un añadido del MISMO tipo de paso es un cambio.
  const out: CambioDePaso[] = [];
  for (let k = 0; k < crudo.length; k++) {
    const x = crudo[k]!;
    const y = crudo[k + 1];
    const tipoDe = (s?: string) => s?.split("|")[0]?.split("×")[0];
    if (x.tipo === "quitado" && y?.tipo === "añadido" && tipoDe(x.de) === tipoDe(y.a)) {
      out.push({ tipo: "cambiado", de: x.de, a: y.a });
      k++;
    } else {
      out.push(x);
    }
  }
  return out;
}

function sinNotas(steps: readonly Step[]): Step[] {
  return steps.map((st) => {
    const { note: _nota, ...resto } = st;
    return resto.children ? { ...resto, children: sinNotas(resto.children) } : resto;
  });
}

function resumenDe(a: SesionLeida, b: SesionLeida, zona: string | null, soloNotas: boolean): ResumenDeLaDiferencia {
  const va = volumenDeTrabajo(a.structure, zona);
  const vb = volumenDeTrabajo(b.structure, zona);
  const unidad = va.unidad;
  const zonasDe = trabajoPorZona(a.structure.steps, unidad);
  const zonasA = trabajoPorZona(b.structure.steps, unidad);
  const todas = new Set([...Object.keys(zonasDe), ...Object.keys(zonasA)]);
  let zonasCambiadas = 0;
  for (const z of todas) if ((zonasDe[z] ?? 0) !== (zonasA[z] ?? 0)) zonasCambiadas++;
  return {
    unidad,
    volumen_de: va.volumen,
    volumen_a: vb.volumen,
    volumen_pct: va.volumen > 0 && vb.unidad === unidad ? Math.round(((vb.volumen - va.volumen) / va.volumen) * 100) : null,
    zonas_de: zonasDe,
    zonas_a: zonasA,
    zonas_cambiadas: zonasCambiadas,
    series_de: a.series,
    series_a: b.series,
    solo_notas: soloNotas,
  };
}

/** La distancia 0-1 con los pesos de arriba. */
export function distanciaDe(r: ResumenDeLaDiferencia, pasosTocados: number, pasosTotales: number): number {
  if (r.solo_notas) return 0;
  const deltaVol = r.volumen_de > 0 ? Math.abs(r.volumen_a - r.volumen_de) / r.volumen_de : r.volumen_a > 0 ? 1 : 0;
  const zonas = new Set([...Object.keys(r.zonas_de), ...Object.keys(r.zonas_a)]).size;
  const d =
    PESO_VOLUMEN * deltaVol +
    PESO_ZONAS * (zonas > 0 ? r.zonas_cambiadas / zonas : 0) +
    PESO_PASOS * (pasosTotales > 0 ? Math.min(1, pasosTocados / pasosTotales) : 0);
  return Math.round(Math.min(1, d) * 1000) / 1000;
}

/** Lo propuesto frente a lo guardado, para UN entreno. */
export function diferenciaDeEntreno(propuesto: EntrenoEscrito, guardado: EntrenoEscrito): DiferenciaDeEntreno {
  const disciplina = disciplinaLeible(propuesto.disciplina) ?? disciplinaLeible(guardado.disciplina);
  const zona = propuesto.zona ?? guardado.zona ?? null;
  const vacio: DiferenciaDeEntreno = { tipo: "entreno", igual: false, cambios: [], pasos: [], resumen: null, distancia: null };

  if (!disciplina) {
    const igual = normalizarTexto(propuesto.texto) === normalizarTexto(guardado.texto);
    return igual ? { ...vacio, igual: true, distancia: 0 } : { ...vacio, ilegible: true };
  }

  const igual = firmaExacta(propuesto.texto, disciplina, zona ?? "") === firmaExacta(guardado.texto, disciplina, zona ?? "");
  const a = leerSesion(propuesto.texto, disciplina, { zonaDeCelda: zona });
  const b = leerSesion(guardado.texto, disciplina, { zonaDeCelda: zona });
  if (!a || !b) return igual ? { ...vacio, igual: true, distancia: 0 } : { ...vacio, ilegible: true };
  if (igual) return { ...vacio, igual: true, resumen: resumenDe(a, b, zona, false), distancia: 0 };

  const pasosTotales = Math.max(1, pasosAplanados(a.structure.steps).length);
  const d = diferencias(a.structure.steps, b.structure.steps);
  if (Array.isArray(d)) {
    const cambios = d.map((c) => ({ ruta: c.ruta, campo: c.campo, de: c.antes, a: c.despues }));
    const resumen = resumenDe(a, b, zona, false);
    const tocados = new Set(cambios.map((c) => c.ruta)).size;
    return { ...vacio, cambios, resumen, distancia: distanciaDe(resumen, tocados, pasosTotales) };
  }

  // ¿Solo notas? Sin ellas, los dos árboles son iguales: no es edición de contenido.
  if (d === "otro") {
    const sinN = diferencias(sinNotas(a.structure.steps), sinNotas(b.structure.steps));
    if (Array.isArray(sinN) && sinN.length === 0) {
      return { ...vacio, resumen: resumenDe(a, b, zona, true), distancia: 0 };
    }
  }

  const pasos = alinearPasos(pasosAplanados(a.structure.steps), pasosAplanados(b.structure.steps));
  const resumen = resumenDe(a, b, zona, false);
  // «otro» sin cambio de forma (zona, material, estilo…): al menos un paso tocado.
  const tocados = Math.max(pasos.length, 1);
  return { ...vacio, pasos, resumen, distancia: distanciaDe(resumen, tocados, pasosTotales) };
}

/** Varios entrenos en orden (escalera, calentamientos elegidos). */
export function diferenciaDeEntrenos(propuesto: EntrenosEscritos, guardado: EntrenosEscritos): DiferenciaDeEntrenos {
  const n = Math.max(propuesto.entrenos.length, guardado.entrenos.length);
  const porEntreno: DiferenciaDeEntrenos["porEntreno"] = [];
  let suma = 0;
  let conDistancia = 0;
  let igual = propuesto.entrenos.length === guardado.entrenos.length;
  for (let i = 0; i < n; i++) {
    const p = propuesto.entrenos[i];
    const g = guardado.entrenos[i];
    if (p && g) {
      const d = diferenciaDeEntreno(p, g);
      porEntreno.push(d);
      if (!d.igual && !(d.resumen?.solo_notas ?? false)) igual = false;
      if (d.distancia != null) {
        suma += d.distancia;
        conDistancia++;
      }
    } else {
      porEntreno.push({ tipo: p ? "quitado" : "añadido", texto_len: (p ?? g)!.texto.length });
      suma += 1;
      conDistancia++;
    }
  }
  const distancia = conDistancia > 0 ? Math.round((suma / n) * 1000) / 1000 : null;
  return { tipo: "entrenos", igual, porEntreno, distancia: igual ? 0 : distancia };
}

/**
 * La semana (`revision_semana`): por cada hueco que la IA corrigió, lo que
 * quedó escrito. Un hueco sin guardar (él quitó la corrección) cuenta 1.
 */
export function diferenciaDeSemana(propuesto: SemanaEscrita, guardado: SemanaEscrita, otrasEdiciones = 0): DiferenciaDeSemana {
  const porClave = new Map(guardado.huecos.map((h) => [h.clave, h] as const));
  const porHueco: DiferenciaDeSemana["porHueco"] = [];
  let suma = 0;
  let igual = true;
  for (const p of propuesto.huecos) {
    const g = porClave.get(p.clave);
    if (!g || !g.texto.trim()) {
      porHueco.push({ clave: p.clave, quitado: true });
      suma += 1;
      igual = false;
      continue;
    }
    const d = diferenciaDeEntreno(p, g);
    porHueco.push({ clave: p.clave, diferencia: d });
    if (!d.igual && !(d.resumen?.solo_notas ?? false)) igual = false;
    suma += d.distancia ?? (d.igual ? 0 : 1);
  }
  const n = propuesto.huecos.length;
  return {
    tipo: "semana",
    igual,
    porHueco,
    otras_ediciones: otrasEdiciones,
    distancia: n > 0 ? Math.round((suma / n) * 1000) / 1000 : 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Campos (fase 1b: objetivo, mesociclo, relato) y texto (borrador)            */
/* -------------------------------------------------------------------------- */

export function diferenciaDeCampos(propuesto: Record<string, unknown>, guardado: Record<string, unknown>): DiferenciaDeCampos {
  const campos = [...new Set([...Object.keys(propuesto), ...Object.keys(guardado)])].sort();
  const cambios = campos
    .filter((c) => JSON.stringify(propuesto[c] ?? null) !== JSON.stringify(guardado[c] ?? null))
    .map((c) => ({ campo: c, de: propuesto[c] ?? null, a: guardado[c] ?? null }));
  return {
    tipo: "campos",
    igual: cambios.length === 0,
    cambios,
    distancia: campos.length > 0 ? Math.round((cambios.length / campos.length) * 1000) / 1000 : 0,
  };
}

function palabras(t: string): string[] {
  return t.trim().split(/\s+/).filter(Boolean);
}

/** Distancia de edición por palabras (Levenshtein), con dos filas. */
function edicionPorPalabras(a: readonly string[], b: readonly string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** Borrador frente a lo enviado: solo cifras, nunca el texto. */
export function diferenciaDeTexto(borrador: string, enviado: string): DiferenciaDeTexto {
  const a = palabras(borrador);
  const b = palabras(enviado);
  const ed = edicionPorPalabras(a, b);
  const max = Math.max(a.length, b.length);
  return {
    tipo: "texto",
    igual: ed === 0,
    palabras_de: a.length,
    palabras_a: b.length,
    longitud_de: borrador.length,
    longitud_a: enviado.length,
    distancia: max > 0 ? Math.round((ed / max) * 1000) / 1000 : 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Desenlace                                                                   */
/* -------------------------------------------------------------------------- */

/** `aceptada` si es lo mismo (o solo cambiaron notas); `editada` si no. */
export function desenlaceDe(d: Diferencia): Extract<Desenlace, "aceptada" | "editada"> {
  if (d.igual) return "aceptada";
  if (d.tipo === "entreno" && d.resumen?.solo_notas) return "aceptada";
  return "editada";
}
