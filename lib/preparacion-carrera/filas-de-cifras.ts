/**
 * LAS CIFRAS PRINCIPALES DEL PLAN, en filas (`filasDeCifras`): duración,
 * hidratos, bebida, sodio, ritmo, tiempo final, bici y afinamiento, cada una
 * con su traza (regla y grado), de dónde sale, la sección a la que pertenece
 * (si el entrenador la oculta, la cifra tampoco sale a la persona) y por qué
 * respuesta se cambia.
 *
 * Puro, sin React: lo leen el pintor del informe personal
 * (`components/preparacion-carrera/informe-carrera.tsx`, las cifras grandes)
 * y las vistas del entrenador (`components/competiciones/informe-denso.tsx` y
 * `revision.tsx`, la tabla de cifras con su traza). El rótulo de una cifra
 * sin número para el entrenador (`valorDeCifra`) sigue en `informe-denso.tsx`.
 */
import { fmtDuracion, fmtRango, fmtRangoDeRitmo } from "./informe";
import type { CifrasDelInforme, RespuestasDelFormulario } from "./modelo";
import type { ClaveDeSeccion } from "./motor/secciones";
import type { PlanDelInforme } from "./plan";
import { fmtTiempoFinal } from "./rango";
import type { Traza } from "./reglas";

/** Qué respuesta de la persona mueve cada cifra (D2: la cifra se cambia por ahí). */
export type AccionDeCifra = { tipo: "respuesta"; clave: keyof RespuestasDelFormulario } | null;

export interface FilaDeCifra {
  clave: string;
  /** La sección de la que es la cifra: si está oculta, la cifra tampoco sale a la persona. */
  seccion: ClaveDeSeccion;
  dato: string;
  valor: string;
  /** La unidad con la que acaba `valor` («g/h», «/km»…), para pintarla aparte (las cifras grandes del informe); null = sin unidad. */
  unidad: string | null;
  traza: Traza;
  fuente: string;
  accion: AccionDeCifra;
}

/** Las cifras principales del plan, con su traza, de dónde salen y por dónde se cambian. */
export function filasDeCifras(plan: PlanDelInforme, cifras: CifrasDelInforme, respuestas: RespuestasDelFormulario): FilaDeCifra[] {
  const delTiempo = cifras.clima?.origen === "prevision" ? "previsión" : "típico del mes";
  const deLaMarca = respuestas.marca_s ? "marca" : respuestas.tiempo_objetivo_min ? "objetivo" : "—";
  return [
    { clave: "duracion", seccion: "resumen", dato: "Duración", valor: plan.duracion.min ? fmtDuracion(plan.duracion.min * 60) : "—", unidad: null, traza: plan.duracion, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "tiempo_objetivo_min" } },
    { clave: "hidratos", seccion: "nutricion", dato: "Hidratos", valor: plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : plan.hidratos.tipo, unidad: plan.hidratos.g_h ? "g/h" : null, traza: plan.hidratos, fuente: "consenso", accion: { tipo: "respuesta", clave: "hidratos_entreno_g_h" } },
    { clave: "bebida", seccion: "nutricion", dato: "Bebida", valor: plan.bebida.banda ?? plan.bebida.motivo ?? "—", unidad: null, traza: plan.bebida, fuente: delTiempo, accion: null },
    { clave: "sodio", seccion: "nutricion", dato: "Sodio", valor: plan.sodio.banda ?? plan.sodio.motivo ?? "—", unidad: null, traza: plan.sodio, fuente: delTiempo, accion: null },
    { clave: "ritmo", seccion: "gestion", dato: "Ritmo", valor: plan.ritmo.tramos[0] ? fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km) : (plan.ritmo.motivo ?? "—"), unidad: plan.ritmo.tramos[0] ? "/km" : null, traza: plan.ritmo, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "marca_s" } },
    { clave: "tiempo", seccion: "gestion", dato: "Tiempo final", valor: plan.ritmo.tiempo_s ? fmtTiempoFinal(plan.ritmo.tiempo_s) : "—", unidad: null, traza: plan.ritmo, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "tiempo_objetivo_min" } },
    { clave: "bici", seccion: "gestion", dato: "Bici", valor: plan.bici.aplica ? (plan.bici.pct_ftp ? fmtRango(plan.bici.pct_ftp, "% FTP") : "sin fijar") : "—", unidad: plan.bici.pct_ftp ? "% FTP" : null, traza: plan.bici, fuente: "—", accion: null },
    { clave: "afinamiento", seccion: "dias_previos", dato: "Afinamiento", valor: plan.afinamiento.dias ? fmtRango(plan.afinamiento.dias, "días") : "—", unidad: plan.afinamiento.dias ? "días" : null, traza: plan.afinamiento, fuente: "—", accion: null },
  ];
}
