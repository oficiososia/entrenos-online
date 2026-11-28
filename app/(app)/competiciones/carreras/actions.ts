"use server";

/**
 * Server actions del CALENDARIO DE CARRERAS, finas: autentican, delegan en
 * `lib/carreras/carreras-escritura.ts` y revalidan lo que pinta las carreras
 * (el calendario, las fichas de atletas y grupos). Las llaman los componentes
 * de `components/carreras/`.
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { EntradaDeCarrera } from "@/lib/carreras/carrera";
import {
  actualizarCarrera,
  apuntar,
  borrarCarrera,
  cambiarPrioridad,
  crearCarrera,
  darDeBaja,
  fijarDiasDeCarrera,
  fijarDiasDeParticipacion,
  importarCarreras,
  quitarParticipacion,
  type DiasYTransicion,
  type InformeDeApuntar,
  type InformeDeImportar,
  type Participante,
  type Resultado,
  type ResultadoCon,
} from "@/lib/carreras/carreras-escritura";
import { leerListaDeCarreras } from "@/lib/carreras/importar";
import { enlazarAlCatalogo } from "@/lib/preparacion-carrera/en-el-calendario";

function revalidar(): void {
  revalidatePath("/competiciones/carreras", "page");
  // Las fichas de atletas y grupos pintan sus carreras: se revalida la rama.
  revalidatePath("/athletes", "layout");
}

export async function crearCarreraAction(entrada: EntradaDeCarrera): Promise<ResultadoCon<{ id: string }>> {
  const user = await requireCoach();
  const r = await crearCarrera(await createClient(), user.id, entrada);
  if (r.ok) revalidar();
  return r;
}

export async function actualizarCarreraAction(carreraId: string, entrada: EntradaDeCarrera): Promise<Resultado> {
  await requireCoach();
  if (!carreraId) return { ok: false, error: "Falta la carrera." };
  const r = await actualizarCarrera(await createClient(), carreraId, entrada);
  if (r.ok) revalidar();
  return r;
}

export async function borrarCarreraAction(carreraId: string): Promise<Resultado> {
  await requireCoach();
  if (!carreraId) return { ok: false, error: "Falta la carrera." };
  const r = await borrarCarrera(await createClient(), carreraId);
  if (r.ok) revalidar();
  return r;
}

export async function fijarDiasDeCarreraAction(
  carreraId: string,
  dias: DiasYTransicion,
): Promise<Resultado> {
  await requireCoach();
  const r = await fijarDiasDeCarrera(await createClient(), carreraId, dias);
  if (r.ok) revalidar();
  return r;
}

export async function fijarDiasDeParticipacionAction(
  participacionId: string,
  dias: DiasYTransicion,
): Promise<Resultado> {
  await requireCoach();
  const r = await fijarDiasDeParticipacion(await createClient(), participacionId, dias);
  if (r.ok) revalidar();
  return r;
}

export async function apuntarAction(
  carreraId: string,
  participantes: Participante[],
  prioridad: string,
): Promise<ResultadoCon<InformeDeApuntar[]>> {
  const user = await requireCoach();
  if (participantes.length === 0) return { ok: false, error: "Elige al menos un grupo o un atleta." };
  if (participantes.length > 60) return { ok: false, error: "Como mucho 60 de una vez." };
  const r = await apuntar(await createClient(), user.id, carreraId, participantes, prioridad);
  if (r.ok) revalidar();
  return r;
}

export async function quitarParticipacionAction(participacionId: string): Promise<Resultado> {
  await requireCoach();
  const r = await quitarParticipacion(await createClient(), participacionId);
  if (r.ok) revalidar();
  return r;
}

export async function darDeBajaAction(carreraId: string, athleteId: string): Promise<Resultado> {
  const user = await requireCoach();
  const r = await darDeBaja(await createClient(), user.id, carreraId, athleteId);
  if (r.ok) revalidar();
  return r;
}

export async function cambiarPrioridadAction(participacionId: string, prioridad: string): Promise<Resultado> {
  await requireCoach();
  const r = await cambiarPrioridad(await createClient(), participacionId, prioridad);
  if (r.ok) revalidar();
  return r;
}

/** Importa el texto pegado (JSON o CSV). Se vuelve a leer aquí: el cliente solo enseña la vista previa. */
export async function importarCarrerasAction(
  texto: string,
  grupoId: string | null,
): Promise<ResultadoCon<InformeDeImportar[]>> {
  const user = await requireCoach();
  if (texto.length > 200_000) return { ok: false, error: "La lista es demasiado larga." };
  const lista = leerListaDeCarreras(texto);
  if (lista.errores.length > 0) return { ok: false, error: lista.errores[0] };
  if (lista.carreras.length === 0) return { ok: false, error: "No hay carreras que importar." };
  if (lista.carreras.length > 200) return { ok: false, error: "Como mucho 200 carreras de una vez." };
  const r = await importarCarreras(await createClient(), user.id, lista.carreras, {
    grupoId,
    altaDetalle: `pegado en el calendario el ${new Date().toISOString().slice(0, 10)}`,
  });
  if (r.ok) revalidar();
  return r;
}

/**
 * «Preparar carrera»: enlaza una carrera del calendario a su ficha del
 * catálogo común (`carreras.catalogo_id`), o la desenlaza con `null`. Delega
 * en `lib/preparacion-carrera/en-el-calendario.ts`.
 */
export async function enlazarAlCatalogoAction(carreraId: string, catalogoId: string | null): Promise<Resultado> {
  await requireCoach();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(carreraId) || (catalogoId !== null && !uuid.test(catalogoId))) return { ok: false, error: "Falta la carrera." };
  const r = await enlazarAlCatalogo(await createClient(), carreraId, catalogoId);
  if (r.ok) revalidar();
  return r;
}
