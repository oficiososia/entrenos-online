/**
 * Los rótulos de «Competiciones», en un sitio: fases de la bandeja, estados y
 * motivos de versión, modos de la D-7, canales y destinatarios. Los usan la
 * bandeja, lanzar y la revisión (`components/competiciones/`).
 */
import { MODO_D7_POR_DEFECTO, type CambioMaterial, type DecisionDeLaD7, type EstadoDeVersion, type FaseDeLaBandeja, type ModoD7, type MotivoDeVersion } from "@/lib/preparacion-carrera/motor/ciclo";
import type { Canal, ResultadoDeEntrega, TipoDeDestinatario } from "@/lib/preparacion-carrera/motor/queries";
import type { GrupoDeLaBandeja } from "@/lib/preparacion-carrera/motor/bandeja";

/**
 * ¿Se rehace a D-7? Con `sin_d7` (lo de una guía por defecto) no: «D-7» en
 * rojo no avisa de nada, y los días que faltan van en neutro (la bandeja y la
 * cabecera de la revisión). El modo de la fila solo vale una vez ENTREGADO
 * (el cron solo rehace lo `listo`); antes es el valor por defecto de la
 * columna, no una decisión: manda el de su alcance, el que propone «Aprobar».
 */
export function aplicaLaD7(tipo: "personal" | "guia", modo: ModoD7 | null, entregado: boolean): boolean {
  const elegido = entregado && modo ? modo : MODO_D7_POR_DEFECTO[tipo === "guia" ? "generico" : "personal"];
  return elegido !== "sin_d7";
}

export const FASE: Record<FaseDeLaBandeja, string> = {
  solicitado: "Solicitado",
  generando: "Generando",
  borrador: "Borrador",
  en_revision: "En revisión",
  d7_por_revisar: "D-7 por revisar",
  error: "Error",
  aprobado: "Aprobado",
  entregado: "Entregado",
  salio_sola: "Salió sola",
  rechazado: "Rechazado",
};

export const GRUPO: Record<GrupoDeLaBandeja, string> = {
  por_revisar: "Por revisar",
  solicitados: "Solicitados",
  aprobados: "Aprobados",
  entregados: "Entregados",
  guias: "Guías",
  todo: "Todo",
};

export const ESTADO_DE_VERSION: Record<EstadoDeVersion, string> = {
  generando: "generando",
  borrador: "borrador",
  en_revision: "en revisión",
  aprobada: "aprobada",
  entregada: "entregada",
  sustituida: "sustituida",
  descartada: "descartada",
  error: "error",
};

export const MOTIVO: Record<MotivoDeVersion, string> = {
  solicitud: "Generada",
  regenerar: "Regenerada",
  respuestas: "Regenerada · respuesta",
  parametros: "Regenerada · parámetro",
  d7: "D-7 generada",
};

export const MODO_D7: Record<ModoD7, string> = {
  sola_si_no_cambia: "Sola si no cambia",
  revisar: "Revisar",
  sin_d7: "Sin D-7",
};

/** Qué hace la D-7 con esta versión (`decisionDeLaD7`, motor/ciclo.ts). */
export const DECISION_D7: Record<DecisionDeLaD7, string> = { no_rehacer: "no se rehace", salir_sola: "sale sola", por_revisar: "por revisar" };

/** Por qué un cambio es material (`cambioMaterial`, motor/ciclo.ts). */
export const CAMBIO_MATERIAL: Record<CambioMaterial, string> = {
  hidratos_g_h: "hidratos",
  hidratacion: "bebida",
  sodio: "sodio",
  ritmo_s: "ritmo",
  neopreno: "neopreno",
  avisos_nuevos: "aviso",
  carrera_cambio: "la carrera",
  conflictos: "conflictos",
  rechazos: "validador",
};

export const CANAL: Record<Canal, string> = { nexo: "Nexo", correo: "Correo", pdf: "PDF" };

export const RESULTADO: Record<ResultadoDeEntrega, string> = {
  ok: "ok",
  sin_suscripcion: "sin avisos activados",
  sin_proveedor: "sin proveedor",
  fallo: "falló",
};

export const DESTINATARIO: Record<TipoDeDestinatario, string> = { atleta: "Atleta", peticion: "Pública", externo: "Externo", guia: "Guía" };

/** «12 feb 18:40», en hora de Madrid. */
export function fmtMomento(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(d).replace(",", "");
}

/** «21 feb», o «21 feb 2027» si no es de este año. */
export function fmtDiaCorto(fecha: string | null | undefined, hoy: string): string {
  if (!fecha) return "—";
  const d = new Date(`${fecha.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  const conAnio = fecha.slice(0, 4) !== hoy.slice(0, 4);
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", ...(conAnio ? { year: "numeric" } : {}), timeZone: "UTC" }).format(d);
}
