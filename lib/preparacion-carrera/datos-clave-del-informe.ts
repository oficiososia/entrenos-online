/**
 * LOS DATOS CLAVE DEL INFORME, en UN sitio para los que los enseñan en Nexo. NACE en
 * entrenos-online (el pintor único, 6-dic; aquí lo prueban la redacción y la media con corte)
 * y Nexo lo copia idéntico (`npm run espejo:check` del atleta):
 *   · `cifrasDelResumen`: las tres cifras de arriba de la antigua portada de la web (retirada con el pintor
 *     único, 6-dic: hoy la portada es la del pintor, `hoja-portada`, y no la usa ningún pintor; la
 *     guardan las pruebas de la redacción del resumen). TRES cifras y ninguna más (mejora 8, 4-dic:
 *     «el resumen de arriba es demasiado denso»): el tiempo con su ritmo, los hidratos por hora y
 *     la hora de salida. La bebida y el sodio bajan a «Comer y beber» (`bebidaYSodio`, dichos como
 *     qué hacer: `BEBIDA_EN_CORTO`, `SODIO_EN_CORTO`);
 *   · `datosClaveDelInforme`: la columna fija de la vista web en escritorio
 *     (`components/preparacion-carrera/informe-web.tsx`): la salida (y su oleada), el
 *     tiempo final y el ritmo, lo que se mira el día de la carrera. La columna no sale
 *     mientras el resumen está a la vista: dice lo mismo (`informe-web.tsx`).
 * NO CALCULA: lee las cifras de `cifras.plan` con los formatos del informe y respeta lo
 * que el entrenador ocultó (lo de «Tu plan de ritmo» solo si está visible). Puro.
 */
import { fmtDuracion, fmtFecha, fmtRango, fmtRangoDeRitmo } from "./informe";
import type { CifrasDelInforme, FotoDeLaCarrera, InformeDeCarrera } from "./modelo";
import { estaVisible } from "./motor/secciones";
import type { PlanDelInforme } from "./plan";
import { fmtTiempoFinal } from "./rango";

export interface DatoClave {
  k: string;
  v: string;
  /** Una línea corta debajo o al lado («oleada 8», «primera mitad»). */
  detalle?: string;
}

export interface DatosClaveDelInforme {
  carrera: string;
  /** «domingo 6 de diciembre de 2026 · Valencia». */
  linea: string;
  datos: DatoClave[];
}

export interface CifrasDelResumen {
  /** Las tres de arriba, en este orden: el tiempo (con su ritmo debajo), los hidratos por hora y la salida. Ninguna más. */
  grandes: DatoClave[];
}

type LoQueLee = Pick<InformeDeCarrera, "entradas" | "cifras" | "secciones">;

/**
 * LA BEBIDA Y EL SODIO, como qué hacer (QA 4-dic: «BEBIDA Baja» y «SODIO Al gusto» no se
 * entendían). Sin cifras: el informe nunca da L/h ni mg de sodio por hora (reglas.ts, H1–H2;
 * legal TEXTOS §4.3–4.4, CHECKLIST H-04), y «según la sed» es la pauta de consenso. Los mismos
 * consejos que la prosa por reglas (`BEBIDA`/`SODIO`, motor/redaccion.ts), en corto.
 */
export const BEBIDA_EN_CORTO: Record<string, string> = {
  baja: "Según la sed: con los puestos basta",
  moderada: "Según la sed, en cada puesto",
  alta: "Según la sed; refréscate también por fuera",
};
export const SODIO_EN_CORTO: Record<string, string> = {
  baja: "No hace falta tomarlo aparte",
  moderada: "Con la isotónica de los puestos",
  alta: "Con la isotónica de los puestos",
};

/** El tiempo final si «Tu plan de ritmo» se ve y lo trae; si no, la duración prevista. */
function tiempoODuracion(plan: PlanDelInforme, conRitmo: boolean): DatoClave | null {
  if (conRitmo && plan.ritmo.aplica && plan.ritmo.tiempo_s) {
    return {
      k: "Tiempo final",
      // El rango ya lleva el margen del plan: sin un «±» debajo que lo repita (QA 4-dic).
      v: fmtTiempoFinal(plan.ritmo.tiempo_s),
    };
  }
  if (plan.duracion.min) return { k: plan.duracion.origen === "tipica" ? "Duración (genérica)" : "Duración prevista", v: fmtDuracion(plan.duracion.min * 60) };
  return null;
}

/** El ritmo (o, en triatlón sin ritmo a pie, la bici): solo con «Tu plan de ritmo» visible. */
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
    // La primera vez que se lee, entero (juez 4-dic, I3): «30–60 g» y debajo «de hidratos por hora», nunca «g/h» suelto.
    v: plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g") : plan.hidratos.tipo === "poco" ? "Poco o enjuague" : "No hace falta",
    detalle: plan.hidratos.g_h ? `de hidratos por hora${plan.hidratos.por_tramo?.bici ? " en la bici" : ""}` : undefined,
  };
}

/** La bebida y el sodio, como qué hacer: van en «Comer y beber», no arriba (mejora 8). */
export function bebidaYSodio(c: CifrasDelInforme): DatoClave[] {
  const bebida: DatoClave = { k: "Bebida", v: c.hidratacion.banda ? BEBIDA_EN_CORTO[c.hidratacion.banda]! : c.hidratacion.motivo === "menos_de_60_min" ? "Según la sed" : "Con la previsión" };
  // Sin banda, el sodio no tiene nada que decir: no se pinta (antes salía «—»).
  const sodio: DatoClave | null = c.sodio.banda ? { k: "Sodio", v: SODIO_EN_CORTO[c.sodio.banda]! } : null;
  return sodio ? [bebida, sodio] : [bebida];
}

/** La hora de salida: la de SU oleada si la tiene (`plan.salida`), si no la oficial. */
function salida(plan: PlanDelInforme, carrera: FotoDeLaCarrera | undefined): DatoClave | null {
  const hora = plan.salida?.hora ?? carrera?.hora_salida ?? null;
  if (!hora) return null;
  return plan.salida?.oleada ? { k: "Tu salida", v: hora, detalle: `oleada ${plan.salida.oleada.n}` } : { k: "Salida", v: hora };
}

/**
 * Las tres cifras de arriba (mejora 8): el tiempo con su ritmo (el ritmo, debajo, como detalle; sin
 * «Ritmo» aparte), los hidratos por hora y la salida. Lo de «Tu plan de ritmo» solo si está visible.
 */
export function cifrasDelResumen(informe: LoQueLee): CifrasDelResumen | null {
  const plan = informe.cifras?.plan as PlanDelInforme | undefined;
  if (!plan || !informe.cifras) return null;
  const conRitmo = estaVisible(informe.secciones, "gestion");
  const tiempo = tiempoODuracion(plan, conRitmo);
  const ritmo = ritmoOBici(plan, conRitmo);
  const conSuRitmo: DatoClave | null = tiempo ? { ...tiempo, k: tiempo.k === "Tiempo final" ? "Tu tiempo" : tiempo.k, detalle: ritmo ? (ritmo.k === "Ritmo" ? ritmo.v : `${ritmo.k.toLowerCase()} ${ritmo.v}`) : tiempo.detalle } : ritmo;
  const grandes = [conSuRitmo, hidratos(plan), salida(plan, informe.entradas?.carrera as FotoDeLaCarrera | undefined)].filter((d): d is DatoClave => d !== null);
  return { grandes };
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
