"use server";

/**
 * Server actions de «Competiciones» (la bandeja, lanzar y la revisión de un
 * informe de «Preparar carrera»), FINAS: autentican, delegan en
 * `lib/preparacion-carrera/motor/servidor.ts` y revalidan el apartado (y el
 * menú, que lleva el contador de pendientes). Las llaman los componentes de
 * `components/competiciones/`.
 *
 * LAS QUE GENERAN una versión (lanzar, generar, reintentar, «Nueva versión»,
 * cambiar respuestas o parámetros) la abren, devuelven su número y la
 * rellenan con `after` (`EN_SEGUNDO_PLANO`): no dependen de que el navegador
 * siga abierto (30-nov, Carla v4). Viven lo que `maxDuration` de la página que
 * las usa (300 s: `competiciones/page.tsx`, `nuevo` y `[id]`); la pantalla
 * espera a que la versión deje de `generando`.
 */

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { requireCoach } from "@/lib/auth";
import { cambiarEntregaAlRecibir, type EntregaAlRecibir } from "@/lib/preparacion-carrera/formulario-del-entrenador";
import type { CandidatoDelHotel, PuntoDeReferencia } from "@/lib/preparacion-carrera/hotel/candidatos";
import type { PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import type { ModoD7 } from "@/lib/preparacion-carrera/motor/ciclo";
import { detenerEntrega } from "@/lib/preparacion-carrera/motor/programadas";
import type { Canal } from "@/lib/preparacion-carrera/motor/queries";
import {
  aprobar,
  cambiarBiblioteca,
  cambiarHotel,
  candidatosDelHotel,
  cambiarParametro,
  cambiarRespuesta,
  cambiarRespuestas,
  DEPENDENCIAS,
  descartar,
  enmendarNota,
  enmendarTexto,
  entregar,
  generarVersion,
  lanzar,
  mantenerEnmienda,
  mapaDelHotel,
  nuevaVersion,
  ocultarSeccion,
  quitarHotel,
  rechazar,
  reintentar,
  retirarEnmienda,
  type ClienteDelServidor,
  type Dependencias,
  type Generada,
  type PedidoDeLanzar,
  type Resultado,
  type ResultadoDeEntregar,
} from "@/lib/preparacion-carrera/motor/servidor";
import { createClient } from "@/lib/supabase/server";

async function cliente(): Promise<ClienteDelServidor> {
  return (await createClient()) as unknown as ClienteDelServidor;
}

function revalidar(informeId?: string): void {
  // El layout lleva el contador del menú: se revalida desde la raíz del apartado.
  revalidatePath("/competiciones", "layout");
  if (informeId) revalidatePath(`/competiciones/${informeId}`, "page");
}

function tras<T>(r: Resultado<T>, informeId?: string): Resultado<T> {
  if (r.ok) revalidar(informeId);
  return r;
}

/** El motor de siempre, con la versión rellenada DESPUÉS de responder (`after`, con la sesión ya leída). */
const EN_SEGUNDO_PLANO: Dependencias = { ...DEPENDENCIAS, segundoPlano: (tarea) => after(tarea) };

export async function lanzarAction(p: PedidoDeLanzar): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await lanzar(await cliente(), user.id, p, EN_SEGUNDO_PLANO));
}

export async function generarAction(informeId: string, motivo: "solicitud" | "regenerar"): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await generarVersion(await cliente(), user.id, informeId, motivo === "regenerar" ? "regenerar" : "solicitud", {}, EN_SEGUNDO_PLANO), informeId);
}

/** «Reintentar» la versión `n`, fallida o colgada (`reintentar`). */
export async function reintentarAction(informeId: string, n: number): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await reintentar(await cliente(), user.id, informeId, n, EN_SEGUNDO_PLANO), informeId);
}

/** «Nueva versión» de lo entregado, con las respuestas que dejó el entrenador (`nuevaVersion`). */
export async function nuevaVersionAction(informeId: string, respuestas: unknown): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await nuevaVersion(await cliente(), user.id, informeId, respuestas, EN_SEGUNDO_PLANO), informeId);
}

export async function enmendarTextoAction(informeId: string, n: number, clave: string, texto: string): Promise<Resultado<null>> {
  await requireCoach();
  if (typeof texto !== "string" || texto.length > 4000) return { ok: false, error: "El texto es demasiado largo." };
  return tras(await enmendarTexto(await cliente(), informeId, n, clave, texto), informeId);
}

export async function enmendarNotaAction(informeId: string, n: number, texto: string): Promise<Resultado<null>> {
  await requireCoach();
  if (typeof texto !== "string" || texto.length > 2000) return { ok: false, error: "La nota es demasiado larga." };
  return tras(await enmendarNota(await cliente(), informeId, n, texto), informeId);
}

export async function ocultarSeccionAction(informeId: string, n: number, clave: string, oculta: boolean): Promise<Resultado<null>> {
  await requireCoach();
  return tras(await ocultarSeccion(await cliente(), informeId, n, clave, oculta === true), informeId);
}

/** `valor`: un tramo, un número o la lista de `productos` (la valida el servidor con `validarEnmienda`). */
export async function cambiarRespuestaAction(informeId: string, n: number, clave: string, valor: unknown): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await cambiarRespuesta(await cliente(), user.id, informeId, n, clave, valor, EN_SEGUNDO_PLANO), informeId);
}

/** Varias respuestas con una sola versión nueva (las dos de la cafeína). */
export async function cambiarRespuestasAction(informeId: string, n: number, cambios: Record<string, unknown>): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await cambiarRespuestas(await cliente(), user.id, informeId, n, cambios, EN_SEGUNDO_PLANO), informeId);
}

/** «Mi hotel»: un punto, un enlace de un mapa o una dirección (se busca en el servidor y se guarda solo el punto). */
export async function cambiarHotelAction(informeId: string, n: number, texto: string): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  if (typeof texto !== "string" || texto.length > 500) return { ok: false, error: "Demasiado largo." };
  return tras(await cambiarHotel(await cliente(), user.id, informeId, n, texto, EN_SEGUNDO_PLANO), informeId);
}

/** «Buscar» el hotel: hasta cinco sitios cerca de la carrera (no genera nada; lo escrito no se guarda). */
export async function buscarCandidatosDelHotelAction(informeId: string, texto: string): Promise<Resultado<CandidatoDelHotel[]>> {
  await requireCoach();
  if (typeof texto !== "string" || texto.length > 500) return { ok: false, error: "Demasiado largo." };
  return candidatosDelHotel(await cliente(), informeId, texto);
}

/** El mapita para confirmar y ajustar el hotel: la base propia de la carrera (sin terceros). */
export async function mapaDelHotelAction(informeId: string): Promise<Resultado<{ planos: PlanoParaPintar[]; referencia: PuntoDeReferencia | null }>> {
  await requireCoach();
  return mapaDelHotel(await cliente(), informeId);
}

/** Quita el hotel que puso el entrenador (y genera otra versión). */
export async function quitarHotelAction(informeId: string): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await quitarHotel(await cliente(), user.id, informeId, EN_SEGUNDO_PLANO), informeId);
}

export async function cambiarParametroAction(informeId: string, n: number, regla: string, clave: string, valor: number): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await cambiarParametro(await cliente(), user.id, informeId, n, regla, clave, valor, EN_SEGUNDO_PLANO), informeId);
}

/** La biblioteca de ideas de hidratos del informe (null = la por defecto): otra versión `parametros` (A6). */
export async function cambiarBibliotecaAction(informeId: string, bibliotecaId: string | null): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await cambiarBiblioteca(await cliente(), user.id, informeId, bibliotecaId, EN_SEGUNDO_PLANO), informeId);
}

export async function retirarEnmiendaAction(informeId: string, enmiendaId: string): Promise<Resultado<null>> {
  await requireCoach();
  return tras(await retirarEnmienda(await cliente(), enmiendaId), informeId);
}

export async function mantenerEnmiendaAction(informeId: string, n: number, enmiendaId: string): Promise<Resultado<null>> {
  await requireCoach();
  return tras(await mantenerEnmienda(await cliente(), informeId, n, enmiendaId), informeId);
}

export async function aprobarAction(informeId: string, n: number, d7Modo: ModoD7, canales: Canal[]): Promise<Resultado<{ hash: string; entregas: ResultadoDeEntregar[] }>> {
  await requireCoach();
  const c = await cliente();
  const a = await aprobar(c, informeId, n, d7Modo);
  if (!a.ok) return a;
  if (!Array.isArray(canales) || canales.length === 0) return tras({ ok: true, datos: { hash: a.datos.hash, entregas: [] } }, informeId);
  const e = await entregar(c, informeId, n, canales);
  revalidar(informeId);
  // Aprobada aunque la entrega falle: la pantalla lo dice y deja entregar otra vez.
  return e.ok ? { ok: true, datos: { hash: a.datos.hash, entregas: e.datos } } : { ok: false, error: `Aprobada, pero no se pudo entregar: ${e.error}` };
}

export async function entregarAction(informeId: string, n: number, canales: Canal[]): Promise<Resultado<ResultadoDeEntregar[]>> {
  await requireCoach();
  return tras(await entregar(await cliente(), informeId, n, Array.isArray(canales) ? canales : []), informeId);
}

export async function descartarAction(informeId: string, n: number): Promise<Resultado<null>> {
  await requireCoach();
  return tras(await descartar(await cliente(), informeId, n), informeId);
}

export async function rechazarAction(informeId: string, motivo: string): Promise<Resultado<null>> {
  await requireCoach();
  if (typeof motivo !== "string" || motivo.length > 500) return { ok: false, error: "El motivo es demasiado largo." };
  return tras(await rechazar(await cliente(), informeId, motivo), informeId);
}

/** (55) «Detener» la entrega programada: se queda en borrador, esperando a que la apruebe él. */
export async function detenerEntregaAction(informeId: string): Promise<Resultado<"detenida" | "ya_entregada" | "nada">> {
  await requireCoach();
  if (typeof informeId !== "string" || !/^[0-9a-f-]{36}$/i.test(informeId)) return { ok: false, error: "Falta el informe." };
  return tras(await detenerEntrega(await createClient(), informeId), informeId);
}

/**
 * (52) «Generar y entregar al recibir»: el entrenador enciende o apaga SU
 * interruptor (la base solo deja el suyo: `formulario_publico_entregar_al_recibir`).
 */
export async function cambiarEntregaAlRecibirAction(activar: boolean): Promise<Resultado<EntregaAlRecibir>> {
  await requireCoach();
  if (typeof activar !== "boolean") return { ok: false, error: "Falta si lo enciendes o lo apagas." };
  const r = await cambiarEntregaAlRecibir(await createClient(), activar);
  if (!r) return { ok: false, error: "No se pudo cambiar." };
  revalidatePath("/competiciones", "page");
  return { ok: true, datos: r };
}
