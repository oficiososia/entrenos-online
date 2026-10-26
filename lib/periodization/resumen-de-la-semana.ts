/**
 * resumen-de-la-semana.ts — LO QUE DICE el resumen de una semana del
 * calendario del atleta, como la columna de TrainingPeaks (petición del
 * entrenador, 23-oct-2026): arriba su CTL · ATL · TSB; debajo, por filas,
 * PLANIFICADO / HECHO con la barra de lo cumplido —duración total, TSS, y de
 * cada deporte su duración y su distancia, la fuerza en sesiones—; y al pie
 * lo hecho de bici: km, desnivel y kJ.
 *
 * Ninguna cuenta es nueva; aquí solo se ELIGEN las filas y se escriben:
 *   · lo planificado: `volumenesDelPlan` (lib/carga/volumenes.ts) sobre las
 *     asignaciones de la semana, que es la cuenta única
 *     (`totales-por-disciplina.ts`) con el TSS de `medidaDeCarga`;
 *   · lo hecho: `hechoDeLasSemanas` (el mismo archivo), las actividades
 *     fundidas y el TSS del PMC — lo de la tabla de volúmenes de «Carga»;
 *   · la forma: la del mapa de temporada en el domingo de la semana
 *     (`SemanaMapa.ctl/atl/tsb`, real o prevista), no se recalcula.
 *
 * SIN DATO NO ES CERO: una suma sin ningún sumando con dato dice «—»; con
 * solo algunos, «≥» delante (`textoDeSuma`). Lo hecho que no se pudo leer
 * dice «—» en todas sus celdas. Una semana que aún no ha empezado no tiene
 * hecho (ni barra). Una semana leída sin actividades sí: su «0:00» es de verdad.
 * Lo marcado hecho sin actividad cuenta con lo planificado (`hecho-del-dia.ts`,
 * caso (b)) y su fila lo dice con `segunPlan` (la pinta con «≈»).
 *
 * La fuerza planificada se cuenta en SESIONES, no en horas: la cuenta única no
 * le da horas a la fuerza (regla 5 de `totales-por-disciplina.ts`). La
 * distancia de bici planificada no se pinta (el plan casi nunca la fija); la
 * hecha va al pie con su desnivel y su trabajo.
 *
 * PURO. Lo pinta `components/periodization/resumen-de-la-semana.tsx`; lo
 * prueba `resumen-de-la-semana.test.ts`.
 */

import { formatHorasMinutos, formatNumber } from "@/lib/format";
import { textoDeSuma, type Suma, type Volumenes } from "@/lib/carga/volumenes";
import { shiftIso } from "./utils";

/** La forma de la semana en su domingo (del mapa). */
export interface FormaDeLaSemana {
  ctl: number;
  atl: number;
  tsb: number;
  /** Proyectada (la semana no ha acabado o es futura), no real. */
  prevista: boolean;
}

/** Lo hecho de la semana, con su porqué cuando no lo hay. */
export type LoHechoDeLaSemana =
  | { estado: "ok"; volumenes: Volumenes }
  /** Aún no ha empezado: no hay hecho que enseñar. */
  | { estado: "futura" }
  /** No se pudo leer: «—», nunca ceros. */
  | { estado: "error" };

/** Lo hecho de la semana del lunes `lunes`, de lo leído para el mes. */
export function loHechoDeLaSemana(
  lunes: string,
  hoy: string,
  leido: { estado: "ok"; porLunes: Record<string, Volumenes> } | { estado: "error" } | null | undefined,
): LoHechoDeLaSemana | null {
  if (lunes > hoy) return { estado: "futura" };
  if (!leido) return null;
  if (leido.estado === "error") return { estado: "error" };
  const v = leido.porLunes[lunes];
  return v ? { estado: "ok", volumenes: v } : { estado: "error" };
}

export type DeporteDelResumen = "total" | "natacion" | "ciclismo" | "carrera" | "fuerza";

export interface FilaDelResumen {
  /** Única en la semana: `natacion-duracion`. */
  clave: string;
  deporte: DeporteDelResumen;
  medida: "duracion" | "tss" | "distancia" | "sesiones";
  /** Lo planificado en texto; `null` = no hay plan de eso. */
  plan: string | null;
  /** Lo hecho en texto; `null` = no aplica (semana futura). */
  hecho: string | null;
  /** Hecho ÷ planificado (sin tope: 1,2 = 120 %); `null` = no hay con qué. */
  fraccion: number | null;
  /** Lo hecho incluye sesiones marcadas sin datos, contadas con lo planificado (`Volumenes.segunPlan`). */
  segunPlan: boolean;
}

/** Lo hecho de bici, al pie. Cada valor `null` si ninguna actividad lo trae. */
export interface ExtrasDeBici {
  km: string | null;
  desnivel: string | null;
  kj: string | null;
}

export interface ResumenDeLaSemana {
  filas: FilaDelResumen[];
  bici: ExtrasDeBici | null;
}

function vacia(s: Suma): boolean {
  return s.conDato === 0 && s.sinDato === 0;
}

const horas = (v: number) => formatHorasMinutos(v);
const entero = (v: number) => formatNumber(v);
function km(metros: number): string {
  const k = metros / 1000;
  return formatNumber(k, k >= 100 || Number.isInteger(k) ? 0 : 1);
}

/** El plan de una suma: `null` si no hay plan de eso; «—» / «≥» si le falta dato. */
function textoDelPlan(s: Suma | null, formato: (v: number) => string): string | null {
  if (!s || vacia(s)) return null;
  return textoDeSuma(s, formato);
}

/** Lo hecho de una suma: leído y vacío es un cero de verdad. */
function textoDelHecho(s: Suma | null, hecho: LoHechoDeLaSemana, formato: (v: number) => string): string | null {
  if (hecho.estado === "futura") return null;
  if (hecho.estado === "error" || !s) return "—";
  return vacia(s) ? formato(0) : textoDeSuma(s, formato);
}

function fraccionDe(plan: Suma | null, hecho: Suma | null, estado: LoHechoDeLaSemana): number | null {
  if (estado.estado !== "ok" || !plan || !hecho || !(plan.valor > 0) || hecho.sinDato > 0 && hecho.conDato === 0) return null;
  return hecho.valor / plan.valor;
}

/** Las filas, en el orden de TrainingPeaks; un deporte sin plan ni hecho no sale. */
export function resumenDeLaSemana(plan: Volumenes | null, hecho: LoHechoDeLaSemana): ResumenDeLaSemana {
  const v = hecho.estado === "ok" ? hecho.volumenes : null;
  const filas: FilaDelResumen[] = [];
  const hayHecho = (s: Suma | null | undefined) => s != null && s.conDato > 0;

  const fila = (
    deporte: DeporteDelResumen,
    medida: FilaDelResumen["medida"],
    p: Suma | null,
    h: Suma | null,
    formato: (v: number) => string,
    siempre = false,
    segunPlan = 0,
  ) => {
    const textoPlan = textoDelPlan(p, formato);
    if (!siempre && textoPlan == null && !hayHecho(h)) return;
    const textoHecho = textoDelHecho(h, hecho, formato);
    filas.push({
      clave: `${deporte}-${medida}`,
      deporte,
      medida,
      plan: textoPlan ?? (siempre ? formato(0) : null),
      hecho: textoHecho,
      fraccion: fraccionDe(p, h, hecho),
      segunPlan: hecho.estado === "ok" && segunPlan > 0 && textoHecho !== "—",
    });
  };

  fila("total", "duracion", plan?.segundos ?? null, v?.segundos ?? null, horas, true, v?.segunPlan);
  fila("total", "tss", plan?.tss ?? null, v?.tss ?? null, entero, true, v?.segunPlan);
  for (const d of ["natacion", "ciclismo", "carrera"] as const) {
    const p = plan?.columnas[d] ?? null;
    const h = v?.columnas[d] ?? null;
    fila(d, "duracion", p?.segundos ?? null, h?.segundos ?? null, horas, false, h?.segunPlan);
    if (d === "natacion") fila(d, "distancia", p?.metros ?? null, h?.metros ?? null, entero, false, h?.segunPlan);
    if (d === "carrera") fila(d, "distancia", p?.metros ?? null, h?.metros ?? null, km, false, h?.segunPlan);
  }

  // La fuerza, en sesiones (la cuenta única no le da horas).
  const fp = plan?.columnas.fuerza.sesiones ?? 0;
  const fh = v?.columnas.fuerza.sesiones ?? 0;
  if (fp > 0 || fh > 0) {
    filas.push({
      clave: "fuerza-sesiones",
      deporte: "fuerza",
      medida: "sesiones",
      plan: fp > 0 ? entero(fp) : null,
      hecho: hecho.estado === "futura" ? null : hecho.estado === "error" ? "—" : entero(fh),
      fraccion: hecho.estado === "ok" && fp > 0 ? fh / fp : null,
      segunPlan: hecho.estado === "ok" && (v?.columnas.fuerza.segunPlan ?? 0) > 0,
    });
  }

  const bici = v && v.columnas.ciclismo.sesiones > 0 ? extrasDeBici(v) : null;
  return { filas, bici };
}

function extrasDeBici(v: Volumenes): ExtrasDeBici | null {
  const c = v.columnas.ciclismo;
  const out: ExtrasDeBici = {
    km: c.metros.conDato > 0 ? textoDeSuma(c.metros, km) : null,
    desnivel: c.desnivel.conDato > 0 ? textoDeSuma(c.desnivel, entero) : null,
    kj: c.kj.conDato > 0 ? textoDeSuma(c.kj, entero) : null,
  };
  return out.km || out.desnivel || out.kj ? out : null;
}

/** La forma de la semana del lunes `lunes` de las semanas del mapa (su domingo). */
export function formaDeLaSemana(
  semanas: ReadonlyArray<{ inicio: string; ctl: number | null; atl: number | null; tsb: number | null; origen_forma?: string | null }>,
  lunes: string,
  hoy: string,
): FormaDeLaSemana | null {
  const s = semanas.find((x) => x.inicio === lunes);
  if (!s || s.ctl == null || s.atl == null || s.tsb == null) return null;
  return { ctl: s.ctl, atl: s.atl, tsb: s.tsb, prevista: s.origen_forma === "prevista" || shiftIso(lunes, 6) >= hoy };
}
