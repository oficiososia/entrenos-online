"use server";

/**
 * Server actions de la pantalla de importación de TrainingPeaks, FINAS:
 * autentican, validan el borde, delegan en `lib/importacion-tp/` y revalidan
 * las pantallas que pintan atletas y grupos. Las llama
 * `components/athletes/importar-tp/`.
 *
 * Las dos reciben el cliente del entrenador (la RLS decide qué es suyo): nada
 * aquí salta RLS. El navegador solo manda TEXTO y banderas — nunca el ZIP ni
 * sus filas (un server action admite 1 MB y el ZIP se abre en el navegador) —
 * y el servidor vuelve a leer el roster antes de crear nada
 * (`aplicarImportacion`).
 *
 * En F1 aplicar crea atletas y grupos; NO guarda ninguna sesión.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { aplicarImportacion, type ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import { deshacerImportacion, type ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";

const MAX_TEXTO = 100_000;

const entradaAplicar = z.object({
  texto: z.string().max(MAX_TEXTO),
  grupoPorDefecto: z.string().max(200).nullable(),
  gruposQueNoSeCrean: z.array(z.string().max(200)).max(200),
  consentimiento: z.object({ declarado: z.boolean(), version: z.string().max(40) }),
  resumen: z.record(z.string().max(40), z.number().finite()).optional(),
});

export type EntradaDeLaPantalla = z.input<typeof entradaAplicar>;

const sinEscribir = (error: string): ResultadoAplicar => ({
  ok: false,
  error,
  importacionId: null,
  atletas: [],
  gruposCreados: [],
});

/** Lo que cambia al crear o deshacer: la lista de atletas, los grupos y esta misma pantalla. */
function revalidarTodo(): void {
  revalidatePath("/athletes", "page");
  revalidatePath("/athletes/importar", "page");
  revalidatePath("/athletes/grupos/[id]", "page");
}

export async function aplicarImportacionAction(entrada: EntradaDeLaPantalla): Promise<ResultadoAplicar> {
  const user = await requireUser();
  const valida = entradaAplicar.safeParse(entrada);
  if (!valida.success) {
    return sinEscribir("Lo que ha llegado al servidor no tiene la forma esperada. Recarga la página y vuelve a intentarlo.");
  }
  const supabase = await createClient();
  const r = await aplicarImportacion(supabase, user.id, valida.data);
  // Aunque falle a medias, lo escrito (y sellado) ya cambia lo que hay que pintar.
  if (r.ok || r.importacionId) revalidarTodo();
  return r;
}

export async function deshacerImportacionAction(importacionId: string): Promise<ResultadoDeshacer> {
  const user = await requireUser();
  if (!z.uuid().safeParse(importacionId).success) {
    return { ok: false, error: "No encuentro esa importación." };
  }
  const supabase = await createClient();
  const r = await deshacerImportacion(supabase, user.id, importacionId);
  // Un fallo puede haber devuelto los grupos a como estaban antes de parar.
  revalidarTodo();
  return r;
}
