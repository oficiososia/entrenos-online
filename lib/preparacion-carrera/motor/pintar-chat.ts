/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/motor/pintar-chat.ts` es
 * su ESPEJO idéntico (`npm run espejo:check` del atleta): Nexo lo usa en
 * `chat-queries.ts`.
 *
 * EL PINTADO DEL CHAT «PREGÚNTALE A TU CARRERA» (docs/specs/preparar-carrera/
 * MOTOR-UNICO.md §2.5): de la fila APROBADA de `informes_carrera` a lo que
 * leen las herramientas del chat (`DatosDelChat`). Regla: el chat sabe lo
 * mismo que el informe aprobado, ni más ni menos:
 *   · la carrera sale de la FOTO congelada en la versión (no de la ficha viva
 *     del catálogo, que podía contradecir al informe);
 *   · el entorno, el que se guardó al generar;
 *   · las cifras, las de la fila;
 *   · una sección OCULTA no se cuenta: sus datos no llegan (el entorno, la
 *     logística, el día D, el material, el detalle del recorrido) y su
 *     consulta contesta «eso no lo tengo» (`consultaOculta`).
 *
 * Puro. Sin base y sin red.
 */

import type { LugarDelEntorno } from "../entorno-del-informe";
import type { CifrasDelInforme, EntradaDelCatalogo, FotoDeLaCarrera, InformeDeCarrera, Recorrido } from "../modelo";
import { esOcultable, estaVisible, CLAVES_DE_SECCION, type ClaveDeSeccion } from "./secciones";

/** Lo que el chat sabe de UNA carrera: nada más (ni web, ni la identidad del atleta). */
export interface DatosDelChat {
  /** La carrera del informe aprobado, con su `logistica` (null si no hay o está oculta). */
  carrera: EntradaDelCatalogo;
  entorno: LugarDelEntorno[];
  /** Las del informe aprobado (`informes_carrera.cifras`). */
  cifras: CifrasDelInforme | null;
  /** Las secciones que el entrenador ocultó: sus consultas contestan «eso no lo tengo». */
  ocultas?: ClaveDeSeccion[];
}

/** La foto del informe como entrada del catálogo: lo que no se congeló va vacío (el chat no lo usa). */
export function carreraDeLaFoto(f: FotoDeLaCarrera, id = ""): EntradaDelCatalogo {
  return {
    ...f,
    id,
    organizador: null,
    fecha_anterior: null,
    fecha_estado: f.fecha_estado ?? "pendiente_anuncio",
    provincia: f.provincia ?? null,
    comunidad: null,
    region: null,
    lat: f.lat ?? null,
    lon: f.lon ?? null,
    normativa_texto: null,
    participantes_aprox: f.participantes_aprox ?? null,
    inscripcion_estado: null,
    sello: null,
    notas: [],
    extra: {},
    verificado_at: null,
    logistica: f.logistica ?? null,
  };
}

/** El recorrido sin el detalle (solo las distancias): lo que queda si el entrenador oculta «El recorrido». */
const soloDistancias = (r: Recorrido): Recorrido =>
  Object.fromEntries(Object.entries(r).map(([k, t]) => [k, { distancia_m: t?.distancia_m ?? null }])) as Recorrido;

/**
 * Los datos del chat de un informe APROBADO (`estado = listo`); `null` si no
 * hay nada aprobado o la fila no trae la foto de la carrera (filas de antes
 * del 28-nov sin `entradas.carrera`).
 */
export function datosDelChat(informe: Pick<InformeDeCarrera, "estado" | "entradas" | "cifras" | "secciones" | "catalogo_id">): DatosDelChat | null {
  if (informe.estado !== "listo") return null;
  const foto = informe.entradas.carrera;
  if (!foto) return null;
  const visible = (k: ClaveDeSeccion) => estaVisible(informe.secciones, k);
  const ocultas = CLAVES_DE_SECCION.filter((k) => esOcultable(k) && !visible(k));
  const carrera = carreraDeLaFoto(foto, informe.catalogo_id ?? "");
  if (!visible("logistica")) carrera.logistica = null;
  if (!visible("recorrido")) carrera.recorrido = soloDistancias(carrera.recorrido);
  const cifras = informe.cifras
    ? { ...informe.cifras, ...(visible("dia_d") ? {} : { dia_d: null }), ...(visible("material") ? {} : { material: null }) }
    : null;
  return {
    carrera,
    entorno: visible("entorno") ? [...(informe.entradas.entorno?.lugares ?? [])] : [],
    cifras,
    ...(ocultas.length > 0 ? { ocultas } : {}),
  };
}

/**
 * La sección de la que sale cada consulta del chat (por el nombre de su
 * herramienta y su entrada, como texto: este fichero no conoce las
 * herramientas de Nexo). `null` = de ninguna ocultable.
 */
export function seccionDeLaConsulta(herramienta: string, entrada: unknown): ClaveDeSeccion | null {
  const e = (entrada ?? {}) as { campo?: unknown; clave?: unknown };
  switch (herramienta) {
    case "cerca_de":
      return "entorno";
    case "logistica":
      return "logistica";
    case "dato_de_la_prueba":
      if (typeof e.campo === "string" && e.campo.startsWith("recorrido_")) return "recorrido";
      if (e.campo === "avituallamientos") return "avituallamientos";
      if (e.campo === "clima_tipico") return "tiempo";
      // La normativa no se oculta (aunque se oculte la lista de material).
      return e.campo === "normativa" ? null : "prueba";
    case "cifra_del_informe":
      // Las tomas son de «Hidratos, bebida y sodio» (NUTRICION-TOMAS §7): con ella se ocultan.
      if (e.clave === "hidratos" || e.clave === "bandas" || e.clave === "tomas") return "nutricion";
      if (e.clave === "ritmo") return "gestion";
      if (e.clave === "duracion") return "resumen";
      if (e.clave === "tiempo") return "tiempo";
      return typeof e.clave === "string" ? "dias_previos" : null;
    default:
      return null;
  }
}

/** ¿Pregunta esta consulta por algo que el entrenador ocultó? Entonces, «eso no lo tengo». */
export function consultaOculta(d: Pick<DatosDelChat, "ocultas">, herramienta: string, entrada: unknown): boolean {
  const s = seccionDeLaConsulta(herramienta, entrada);
  return s !== null && (d.ocultas ?? []).includes(s);
}
