"use server";

/**
 * Server actions de «Competiciones» (la bandeja, lanzar y la revisión de un
 * informe de «Preparar carrera»), FINAS: autentican, delegan en
 * `lib/preparacion-carrera/motor/servidor.ts` y revalidan el apartado (y el
 * menú, que lleva el contador de pendientes). Las llaman los componentes de
 * `components/competiciones/`.
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import type { ModoD7 } from "@/lib/preparacion-carrera/motor/ciclo";
import type { Canal } from "@/lib/preparacion-carrera/motor/queries";
import {
  aprobar,
  cambiarParametro,
  cambiarRespuesta,
  cambiarRespuestas,
  descartar,
  enmendarNota,
  enmendarTexto,
  entregar,
  generarVersion,
  lanzar,
  mantenerEnmienda,
  ocultarSeccion,
  rechazar,
  retirarEnmienda,
  type ClienteDelServidor,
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

export async function lanzarAction(p: PedidoDeLanzar): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await lanzar(await cliente(), user.id, p));
}

export async function generarAction(informeId: string, motivo: "solicitud" | "regenerar"): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await generarVersion(await cliente(), user.id, informeId, motivo === "regenerar" ? "regenerar" : "solicitud"), informeId);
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
  return tras(await cambiarRespuesta(await cliente(), user.id, informeId, n, clave, valor), informeId);
}

/** Varias respuestas con una sola versión nueva (las dos de la cafeína). */
export async function cambiarRespuestasAction(informeId: string, n: number, cambios: Record<string, unknown>): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await cambiarRespuestas(await cliente(), user.id, informeId, n, cambios), informeId);
}

export async function cambiarParametroAction(informeId: string, n: number, regla: string, clave: string, valor: number): Promise<Resultado<Generada>> {
  const user = await requireCoach();
  return tras(await cambiarParametro(await cliente(), user.id, informeId, n, regla, clave, valor), informeId);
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
