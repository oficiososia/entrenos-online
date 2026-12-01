"use server";

/**
 * Server actions de la PREVISIÓN DE D-2 (la tarjeta «Previsión actualizada»
 * de `components/competiciones/prevision-actualizada.tsx`), FINAS: autentican,
 * delegan en `lib/preparacion-carrera/prevision/servidor.ts` y revalidan el
 * apartado (y el menú, que lleva el contador de pendientes).
 */

import { revalidatePath } from "next/cache";

import { requireCoach } from "@/lib/auth";
import type { ClienteDelServidor, Resultado } from "@/lib/preparacion-carrera/motor/servidor";
import { descartarPrevision, enviarPrevision, revisarPrevision, type EnvioDeLaPrevision } from "@/lib/preparacion-carrera/prevision/servidor";
import { createClient } from "@/lib/supabase/server";

async function cliente(): Promise<ClienteDelServidor> {
  return (await createClient()) as unknown as ClienteDelServidor;
}

function revalidar(informeId: string): void {
  revalidatePath("/competiciones", "layout");
  revalidatePath(`/competiciones/${informeId}`, "page");
}

export async function enviarPrevisionAction(previsionId: string): Promise<Resultado<EnvioDeLaPrevision>> {
  await requireCoach();
  const r = await enviarPrevision(await cliente(), previsionId);
  if (r.ok) revalidar(r.datos.informeId);
  return r;
}

export async function revisarPrevisionAction(previsionId: string): Promise<Resultado<{ informeId: string; n: number }>> {
  await requireCoach();
  const r = await revisarPrevision(await cliente(), previsionId);
  if (r.ok) revalidar(r.datos.informeId);
  return r;
}

export async function descartarPrevisionAction(previsionId: string): Promise<Resultado<{ informeId: string }>> {
  await requireCoach();
  const r = await descartarPrevision(await cliente(), previsionId);
  if (r.ok) revalidar(r.datos.informeId);
  return r;
}
