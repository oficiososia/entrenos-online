import "server-only";

/**
 * LA PREVISIÓN DE D-2 EN MANOS DEL ENTRENADOR (con SU sesión, por las RPC del
 * motor): nada llega a la persona hasta que él la envía.
 *
 *   · leer la foto de un informe (la pendiente o la que se está revisando) y
 *     las pendientes de la bandeja (RLS: solo las suyas);
 *   · «Enviar previsión» / «Aprobar y enviar» (`enviarPrevision`): abre una
 *     versión `regenerar` de lo entregado, la guarda con la estructura de la
 *     foto (la que el entrenador ha visto: no se vuelve a pedir el tiempo), la
 *     aprueba con el ciclo de siempre (`aprobar`: sus enmiendas encima, la
 *     validación final y la huella) y, en un atleta de Nexo, la entrega por
 *     Nexo con el aviso «actualizado con el tiempo». La guía, el externo y la
 *     petición pública quedan APROBADOS y se entregan como siempre (PDF,
 *     correo o enlace) desde el informe. Si no se puede aprobar (una enmienda
 *     en conflicto…), la versión queda abierta para revisarla;
 *   · «Revisar» (`revisarPrevision`): la misma versión, abierta como borrador
 *     para el ciclo entero (lo que pide `tipo = revisar`);
 *   · «Descartar» (`descartarPrevision`): la foto no se usa; lo entregado sigue.
 *
 * Nunca lanza: devuelve `{ ok: false, error }` con un texto corto para la
 * pantalla. No registra textos (G-01): solo ids y claves. Las acciones
 * (`app/(app)/competiciones/prevision-actions.ts`) autentican y delegan aquí.
 */
import { esChatSinActivar as esSinActivar } from "@/lib/grupo-chat/contrato";
import { esUuid } from "@/lib/grupo-chat/validar";
import { buildInformeCarreraPushPayload } from "@/lib/push/payload";

import type { ClienteDelCatalogo, LecturaDelCatalogo } from "../catalogo-queries";
import { MODO_D7_POR_DEFECTO, versionAbierta } from "../motor/ciclo";
import { leerFilaDelExpediente, leerVersionesLigeras, type Expediente, type ResultadoDeEntrega } from "../motor/queries";
import {
  aprobar,
  avisadorPorNexo,
  columnaQueNoCabe,
  DEPENDENCIAS,
  entregar,
  mensajeDeLaBase,
  RPC_MOTOR,
  type ClienteDelServidor,
  type Dependencias,
  type Resultado,
} from "../motor/servidor";

import { COLUMNAS_DE_LA_PREVISION, COLUMNAS_LIGERAS, previsionDeFila, RPC_PREVISION, TABLA_PREVISIONES, type PrevisionGuardada } from "./modelo";

const LOG = "[competiciones.prevision]";
const SIN_ACTIVAR = "Falta activar la previsión de D-2 en la base (la 47).";

/* ── Leer ─────────────────────────────────────────────────────────────────── */

async function leerFilas(consulta: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<LecturaDelCatalogo<PrevisionGuardada[]>> {
  try {
    const { data, error } = await consulta;
    if (error) {
      if (!esSinActivar(error)) console.error(LOG, "leer", error.code ?? "", error.message);
      return { ok: false, sinActivar: esSinActivar(error) };
    }
    return { ok: true, datos: (Array.isArray(data) ? data : []).map(previsionDeFila).filter((p): p is PrevisionGuardada => p !== null) };
  } catch (e) {
    console.error(LOG, "leer", e instanceof Error ? e.message : "error");
    return { ok: false, sinActivar: false };
  }
}

/** La foto que le toca al entrenador en ESTE informe: la pendiente o la que está revisando; `null` si no hay. */
export async function leerPrevisionDelInforme(cliente: ClienteDelCatalogo, informeId: string): Promise<LecturaDelCatalogo<PrevisionGuardada | null>> {
  if (!esUuid(informeId)) return { ok: true, datos: null };
  const r = await leerFilas(
    cliente.from(TABLA_PREVISIONES).select(COLUMNAS_LIGERAS).eq("informe_id", informeId).in("estado", ["pendiente", "en_revision"]).order("creada_at", { ascending: false }).limit(1),
  );
  return r.ok ? { ok: true, datos: r.datos[0] ?? null } : r;
}

/** Las pendientes de sus informes con la carrera hoy o después (la bandeja). */
export async function leerPrevisionesPendientes(cliente: ClienteDelCatalogo, hoy: string): Promise<LecturaDelCatalogo<PrevisionGuardada[]>> {
  return leerFilas(cliente.from(TABLA_PREVISIONES).select(COLUMNAS_LIGERAS).eq("estado", "pendiente").gte("fecha_carrera", hoy).order("fecha_carrera", { ascending: true }).limit(50));
}

async function laPrevision(cliente: ClienteDelServidor, previsionId: string): Promise<Resultado<PrevisionGuardada>> {
  if (!esUuid(previsionId)) return { ok: false, error: "Falta la previsión." };
  const r = await leerFilas(cliente.from(TABLA_PREVISIONES).select(COLUMNAS_DE_LA_PREVISION).eq("id", previsionId).limit(1));
  if (!r.ok) return { ok: false, error: r.sinActivar ? SIN_ACTIVAR : "No se pudo leer la previsión.", sinActivar: r.sinActivar };
  const p = r.datos[0];
  if (!p) return { ok: false, error: "Esa previsión no es tuya o ya no está." };
  return { ok: true, datos: p };
}

/* ── Escribir ─────────────────────────────────────────────────────────────── */

async function llamar(cliente: ClienteDelServidor, fn: string, args: Record<string, unknown>): Promise<Resultado<unknown>> {
  try {
    const { data, error } = await cliente.rpc(fn, args);
    if (error) {
      if (esSinActivar(error)) return { ok: false, error: SIN_ACTIVAR, sinActivar: true };
      console.error(LOG, fn, error.code ?? "", error.message);
      return { ok: false, error: mensajeDeLaBase(error.message) };
    }
    return { ok: true, datos: data };
  } catch (e) {
    console.error(LOG, fn, e instanceof Error ? e.message : "error");
    return { ok: false, error: "No se pudo guardar." };
  }
}

const decidir = (cliente: ClienteDelServidor, id: string, estado: "aprobada" | "en_revision" | "descartada", n: number | null) =>
  llamar(cliente, RPC_PREVISION.decidir, { p_id: id, p_estado: estado, p_version_n: n });

/**
 * Abre la versión con la foto: lo entregado tiene que seguir siendo la base de
 * la foto y no puede haber otro borrador abierto (salvo una D-7 que nadie ha
 * tocado: la previsión de hoy es más fresca y la sustituye).
 */
async function abrirConLaPrevision(cliente: ClienteDelServidor, p: PrevisionGuardada): Promise<Resultado<{ n: number; expediente: Expediente }>> {
  if (p.estado !== "pendiente") return { ok: false, error: "Esa previsión ya se decidió: recarga." };
  const e = p.estructura;
  if (!e.entradas || !e.cifras || !Array.isArray(e.secciones)) return { ok: false, error: "A esa previsión le falta su informe: espera a la de mañana." };
  const ex = await leerFilaDelExpediente(cliente, p.informe_id);
  if (!ex.ok) return { ok: false, error: "No se pudo leer el informe.", sinActivar: ex.sinActivar };
  if (!ex.datos) return { ok: false, error: "Ese informe no es tuyo o ya no existe." };
  const expediente = ex.datos;
  if (expediente.estado !== "listo" || expediente.version !== p.base_version) return { ok: false, error: "Lo entregado cambió después de esta previsión: llegará otra mañana." };
  if (expediente.version_borrador !== null) {
    const vs = await leerVersionesLigeras(cliente, p.informe_id);
    if (!vs.ok) return { ok: false, error: "No se pudieron leer las versiones." };
    const abierta = versionAbierta(expediente, vs.datos);
    if (abierta && !(abierta.motivo === "d7" && abierta.estado === "borrador")) return { ok: false, error: "Hay un borrador abierto: revísalo o descártalo antes." };
  }

  const ab = await llamar(cliente, RPC_MOTOR.abrir, { p_informe_id: p.informe_id, p_motivo: "regenerar" });
  if (!ab.ok) return ab;
  const n = Number(ab.datos);
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: "No se pudo abrir la versión." };
  const contenido = {
    estado: "borrador",
    entradas: e.entradas,
    entradas_ia: e.entradas_ia ?? {},
    cifras: e.cifras,
    secciones: e.secciones,
    cambios: p.cambios,
    validacion: {},
    reglas_version: e.reglas_version ?? null,
    motor_version: e.motor_version ?? null,
    clima_origen: "prevision",
    modelo: null,
    coste_usd: null,
    error_mensaje: null,
    conflictos: p.conflictos,
  };
  const noCabe = columnaQueNoCabe(contenido);
  const g = noCabe ? { ok: false as const, error: "La previsión no cabe en la base." } : await llamar(cliente, RPC_MOTOR.guardar, { p_secreto: null, p_informe_id: p.informe_id, p_n: n, p_contenido: contenido });
  if (!g.ok) {
    // La versión NO se queda `generando`.
    await llamar(cliente, RPC_MOTOR.guardar, { p_secreto: null, p_informe_id: p.informe_id, p_n: n, p_contenido: { estado: "error", error_mensaje: "prevision_no_guardada" } });
    return g;
  }
  return { ok: true, datos: { n, expediente } };
}

export interface EnvioDeLaPrevision {
  informeId: string;
  n: number;
  /** `aprobada`: aprobada (y entregada por Nexo si es de un atleta); `en_revision`: abierta para revisarla. */
  estado: "aprobada" | "en_revision";
  /** El resultado del aviso por Nexo; `null` si no va por Nexo (se entrega como siempre desde el informe). */
  aviso: ResultadoDeEntrega | null;
  /** Por qué no salió del todo (no se pudo aprobar o entregar), para la pantalla. */
  motivo?: string;
}

/**
 * «Enviar previsión» (solo el tiempo) o «Aprobar y enviar» (cambia algún
 * consejo): un toque. La de `tipo = revisar` no: se revisa entera.
 */
export async function enviarPrevision(cliente: ClienteDelServidor, previsionId: string, dep: Dependencias = DEPENDENCIAS): Promise<Resultado<EnvioDeLaPrevision>> {
  const leida = await laPrevision(cliente, previsionId);
  if (!leida.ok) return leida;
  const p = leida.datos;
  if (p.tipo === "revisar") return { ok: false, error: "Esta previsión hay que revisarla antes de enviarla." };
  const ab = await abrirConLaPrevision(cliente, p);
  if (!ab.ok) return ab;
  const { n, expediente } = ab.datos;
  const modo = expediente.d7_modo ?? MODO_D7_POR_DEFECTO[expediente.tipo === "guia" ? "generico" : "personal"];

  const ap = await aprobar(cliente, p.informe_id, n, modo);
  if (!ap.ok) {
    await decidir(cliente, p.id, "en_revision", n);
    console.info(JSON.stringify({ event: "competiciones.prevision", prevision: p.id, informe: p.informe_id, n, decision: "en_revision", por: "no_aprobada" }));
    return { ok: true, datos: { informeId: p.informe_id, n, estado: "en_revision", aviso: null, motivo: ap.error } };
  }
  let aviso: ResultadoDeEntrega | null = null;
  let motivo: string | undefined;
  if (expediente.athlete_id) {
    const en = await entregar(cliente, p.informe_id, n, ["nexo"], { ...dep, avisarAtleta: avisadorPorNexo(buildInformeCarreraPushPayload) });
    if (en.ok) aviso = en.datos[0]?.resultado ?? null;
    else motivo = `Aprobada, pero no se pudo entregar: ${en.error}`;
  }
  const d = await decidir(cliente, p.id, "aprobada", n);
  if (!d.ok) console.error(LOG, "decidir", p.id, d.error);
  console.info(JSON.stringify({ event: "competiciones.prevision", prevision: p.id, informe: p.informe_id, n, decision: "aprobada", tipo: p.tipo, aviso }));
  return { ok: true, datos: { informeId: p.informe_id, n, estado: "aprobada", aviso, ...(motivo ? { motivo } : {}) } };
}

/** «Revisar»: la versión con la previsión, abierta como borrador para el ciclo entero. */
export async function revisarPrevision(cliente: ClienteDelServidor, previsionId: string): Promise<Resultado<{ informeId: string; n: number }>> {
  const leida = await laPrevision(cliente, previsionId);
  if (!leida.ok) return leida;
  const p = leida.datos;
  const ab = await abrirConLaPrevision(cliente, p);
  if (!ab.ok) return ab;
  const d = await decidir(cliente, p.id, "en_revision", ab.datos.n);
  if (!d.ok) console.error(LOG, "decidir", p.id, d.error);
  return { ok: true, datos: { informeId: p.informe_id, n: ab.datos.n } };
}

/** «Descartar»: la foto no se usa; lo entregado sigue a la vista. */
export async function descartarPrevision(cliente: ClienteDelServidor, previsionId: string): Promise<Resultado<{ informeId: string }>> {
  const leida = await laPrevision(cliente, previsionId);
  if (!leida.ok) return leida;
  const d = await decidir(cliente, leida.datos.id, "descartada", null);
  return d.ok ? { ok: true, datos: { informeId: leida.datos.informe_id } } : d;
}
