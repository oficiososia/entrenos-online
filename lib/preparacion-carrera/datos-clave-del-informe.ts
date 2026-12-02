// ESPEJO de entrenos-atleta/lib/preparacion-carrera/datos-clave-del-informe.ts — idéntico. Nace en Nexo; aquí lo usa la copia de `informe-impreso.tsx` (la pestaña «Nexo» de la revisión).
// ORIGINAL; entrenos-online/lib/preparacion-carrera/datos-clave-del-informe.ts es su ESPEJO idéntico (`COPIAS_EN_EL_ENTRENADOR`, `npm run espejo:check`): lo usa `informe-impreso.tsx`, que el entrenador también copia.
/**
 * LOS DATOS CLAVE DEL INFORME, en UN sitio para los dos que los enseñan:
 *   · `cifrasDelResumen`: el arranque del informe (`informe-impreso.tsx`, «Resumen»):
 *     tres cifras grandes (el tiempo final con su ±, el ritmo, los hidratos por hora) y,
 *     en pequeño, la bebida y el sodio;
 *   · `datosClaveDelInforme`: la columna fija de la vista web en escritorio
 *     (`components/preparacion-carrera/informe-web.tsx`): la salida (y su oleada), el
 *     tiempo final y el ritmo, lo que se mira el día de la carrera. La columna no sale
 *     mientras el resumen está a la vista: dice lo mismo (`informe-web.tsx`).
 * NO CALCULA: lee las cifras de `cifras.plan` con los formatos del informe y respeta lo
 * que el entrenador ocultó (lo de «Ritmo y estrategia» solo si está visible). Puro.
 */
import { fmtDuracion, fmtFecha, fmtRango, fmtRangoDeRitmo } from "./informe";
import type { CifrasDelInforme, FotoDeLaCarrera, InformeDeCarrera } from "./modelo";
import { estaVisible } from "./motor/secciones";
import type { PlanDelInforme } from "./plan";
import { fmtEntre, fmtReloj } from "./rango";

export interface DatoClave {
  k: string;
  v: string;
  /** Una línea corta debajo o al lado («oleada 8», «±6 min», «primera mitad»). */
  detalle?: string;
}

export interface DatosClaveDelInforme {
  carrera: string;
  /** «domingo 6 de diciembre de 2026 · Valencia». */
  linea: string;
  datos: DatoClave[];
}

export interface CifrasDelResumen {
  /** Las grandes: el tiempo final (o la duración), el ritmo (o la bici) y los hidratos por hora. */
  grandes: DatoClave[];
  /** Las pequeñas: la bebida y el sodio. */
  pequenas: DatoClave[];
}

type LoQueLee = Pick<InformeDeCarrera, "entradas" | "cifras" | "secciones">;

const BANDA: Record<string, string> = { baja: "Baja", moderada: "Moderada", alta: "Alta" };

/** El tiempo final si «Ritmo y estrategia» se ve y lo trae; si no, la duración prevista. */
function tiempoODuracion(plan: PlanDelInforme, conRitmo: boolean): DatoClave | null {
  if (conRitmo && plan.ritmo.aplica && plan.ritmo.tiempo_s) {
    return {
      k: "Tiempo final",
      v: fmtEntre(fmtReloj(plan.ritmo.tiempo_s.rapido), fmtReloj(plan.ritmo.tiempo_s.lento)),
      detalle: margenDelTiempo(plan.ritmo.tiempo_s.rapido, plan.ritmo.tiempo_s.lento),
    };
  }
  if (plan.duracion.min) return { k: plan.duracion.origen === "tipica" ? "Duración (genérica)" : "Duración prevista", v: fmtDuracion(plan.duracion.min * 60) };
  return null;
}

/** El ritmo (o, en triatlón sin ritmo a pie, la bici): solo con «Ritmo y estrategia» visible. */
function ritmoOBici(plan: PlanDelInforme, conRitmo: boolean): DatoClave | null {
  if (!conRitmo) return null;
  const t = plan.ritmo.tramos[0];
  if (t) return { k: "Ritmo", v: fmtRangoDeRitmo(t.s_km), detalle: plan.ritmo.tramos.length > 1 ? "primera mitad" : undefined };
  if (plan.bici.aplica) return { k: "Bici", v: plan.bici.pct_ftp ? fmtRango(plan.bici.pct_ftp, "% FTP") : "Con tu entrenador" };
  return null;
}

function hidratos(plan: PlanDelInforme): DatoClave {
  return {
    k: "Hidratos en carrera",
    v: plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : plan.hidratos.tipo === "poco" ? "Poco o enjuague" : "No hace falta",
  };
}

function bebidaYSodio(c: CifrasDelInforme): DatoClave[] {
  const bebida: DatoClave = { k: "Bebida", v: c.hidratacion.banda ? BANDA[c.hidratacion.banda]! : c.hidratacion.motivo === "menos_de_60_min" ? "Según la sed" : "Con la previsión" };
  // Sin banda, el sodio no tiene nada que decir: no se pinta (antes salía «—»).
  const sodio: DatoClave | null = c.sodio.banda ? { k: "Sodio", v: c.sodio.banda === "baja" ? "Al gusto" : BANDA[c.sodio.banda]! } : null;
  return sodio ? [bebida, sodio] : [bebida];
}

export function cifrasDelResumen(informe: LoQueLee): CifrasDelResumen | null {
  const plan = informe.cifras?.plan as PlanDelInforme | undefined;
  if (!plan || !informe.cifras) return null;
  const conRitmo = estaVisible(informe.secciones, "gestion");
  const grandes = [tiempoODuracion(plan, conRitmo), ritmoOBici(plan, conRitmo), hidratos(plan)].filter((d): d is DatoClave => d !== null);
  return { grandes, pequenas: bebidaYSodio(informe.cifras) };
}

export function datosClaveDelInforme(informe: LoQueLee): DatosClaveDelInforme | null {
  const carrera = informe.entradas?.carrera as FotoDeLaCarrera | undefined;
  const plan = informe.cifras?.plan as PlanDelInforme | undefined;
  if (!carrera || !plan) return null;
  const conRitmo = estaVisible(informe.secciones, "gestion");
  const datos: DatoClave[] = [];

  const hora = plan.salida?.hora ?? carrera.hora_salida ?? null;
  // Con oleadas, la de SU oleada (`plan.salida`), que no es la oficial de la cabecera del papel.
  if (hora) datos.push(plan.salida?.oleada ? { k: "Tu salida", v: hora, detalle: `oleada ${plan.salida.oleada.n}` } : { k: "Salida", v: hora });
  for (const d of [tiempoODuracion(plan, conRitmo), ritmoOBici(plan, conRitmo)]) if (d) datos.push(d);

  return { carrera: carrera.nombre, linea: [fmtFecha(carrera.fecha), carrera.ciudad].filter(Boolean).join(" · "), datos };
}

/** El margen de la meta tal cual sale del plan (la mitad de la horquilla): «±1 min», «±45 s». */
function margenDelTiempo(rapido: number, lento: number): string | undefined {
  const medio = Math.round((lento - rapido) / 2);
  if (!(medio > 0)) return undefined;
  return medio >= 60 && medio % 60 === 0 ? `±${medio / 60} min` : medio >= 60 ? `±${Math.round(medio / 60)} min` : `±${medio} s`;
}
