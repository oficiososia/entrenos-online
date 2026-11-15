// ESPEJO en entrenos-atleta/lib/grupo-social/metas-mes.ts — idéntico (ORIGINAL aquí, 8-nov-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LAS METAS MENSUALES DEL GRUPO (fase 1): por deporte (nado km, carrera km,
 * bici h, fuerza sesiones) y el Total en horas. Spec y decisiones del dueño en
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md`.
 *
 * Quién calcula qué:
 *   · La BASE (`private.grupo_metas_*`, migración `20261108130000_metas_mensuales_grupo.sql`)
 *     es la ÚNICA que cruza atletas: mide lo hecho por atleta y mes
 *     (`private.grupo_mes_atleta`, la misma medición que alimentará el
 *     `mes_record` personal), congela las referencias el día 1 (el cron
 *     diario, `grupo_metas_abrir_mes`; las lecturas no escriben, migración
 *     `20261115100000`) y devuelve solo el AGREGADO. Nunca llega al atleta nada de otro atleta.
 *   · Este módulo, PURO, tiene (1) las FÓRMULAS tal como las implementa la base
 *     —referencia, tope, objetivo, récord, mínimo de participantes—, que el
 *     test `metas-mes.test.ts` fija y el test de la migración sobre PGlite
 *     contrasta con la base de verdad, y (2) lo que la pantalla necesita:
 *     el ritmo del mes, qué meses se enseñan, cómo se escribe cada cifra y las
 *     posiciones de las marcas de la barra.
 *
 * Los parámetros viven aquí y, para la base, sembrados en
 * `private.grupo_social_parametros` (`metas_*`); el test de la migración los
 * ata. (Irán a `parametros.ts` cuando la sesión de insignias lo suelte.)
 *
 * Lo usan: `components/grupo-social/metas-del-mes.tsx` (Nexo), la lectura
 * `metas-mes-lecturas.ts` (Nexo) y el panel de metas del entrenador.
 */

import { PARAMETROS_GRUPO_SOCIAL } from "@/lib/grupo-social/parametros";
import { claveMes, mesAnterior } from "@/lib/grupo-social/semana";

export type ClaveMeta = "natacion" | "ciclismo" | "carrera" | "fuerza" | "total";
export type UnidadMeta = "km" | "h" | "sesiones";
export type ModoMeta = "auto" | "descarga" | "sin_meta";

/** En el orden de la tarjeta: el Total arriba y luego los deportes. */
export const CLAVES_META: readonly ClaveMeta[] = ["total", "natacion", "ciclismo", "carrera", "fuerza"];

export const UNIDAD_DE_META: Readonly<Record<ClaveMeta, UnidadMeta>> = {
  total: "h",
  natacion: "km",
  ciclismo: "h",
  carrera: "km",
  fuerza: "sesiones",
};

export const NOMBRE_DE_META: Readonly<Record<ClaveMeta, string>> = {
  total: "Total del grupo",
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  fuerza: "Fuerza",
};

export function esClaveMeta(x: unknown): x is ClaveMeta {
  return CLAVES_META.some((c) => c === x);
}

/** Parámetros de las metas mensuales (sembrados en la base con estas mismas claves `metas_*`). */
export const PARAMETROS_METAS_MES = {
  /** La meta es la media de los 3 meses anteriores sumada del grupo, un 5 % más. */
  factor: 1.05,
  /** Lo que cuenta de cada uno para la barra: como mucho el 130 % de su referencia. */
  tope: 1.3,
  /** Meses cerrados de los que sale la referencia de cada atleta. */
  mesesReferencia: 3,
  /** Modo «descarga» del entrenador: la meta se multiplica por esto. */
  descarga: 0.75,
  /** Meses de histórico del grupo que hacen falta para que haya récord. */
  recordMinimoMeses: 3,
  /** Los primeros días del mes se sigue enseñando el resumen del mes cerrado. */
  diasDelResumen: 7,
  /** «Al ritmo»: dentro de este margen del ritmo lineal; «por delante»: por encima del margen. */
  margenDeRitmo: 0.1,
} as const;

export type ParametrosMetasMes = typeof PARAMETROS_METAS_MES;

/** Lo que la base siembra en `private.grupo_social_parametros` (claves `metas_*`). */
export function parametrosMetasParaLaBase(p: ParametrosMetasMes = PARAMETROS_METAS_MES): Record<string, number> {
  return {
    metas_factor: p.factor,
    metas_tope: p.tope,
    metas_meses_referencia: p.mesesReferencia,
    metas_descarga: p.descarga,
    metas_record_minimo_meses: p.recordMinimoMeses,
  };
}

/* ───────────────────────── Las fórmulas (espejo de la base) ───────────────────────── */

/**
 * La referencia de un atleta en un deporte: la MEDIA de lo hecho en los meses
 * cerrados de la ventana, contando desde su primer mes con actividad (los
 * meses a cero DESPUÉS de empezar cuentan: son parte de su media). Si lo
 * planificado ese mes es menor, manda el plan (el entrenador ya adaptó el
 * plan de un lesionado: su referencia baja sola, sin mirar ninguna lesión).
 *
 * `mensual`: lo hecho en cada mes de la ventana, de más antiguo a más
 * reciente, YA recortado al primer mes con actividad (el primero > 0 del
 * Total). Vacío = sin datos en la ventana → 0 (no pesa ni suma ese mes).
 * `plan`: lo planificado ese mes en esa unidad; `null`, 0 o sin dato = no
 * recorta.
 */
export function referenciaDeAtleta(mensual: readonly number[], plan: number | null = null): number {
  if (mensual.length === 0) return 0;
  const media = mensual.reduce((s, v) => s + Math.max(0, v), 0) / mensual.length;
  return plan != null && plan > 0 ? Math.min(media, plan) : media;
}

/**
 * Lo que cuenta de lo hecho por un atleta para la barra del grupo: lo real
 * con tope en `tope × su referencia`. Sin referencia (0) no suma. El atleta
 * sigue viendo lo REAL en «Tu parte».
 */
export function aporteConTope(real: number, referencia: number, tope: number = PARAMETROS_METAS_MES.tope): number {
  if (!(referencia > 0) || !(real > 0)) return 0;
  return Math.min(real, tope * referencia);
}

export interface ParteDeAtleta {
  /** Lo hecho este mes en esa unidad. */
  real: number;
  /** Su referencia congelada el día 1. */
  referencia: number;
  /** Fuera del mes por decisión del entrenador (en silencio) o porque ya no comparte. */
  excluido?: boolean;
}

/** Los que pesan: con referencia, sin excluir. */
export function participantesEfectivos(partes: readonly ParteDeAtleta[]): ParteDeAtleta[] {
  return partes.filter((p) => !p.excluido && p.referencia > 0);
}

/**
 * El objetivo del mes: suma de las referencias de quien pesa × el factor
 * (× el de descarga, si el entrenador lo marcó). Un objetivo puesto a mano
 * por el entrenador manda sobre todo. `null` = sin meta (modo `sin_meta` o
 * nadie con referencia).
 */
export function objetivoDelMes(
  partes: readonly ParteDeAtleta[],
  opciones: { modo?: ModoMeta; manual?: number | null; factor?: number; descarga?: number } = {},
): number | null {
  const { modo = "auto", manual = null, factor = PARAMETROS_METAS_MES.factor, descarga = PARAMETROS_METAS_MES.descarga } = opciones;
  if (modo === "sin_meta") return null;
  if (manual != null) return manual;
  const efectivos = participantesEfectivos(partes);
  if (efectivos.length === 0) return null;
  const suma = efectivos.reduce((s, p) => s + p.referencia, 0);
  return suma * factor * (modo === "descarga" ? descarga : 1);
}

/** Lo contado del grupo: suma de los aportes con tope de quien pesa. */
export function hechoContado(partes: readonly ParteDeAtleta[], tope: number = PARAMETROS_METAS_MES.tope): number {
  return participantesEfectivos(partes).reduce((s, p) => s + aporteConTope(p.real, p.referencia, tope), 0);
}

/** Un mes pasado del grupo para el récord: lo real y la referencia de cada atleta de HOY ese mes. */
export interface MesDeHistoria {
  mes: string;
  partes: readonly { real: number; referencia: number }[];
}

/**
 * El récord: el mejor mes de la historia de los miembros de hoy, sumando
 * aportes con tope (el mismo tope: un fuera de serie no lo deja inalcanzable).
 * `null` con menos de `recordMinimoMeses` meses con actividad del grupo.
 */
export function recordDelGrupo(
  historia: readonly MesDeHistoria[],
  opciones: { tope?: number; minimoMeses?: number } = {},
): number | null {
  const { tope = PARAMETROS_METAS_MES.tope, minimoMeses = PARAMETROS_METAS_MES.recordMinimoMeses } = opciones;
  const conActividad = historia.filter((m) => m.partes.some((p) => p.real > 0));
  if (conActividad.length < minimoMeses) return null;
  let mejor = 0;
  for (const m of historia) {
    const suma = m.partes.reduce((s, p) => s + aporteConTope(p.real, p.referencia, tope), 0);
    if (suma > mejor) mejor = suma;
  }
  return mejor > 0 ? mejor : null;
}

/**
 * ¿Se enseñan las cifras? Como la meta común semanal: hace falta que haya al
 * menos `metaMinimoParticipantes` OTROS atletas con referencia (restando lo suyo, el
 * agregado dejaría ver lo de uno o dos). Es el MISMO mínimo que la meta común
 * (`metaMinimoParticipantes`, `meta_minimo_participantes` en la base). El
 * entrenador ve siempre.
 */
export function cifrasVisibles(otros: number, esEntrenador: boolean, minimo: number = PARAMETROS_GRUPO_SOCIAL.metaMinimoParticipantes): boolean {
  return esEntrenador || otros >= minimo;
}

/* ───────────────────────── La fila de la base y lo que se pinta ───────────────────────── */

/** Una fila de `grupo_metas_mes` (RPC). Con pocos participantes, `hecho`, `objetivo`, `record` y `participantes` llegan a `null`. */
export interface FilaMetaMes {
  mes: string;
  clave: ClaveMeta;
  unidad: UnidadMeta;
  modo: ModoMeta;
  hecho: number | null;
  objetivo: number | null;
  record: number | null;
  alcanzada: boolean;
  record_batido: boolean;
  /** Lo suyo, real y sin tope: solo lo ve el atleta (el entrenador, `null`). */
  mi_parte: number | null;
  participantes: number | null;
}

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Una fila cruda de la RPC → `FilaMetaMes`, o `null` si no encaja. */
function filaDeMeta(x: Record<string, unknown> | null | undefined): FilaMetaMes | null {
  if (!x || !esClaveMeta(x.clave) || typeof x.mes !== "string") return null;
  return {
    mes: x.mes.slice(0, 7),
    clave: x.clave,
    unidad: UNIDAD_DE_META[x.clave],
    modo: x.modo === "descarga" || x.modo === "sin_meta" ? x.modo : "auto",
    hecho: num(x.hecho),
    objetivo: num(x.objetivo),
    record: num(x.record),
    alcanzada: x.alcanzada === true,
    record_batido: x.record_batido === true,
    mi_parte: num(x.mi_parte),
    participantes: num(x.participantes),
  };
}

/** Valida y normaliza las filas de la RPC; lo que no encaja se descarta. */
export function filasDeMetas(data: unknown): FilaMetaMes[] {
  if (!Array.isArray(data)) return [];
  const fuera = (data as Record<string, unknown>[]).map(filaDeMeta).filter((f): f is FilaMetaMes => f !== null);
  return fuera.sort((a, b) => CLAVES_META.indexOf(a.clave) - CLAVES_META.indexOf(b.clave));
}

/* ───────────────────────── El historial (la hoja de detalle) ───────────────────────── */

/** Una fila de `grupo_metas_historial`: la de `grupo_metas_mes` y si ese mes el grupo tuvo metas (`abierta`). */
export interface FilaDeHistorial extends FilaMetaMes {
  abierta: boolean;
}

/** Valida las filas de `grupo_metas_historial`; lo que no encaja se descarta. */
export function filasDeHistorial(data: unknown): FilaDeHistorial[] {
  if (!Array.isArray(data)) return [];
  const fuera: FilaDeHistorial[] = [];
  for (const x of data as Record<string, unknown>[]) {
    const f = filaDeMeta(x);
    if (f) fuera.push({ ...f, abierta: x.abierta === true });
  }
  return fuera;
}

/** Cuántos meses enseña la hoja de detalle de una meta (el actual incluido). */
export const MESES_DE_HISTORIAL = 6;

/** Un mes de la hoja de detalle de una meta. */
export interface MesDelHistorial {
  /** «YYYY-MM». */
  mes: string;
  /** «noviembre». */
  nombre: string;
  actual: boolean;
  /** «barra»: hay cifras del grupo; «sin_cifras»: grupo pequeño (solo si se llegó); «sin_meta»: ese mes el grupo no tuvo esta meta. */
  tipo: "barra" | "sin_cifras" | "sin_meta";
  hecho: string | null;
  objetivo: string | null;
  /** 0-100, con la MISMA escala para todos los meses (se comparan de un vistazo). */
  relleno: number;
  marcaMeta: number | null;
  alcanzada: boolean;
  /** El grupo batió su récord ese mes: la estrella. */
  recordBatido: boolean;
  /** Lo suyo (solo lo ve él); `null` si no aportó nada. */
  miParte: string | null;
  /** Para lectores de pantalla. */
  texto: string;
}

/**
 * Los últimos `n` meses de UNA meta, del más reciente al más antiguo. El mes en
 * curso sale de `actual` (lo que pinta la tarjeta, recién abierto); los demás,
 * de `grupo_metas_historial`. Un mes sin metas abiertas no tiene barra, solo
 * «Tu parte». Positivo siempre: de un mes sin llegar no se dice nada malo.
 */
export function historialDeMeta(
  filas: readonly FilaDeHistorial[],
  actual: FilaMetaMes | null,
  clave: ClaveMeta,
  hoy: string,
  n: number = MESES_DE_HISTORIAL,
): MesDelHistorial[] {
  let mes = claveMes(hoy);
  const meses: Array<{ mes: string; fila: FilaDeHistorial | null }> = [];
  for (let i = 0; i < n; i++) {
    const deLaBase = filas.find((f) => f.mes === mes && f.clave === clave) ?? null;
    const fila = i === 0 && actual && actual.clave === clave ? { ...actual, abierta: true } : deLaBase;
    meses.push({ mes, fila });
    mes = mesAnterior(mes);
  }
  const conCifras = (f: FilaDeHistorial | null) => !!f && f.abierta && f.modo !== "sin_meta" && f.hecho != null && f.objetivo != null;
  const escala = Math.max(1e-9, ...meses.filter((m) => conCifras(m.fila)).flatMap((m) => [m.fila!.hecho!, m.fila!.objetivo!]));
  const pos = (v: number) => Math.min(100, Math.max(0, (v / escala) * 100));
  const unidad = UNIDAD_DE_META[clave];
  return meses.map(({ mes: m, fila }, i) => {
    const nombre = nombreDelMes(m);
    const miParte = fila?.mi_parte != null && fila.mi_parte > 0 ? formatearMeta(unidad, fila.mi_parte) : null;
    const abierta = !!fila && fila.abierta && fila.modo !== "sin_meta";
    const alcanzada = abierta && fila!.alcanzada;
    const recordBatido = abierta && fila!.record_batido;
    const base = { mes: m, nombre, actual: i === 0, alcanzada, recordBatido, miParte };
    if (conCifras(fila)) {
      const hecho = formatearMeta(unidad, fila!.hecho!);
      const objetivo = formatearMeta(unidad, fila!.objetivo!);
      return {
        ...base,
        tipo: "barra" as const,
        hecho,
        objetivo,
        relleno: pos(fila!.hecho!),
        marcaMeta: pos(fila!.objetivo!),
        texto: `${nombre}: ${hecho} de ${objetivo}${alcanzada ? ", meta conseguida" : ""}${recordBatido ? ", récord del grupo" : ""}`,
      };
    }
    return {
      ...base,
      tipo: abierta ? ("sin_cifras" as const) : ("sin_meta" as const),
      hecho: null,
      objetivo: null,
      relleno: abierta && alcanzada ? 100 : 0,
      marcaMeta: null,
      texto: `${nombre}: ${recordBatido ? "récord del grupo" : alcanzada ? "meta conseguida" : abierta ? "meta del grupo" : "sin meta del grupo"}${miParte ? `, tu parte ${miParte}` : ""}`,
    };
  });
}

/**
 * Los meses que se enseñan: el actual y, los primeros `diasDelResumen` días,
 * también el anterior (el resumen del mes cerrado). Día 1 incluido.
 */
export function mesesAMostrar(hoy: string, p: ParametrosMetasMes = PARAMETROS_METAS_MES): { actual: string; cerrado: string | null } {
  const actual = claveMes(hoy);
  const dia = Number(hoy.slice(8, 10));
  return { actual, cerrado: dia <= p.diasDelResumen ? mesAnterior(actual) : null };
}

/** Día del mes y días que tiene (para el ritmo). */
export function diaDelMes(hoy: string): { dia: number; dias: number } {
  const [a, m, d] = hoy.split("-").map(Number);
  return { dia: d!, dias: new Date(Date.UTC(a!, m!, 0)).getUTCDate() };
}

export type RitmoDelMes = "por_delante" | "al_ritmo" | null;

/**
 * El ritmo respecto al reloj del mes, solo en positivo: «por delante»,
 * «al ritmo» o nada (nunca «atrasado»). Sin cifras o sin objetivo, nada.
 */
export function ritmoDelMes(
  hecho: number | null,
  objetivo: number | null,
  dia: number,
  dias: number,
  margen: number = PARAMETROS_METAS_MES.margenDeRitmo,
): RitmoDelMes {
  if (hecho == null || objetivo == null || !(objetivo > 0) || !(dias > 0)) return null;
  const ideal = (objetivo * dia) / dias;
  if (hecho >= ideal * (1 + margen)) return "por_delante";
  if (hecho >= ideal * (1 - margen)) return "al_ritmo";
  return null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «2026-11» → «noviembre». */
export function nombreDelMes(mes: string): string {
  return MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
}

const f = (n: number, dec: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec });

/** La cifra con su unidad: «31 km», «74 h», «19 ses.». Los km y las horas con un decimal si son pequeños. */
export function formatearMeta(unidad: UnidadMeta, valor: number): string {
  const dec = unidad === "sesiones" ? 0 : valor < 100 ? 1 : 0;
  return `${f(valor, dec)} ${unidad === "sesiones" ? "ses." : unidad}`;
}

export interface VistaDeMetaMensual {
  clave: ClaveMeta;
  nombre: string;
  /** `barra`: hay cifras; `sin_cifras`: grupo pequeño, solo se dice si se llegó; `sin_datos`: nada que enseñar. */
  tipo: "barra" | "sin_cifras" | "sin_datos";
  hecho: string | null;
  objetivo: string | null;
  record: string | null;
  /** 0-100: lo que llena la barra. */
  relleno: number;
  /** 0-100: dónde va la raya de la meta y la del récord. */
  marcaMeta: number | null;
  marcaRecord: number | null;
  ritmo: RitmoDelMes;
  alcanzada: boolean;
  recordBatido: boolean;
  miParte: string | null;
  /** Texto para lectores de pantalla. */
  texto: string;
}

/**
 * La fila de la base → lo que pinta la tarjeta. La barra tiene escala común:
 * el mayor de hecho, meta y récord es el 100 %. Sin cifras (grupo pequeño)
 * solo se dice si se llegó a la meta o se batió el récord.
 */
export function vistaDeMetaMensual(fila: FilaMetaMes, hoy: string, cerrado = false): VistaDeMetaMensual {
  const nombre = NOMBRE_DE_META[fila.clave];
  const miParte = fila.mi_parte != null ? formatearMeta(fila.unidad, fila.mi_parte) : null;
  const base = { clave: fila.clave, nombre, miParte, alcanzada: fila.alcanzada, recordBatido: fila.record_batido };
  if (fila.hecho == null || fila.objetivo == null) {
    const hayAlgo = fila.alcanzada || fila.record_batido;
    return {
      ...base,
      tipo: "sin_cifras",
      hecho: null,
      objetivo: null,
      record: null,
      relleno: hayAlgo ? 100 : 0,
      marcaMeta: null,
      marcaRecord: null,
      ritmo: null,
      texto: fila.record_batido ? `${nombre}: récord del grupo` : fila.alcanzada ? `${nombre}: meta conseguida` : `${nombre}: en marcha`,
    };
  }
  const escala = Math.max(fila.hecho, fila.objetivo, fila.record ?? 0, 1e-9);
  const pos = (v: number) => Math.min(100, Math.max(0, (v / escala) * 100));
  const { dia, dias } = diaDelMes(hoy);
  const ritmo = cerrado ? null : ritmoDelMes(fila.hecho, fila.objetivo, dia, dias);
  const hecho = formatearMeta(fila.unidad, fila.hecho);
  const objetivo = formatearMeta(fila.unidad, fila.objetivo);
  const record = fila.record != null ? formatearMeta(fila.unidad, fila.record) : null;
  return {
    ...base,
    tipo: "barra",
    hecho,
    objetivo,
    record,
    relleno: pos(fila.hecho),
    marcaMeta: pos(fila.objetivo),
    marcaRecord: fila.record != null ? pos(fila.record) : null,
    ritmo,
    texto: `${nombre}: ${hecho} de ${objetivo}${record ? `, récord ${record}` : ""}${fila.alcanzada ? ", meta conseguida" : ""}`,
  };
}

/** «4 metas de 6» del mes cerrado; `null` si no hay metas. */
export function resumenDelMesCerrado(filas: readonly FilaMetaMes[]): { conseguidas: number; total: number; record: boolean } | null {
  if (filas.length === 0) return null;
  return {
    conseguidas: filas.filter((x) => x.alcanzada).length,
    total: filas.length,
    record: filas.some((x) => x.record_batido),
  };
}
