/**
 * LOS AVISOS PUSH DE LAS METAS DEL MES que manda el cron (spec
 * `docs/specs/grupo-social/metas-mensuales/DISENO.md` §2.7 y §2.9): a quién y
 * de qué. PURO (sin Supabase ni web-push): lo prueba `avisos-metas.test.ts`.
 *
 *   · «Empujón» (`empujon_mes`): en los últimos `empujonDias` días del mes, a
 *     quien participa en una meta (referencia > 0 y no excluido en silencio
 *     por el entrenador) que va por DETRÁS del ritmo lineal pero aún es
 *     ALCANZABLE (lo hecho ≥ `empujonMinimo` × lo esperado a la fecha y la
 *     proyección lineal ≥ `empujonProyeccion` × la meta). Nunca en una meta de
 *     descarga o «sin meta», nunca a quien está de descarga esta semana, y
 *     solo si el grupo enseña cifras a ese atleta (≥ `meta_minimo_participantes`
 *     OTROS: en un grupo pequeño «vais justos» delataría a los demás). UNO por
 *     atleta y mes, juntando las metas. El texto no lleva cifras ni culpa.
 *   · Cierre del mes (`cierre_mes`): los primeros `diasDelResumen` días, a
 *     quien hoy comparte en un grupo que el mes pasado consiguió alguna meta o
 *     batió algún récord: «X de Y metas» y los récords, sin cifras de nadie.
 *     Nunca hay aviso de «vais mal»: sin meta ni récord, no hay cierre.
 *
 * Los datos salen de `grupo_metas_avisos_estado` (agregado con tope + si el
 * atleta participa / está de descarga) y los parámetros de
 * `grupo_metas_avisos_parametros` (migración `20261109130000`). Los
 * interruptores `metas_aviso_empujon` / `metas_aviso_cierre` (1/0) los apagan.
 *
 * Quién lo usa: `cron-insignias.ts` (la pasada diaria) y `lib/push/metas-push.ts`
 * (los tipos del aviso). Solo de la app del entrenador (no es espejo de Nexo).
 */

import { esClaveMeta, PARAMETROS_METAS_MES, type ClaveMeta, type ModoMeta, diaDelMes } from "@/lib/grupo-social/metas-mes";
import { PARAMETROS_GRUPO_SOCIAL } from "@/lib/grupo-social/parametros";

/** Parámetros de los avisos (sembrados en la base con las claves de `parametrosAvisosParaLaBase`). */
export const PARAMETROS_AVISOS_METAS = {
  /** Interruptor del empujón: 1 encendido, 0 apagado. */
  empujon: 1,
  /** Interruptor del cierre del mes: 1 encendido, 0 apagado. */
  cierre: 1,
  /** El empujón se manda cuando quedan como mucho estos días del mes (sin contar hoy). */
  empujonDias: 5,
  /** Lo hecho tiene que ser al menos esta fracción de lo esperado a la fecha. */
  empujonMinimo: 0.85,
  /** La proyección lineal tiene que llegar a esta fracción de la meta. */
  empujonProyeccion: 0.95,
} as const;

export type ParametrosAvisosMetas = { -readonly [K in keyof typeof PARAMETROS_AVISOS_METAS]: number } & {
  /** `meta_minimo_participantes`: OTROS que hacen falta para enseñar cifras del grupo. */
  minimoParticipantes: number;
};

export const PARAMETROS_AVISOS_POR_DEFECTO: ParametrosAvisosMetas = {
  ...PARAMETROS_AVISOS_METAS,
  minimoParticipantes: PARAMETROS_GRUPO_SOCIAL.metaMinimoParticipantes,
};

/** Lo que la base siembra en `private.grupo_social_parametros`. */
export function parametrosAvisosParaLaBase(p: typeof PARAMETROS_AVISOS_METAS = PARAMETROS_AVISOS_METAS): Record<string, number> {
  return {
    metas_aviso_empujon: p.empujon,
    metas_aviso_cierre: p.cierre,
    metas_empujon_dias: p.empujonDias,
    metas_empujon_minimo: p.empujonMinimo,
    metas_empujon_proyeccion: p.empujonProyeccion,
  };
}

const CLAVE_DE_PARAMETRO: Record<string, keyof ParametrosAvisosMetas> = {
  metas_aviso_empujon: "empujon",
  metas_aviso_cierre: "cierre",
  metas_empujon_dias: "empujonDias",
  metas_empujon_minimo: "empujonMinimo",
  metas_empujon_proyeccion: "empujonProyeccion",
  meta_minimo_participantes: "minimoParticipantes",
};

/** Las filas `{clave, valor}` de `grupo_metas_avisos_parametros` → parámetros (lo que falte, por defecto). PURA. */
export function parametrosDesdeFilas(data: unknown): ParametrosAvisosMetas {
  const p: ParametrosAvisosMetas = { ...PARAMETROS_AVISOS_POR_DEFECTO };
  for (const x of (Array.isArray(data) ? data : []) as Array<Record<string, unknown> | null>) {
    const k = x && typeof x.clave === "string" ? CLAVE_DE_PARAMETRO[x.clave] : undefined;
    const v = x ? Number(x.valor) : NaN;
    if (k && Number.isFinite(v)) p[k] = v;
  }
  return p;
}

/* ───────────────────────── Los datos ───────────────────────── */

/** Una fila de `grupo_metas_avisos_estado` ya validada. */
export interface FilaEstadoMeta {
  group_id: string;
  /** «YYYY-MM». */
  mes: string;
  clave: ClaveMeta;
  modo: ModoMeta;
  /** Contado con tope; `null` si la base no lo da. */
  hecho: number | null;
  objetivo: number | null;
  alcanzada: boolean;
  record_batido: boolean;
  /** Atletas con referencia en la meta (el que recibe incluido si participa). */
  participantes: number;
  athlete_id: string;
  /** Referencia > 0 y no excluido por el entrenador. */
  participa: boolean;
  /** Microciclo REC o mesociclo de descarga esta semana. */
  de_descarga: boolean;
}

const MODOS: readonly ModoMeta[] = ["auto", "descarga", "sin_meta"];
const numONull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Las filas de `grupo_metas_avisos_estado` validadas; lo que no encaja se descarta. PURA. */
export function filasDeEstado(data: unknown): FilaEstadoMeta[] {
  const out: FilaEstadoMeta[] = [];
  for (const x of (Array.isArray(data) ? data : []) as Array<Record<string, unknown> | null>) {
    if (!x || typeof x.group_id !== "string" || typeof x.athlete_id !== "string" || !esClaveMeta(x.clave)) continue;
    const mes = typeof x.mes === "string" ? x.mes.slice(0, 7) : "";
    if (!/^\d{4}-\d{2}$/.test(mes) || !MODOS.includes(x.modo as ModoMeta)) continue;
    out.push({
      group_id: x.group_id,
      mes,
      clave: x.clave,
      modo: x.modo as ModoMeta,
      hecho: numONull(x.hecho),
      objetivo: numONull(x.objetivo),
      alcanzada: x.alcanzada === true,
      record_batido: x.record_batido === true,
      participantes: numONull(x.participantes) ?? 0,
      athlete_id: x.athlete_id,
      participa: x.participa === true,
      de_descarga: x.de_descarga === true,
    });
  }
  return out;
}

/* ───────────────────────── Los avisos ───────────────────────── */

/** Un hito de meta/récord del mes en curso (el aviso de la fase 2). */
export interface AvisoDeMeta {
  tipo: "meta" | "record";
  meta: ClaveMeta;
}

/** El aviso de metas de UN atleta en UN día (como mucho uno). */
export type AvisoDelDia =
  | { tipo: "hitos"; mes: string; avisos: AvisoDeMeta[] }
  | { tipo: "empujon"; mes: string; metas: ClaveMeta[] }
  | { tipo: "cierre"; mes: string; conseguidas: number; total: number; records: ClaveMeta[] };

/** Lo que se apunta en `grupo_metas_avisos_marcar` y, si es nuevo, se avisa. */
export interface AvisoMarcable {
  athlete_id: string;
  motivo: "empujon_mes" | "cierre_mes";
  /** «group_id:YYYY-MM:empujon» / «group_id:YYYY-MM:cierre». */
  item_id: string;
  aviso: AvisoDelDia;
}

const ORDEN = (c: ClaveMeta) => ["total", "natacion", "ciclismo", "carrera", "fuerza"].indexOf(c);

/** Hoy cabe el empujón: quedan entre 1 y `empujonDias` días del mes (sin contar hoy). PURA. */
export function enVentanaDeEmpujon(hoy: string, p: Pick<ParametrosAvisosMetas, "empujonDias">): boolean {
  const { dia, dias } = diaDelMes(hoy);
  const quedan = dias - dia;
  return quedan >= 1 && quedan <= p.empujonDias;
}

/** Hoy cabe el cierre del mes anterior: los primeros días, los del resumen en pantalla. PURA. */
export function enVentanaDeCierre(hoy: string, diasDelResumen: number = PARAMETROS_METAS_MES.diasDelResumen): boolean {
  return Number(hoy.slice(8, 10)) <= diasDelResumen;
}

/**
 * La meta va por detrás del ritmo lineal (el mismo de la tarjeta de Nexo:
 * objetivo × día / días) pero aún se alcanza: lo hecho llega al
 * `empujonMinimo` de lo esperado y la proyección lineal al `empujonProyeccion`
 * de la meta. Solo metas en modo «auto» y aún no alcanzadas. PURA.
 */
export function metaPideEmpujon(
  fila: Pick<FilaEstadoMeta, "modo" | "hecho" | "objetivo" | "alcanzada">,
  hoy: string,
  p: Pick<ParametrosAvisosMetas, "empujonMinimo" | "empujonProyeccion">,
): boolean {
  if (fila.modo !== "auto" || fila.alcanzada) return false;
  const { hecho, objetivo } = fila;
  if (hecho == null || objetivo == null || !(objetivo > 0)) return false;
  const { dia, dias } = diaDelMes(hoy);
  const esperado = (objetivo * dia) / dias;
  if (!(hecho < esperado)) return false;
  const proyeccion = (hecho * dias) / dia;
  return hecho >= p.empujonMinimo * esperado && proyeccion >= p.empujonProyeccion * objetivo;
}

/**
 * A quién mandar el empujón del mes en curso: UNO por atleta y mes con todas
 * sus metas que lo piden. Fuera quien no participa en esa meta (sin
 * referencia o excluido en silencio), quien está de descarga y el grupo
 * pequeño (menos de `minimoParticipantes` OTROS). PURA.
 */
export function seleccionarEmpujon(filas: readonly FilaEstadoMeta[], hoy: string, p: ParametrosAvisosMetas): AvisoMarcable[] {
  if (p.empujon < 1 || !enVentanaDeEmpujon(hoy, p)) return [];
  const porAtleta = new Map<string, { group_id: string; mes: string; metas: Set<ClaveMeta> }>();
  for (const f of filas) {
    if (!f.participa || f.de_descarga) continue;
    if (f.participantes - 1 < p.minimoParticipantes) continue;
    if (!metaPideEmpujon(f, hoy, p)) continue;
    const e = porAtleta.get(f.athlete_id) ?? { group_id: f.group_id, mes: f.mes, metas: new Set<ClaveMeta>() };
    e.metas.add(f.clave);
    porAtleta.set(f.athlete_id, e);
  }
  return [...porAtleta].map(([athlete_id, e]) => ({
    athlete_id,
    motivo: "empujon_mes" as const,
    item_id: `${e.group_id}:${e.mes}:empujon`,
    aviso: { tipo: "empujon" as const, mes: e.mes, metas: [...e.metas].sort((a, b) => ORDEN(a) - ORDEN(b)) },
  }));
}

/**
 * El cierre del mes pasado: por grupo, cuántas metas (fuera las «sin meta») se
 * consiguieron y qué récords se batieron; a cada atleta que hoy comparte en
 * ese grupo, UN aviso. Sin meta conseguida ni récord, nada. PURA.
 */
export function seleccionarCierre(filas: readonly FilaEstadoMeta[], hoy: string, p: Pick<ParametrosAvisosMetas, "cierre">): AvisoMarcable[] {
  if (p.cierre < 1 || !enVentanaDeCierre(hoy)) return [];
  const grupos = new Map<string, { mes: string; metas: Map<ClaveMeta, FilaEstadoMeta>; atletas: Set<string> }>();
  for (const f of filas) {
    if (f.modo === "sin_meta") continue;
    const g = grupos.get(f.group_id) ?? { mes: f.mes, metas: new Map(), atletas: new Set<string>() };
    g.metas.set(f.clave, f);
    g.atletas.add(f.athlete_id);
    grupos.set(f.group_id, g);
  }
  const out: AvisoMarcable[] = [];
  const vistos = new Set<string>();
  for (const [group_id, g] of grupos) {
    const metas = [...g.metas.values()];
    const conseguidas = metas.filter((m) => m.alcanzada).length;
    const records = metas.filter((m) => m.record_batido).map((m) => m.clave).sort((a, b) => ORDEN(a) - ORDEN(b));
    if (conseguidas === 0 && records.length === 0) continue;
    for (const athlete_id of g.atletas) {
      if (vistos.has(athlete_id)) continue;
      vistos.add(athlete_id);
      out.push({
        athlete_id,
        motivo: "cierre_mes",
        item_id: `${group_id}:${g.mes}:cierre`,
        aviso: { tipo: "cierre", mes: g.mes, conseguidas, total: metas.length, records },
      });
    }
  }
  return out;
}

/** Lo que devolvió `grupo_metas_avisos_marcar` → los candidatos que eran NUEVOS. PURA. */
export function nuevosDe(candidatos: readonly AvisoMarcable[], marcados: unknown): AvisoMarcable[] {
  const llave = (a: { athlete_id?: unknown; motivo?: unknown; item_id?: unknown }) => `${a.athlete_id}|${a.motivo}|${a.item_id}`;
  const nuevos = new Set(((Array.isArray(marcados) ? marcados : []) as Array<Record<string, unknown> | null>).filter(Boolean).map((x) => llave(x!)));
  return candidatos.filter((c) => nuevos.has(llave(c)));
}
