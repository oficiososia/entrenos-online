/**
 * LAS BARRAS POR SEMANA — la «Distance by Week» de TrainingPeaks: el volumen
 * de cada semana del último año de UN deporte (natación, bici o carrera) en
 * una métrica (distancia, tiempo o TSS), su media y, en la semana en curso y
 * las que vienen, lo planificado que falta encima de lo hecho.
 *
 * No hay cuenta nueva: es la tabla de volúmenes por semanas
 * (`tablaDeVolumenes`, `volumenes.ts`) leída con otro periodo, el de
 * `periodoDeLasBarras`: las semanas ISO enteras de los últimos 365 días más
 * las `SEMANAS_FUTURAS` que vienen. Lo hecho son las actividades ya fundidas
 * (una sesión que llega por intervals.icu y por TrainingPeaks cuenta una vez), con
 * las mismas reglas de horas (el nado, con su tiempo transcurrido); el TSS es
 * el del PMC por disciplina; lo planificado, lo puesto en cualquier plan suyo
 * con la cuenta única. Así la barra y la fila de la tabla nunca dan dos
 * números distintos para la misma semana.
 *
 * La MEDIA es la de las semanas ACABADAS del año (las que no tienen nada
 * cuentan como 0, como en TrainingPeaks): la semana en curso, a medias, la
 * bajaría.
 *
 * Puro. Lo llama la página de análisis (con `leerVolumenes`) y lo pinta
 * `components/carga/barras-semanales.tsx`.
 */
import { lunesDe } from "@/lib/periodization/carga-del-plan";
import { shiftIso } from "@/lib/periodization/utils";
import type { PeriodoCurva } from "./periodo-curva";
import type { TablaDeVolumenes, Volumenes } from "./volumenes";

export const DEPORTES_DE_BARRAS = ["carrera", "ciclismo", "natacion"] as const;
export type DeporteDeBarras = (typeof DEPORTES_DE_BARRAS)[number];

export const METRICAS_DE_BARRAS = ["distancia", "tiempo", "tss"] as const;
export type MetricaDeBarras = (typeof METRICAS_DE_BARRAS)[number];

/** Semanas después de la de hoy que se pintan si tienen plan. */
export const SEMANAS_FUTURAS = 4;

/** El periodo que se lee: del lunes de hace 365 días al domingo de dentro de `SEMANAS_FUTURAS` semanas. */
export function periodoDeLasBarras(hoy: string): PeriodoCurva {
  return {
    preset: "fechas",
    desde: lunesDe(shiftIso(hoy, -364)),
    hasta: shiftIso(lunesDe(hoy), 7 * SEMANAS_FUTURAS + 6),
    anterior: null,
    comparar: false,
    fechasPedidas: null,
    aviso: null,
  };
}

export type EstadoDeSemana = "pasada" | "en_curso" | "futura";

export interface BarraSemanal {
  /** Lunes. */
  inicio: string;
  /** Domingo. */
  fin: string;
  estado: EstadoDeSemana;
  /** Lo hecho, en la unidad base (m, s o TSS). 0 = nada. */
  hecho: number;
  /** Lo planificado de ese deporte; `null` = sin plan. */
  plan: number | null;
}

export interface SerieDeBarras {
  semanas: BarraSemanal[];
  /** La media de lo hecho en las semanas acabadas; `null` sin ninguna. */
  media: number | null;
}

/** Las seis series (3 deportes × 3 métricas) que pinta la gráfica, en la unidad base. */
export type BarrasSemanales = Record<DeporteDeBarras, Record<MetricaDeBarras, SerieDeBarras>>;

function valorDe(v: Volumenes, deporte: DeporteDeBarras, metrica: MetricaDeBarras): number {
  const c = v.columnas[deporte];
  if (metrica === "distancia") return c.metros.valor;
  if (metrica === "tiempo") return c.segundos.valor;
  return c.tss.valor;
}

/** ¿Hay plan de ese deporte en la semana? Sesiones, horas, metros o TSS. */
function hayPlan(v: Volumenes | null, deporte: DeporteDeBarras): boolean {
  if (!v) return false;
  const c = v.columnas[deporte];
  return c.sesiones > 0 || c.segundos.conDato > 0 || c.metros.conDato > 0 || c.tss.conDato > 0;
}

/** De la tabla de volúmenes POR SEMANAS del periodo `periodoDeLasBarras` → las barras. */
export function barrasSemanales(tabla: TablaDeVolumenes, hoy: string): BarrasSemanales {
  const filas = [...tabla.filas].sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
  const estado = (inicio: string, fin: string): EstadoDeSemana => (fin < hoy ? "pasada" : inicio > hoy ? "futura" : "en_curso");

  const out = {} as BarrasSemanales;
  for (const deporte of DEPORTES_DE_BARRAS) {
    out[deporte] = {} as Record<MetricaDeBarras, SerieDeBarras>;
    for (const metrica of METRICAS_DE_BARRAS) {
      let semanas: BarraSemanal[] = filas.map((f) => ({
        inicio: f.inicio,
        fin: f.fin,
        estado: estado(f.inicio, f.fin),
        hecho: valorDe(f.hecho, deporte, metrica),
        plan: hayPlan(f.plan, deporte) ? valorDe(f.plan!, deporte, metrica) : null,
      }));
      // Las futuras del final sin plan de este deporte no se pintan.
      while (semanas.length > 0 && semanas.at(-1)!.estado === "futura" && semanas.at(-1)!.plan == null) {
        semanas = semanas.slice(0, -1);
      }
      const acabadas = semanas.filter((s) => s.estado === "pasada");
      out[deporte][metrica] = {
        semanas,
        media: acabadas.length > 0 ? acabadas.reduce((t, s) => t + s.hecho, 0) / acabadas.length : null,
      };
    }
  }
  return out;
}
