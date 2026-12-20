"use server";

/**
 * LA REJILLA DERIVADA DE UN NIVEL: leerla, y descartar (o recuperar) una forma.
 *
 * Fina: valida la coordenada, lee la celda entera con `leerCeldaDerivable`
 * (sus diez niveles y todos sus peldaños, suyos y de máquina) y las formas que
 * él ha descartado en ese nivel (`vetosDelNivel`), y delega en `rejillaDeNivel`
 * (`lib/library/rejilla-derivada.ts`), que corre el motor (`derivarNivel`) y lo
 * deja listo para pintar. Diseño: `docs/specs/rejilla-derivada/propuesta.md`
 * §3, y sus decisiones del 15-oct.
 *
 * «Descartar» (su decisión 3) veta la FORMA de una derivada en ese nivel
 * (`rejected_cell_shapes`) y devuelve lo necesario para el «Deshacer».
 *
 * La pinta `components/library/rejilla-derivada.tsx` en la pantalla de la
 * celda y en la ficha del nivel; «Descartar» lo pulsa el panel «Escribir un
 * entreno». Un fallo de lectura vuelve como fallo, nunca como «no hay
 * peldaños» ni como «no has descartado nada».
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { apuntarCambio, deshacerUnaVez } from "@/lib/ultimos-cambios/queries";
import { TIPO_DESCARTAR_DERIVADA, dondeEnLaBiblioteca } from "@/lib/library/ultimos-cambios";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { firmaEnLaCelda, rejillaDeNivel, type RejillaDerivadaVista } from "@/lib/library/rejilla-derivada";
import { quitarVeto, vetarForma, vetosDelNivel } from "@/lib/library/vetos-de-forma";
import { peldanosEnUso } from "@/lib/library/sustituir-peldano";
import { asDisciplineCode } from "@/lib/workouts/codigos";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

const entradaSchema = z.object({
  discipline_code: z.string().min(1).max(20),
  zone_code: z.string().min(1).max(8),
  objective_code: z.string().min(1).max(60),
  nivel: z.number().int().min(1).max(10),
});

export async function leerRejillaDerivada(
  input: z.input<typeof entradaSchema>,
): Promise<ActionResult<RejillaDerivadaVista>> {
  await requireCoach();
  const parsed = entradaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  const disciplina = asDisciplineCode(parsed.data.discipline_code);
  if (!disciplina) return { ok: false, error: "Disciplina no válida." };

  const supabase = await createClient();
  const celda = await leerCeldaDerivable(supabase, {
    discipline_code: disciplina,
    zone_code: parsed.data.zone_code,
    objective_code: parsed.data.objective_code,
  });
  if (!celda.ok) return { ok: false, error: celda.error };
  const blockId = celda.data.niveles.find((n) => n.nivel === parsed.data.nivel)?.block_id ?? null;
  let vetadas = new Set<string>();
  if (blockId != null) {
    const vetos = await vetosDelNivel(supabase, blockId);
    if (!vetos.ok) return { ok: false, error: vetos.error };
    vetadas = vetos.firmas;
  }
  // Las etiquetas de la tarjeta: «En uso» y «Bloqueado» (fase 7).
  const nivelDeBase = celda.data.niveles.find((n) => n.nivel === parsed.data.nivel);
  const delNivel = celda.data.peldanos.filter((p) => p.nivel === parsed.data.nivel);
  const uso = await peldanosEnUso(supabase, delNivel.map((p) => p.workout_id));
  if (!uso.ok) return { ok: false, error: uso.error };
  const bloqueados = new Set(
    delNivel.filter((p) => p.peldano_locked || nivelDeBase?.level_locked).map((p) => p.workout_id),
  );
  return {
    ok: true,
    data: rejillaDeNivel(celda.data, parsed.data.nivel, { vetadas, enUso: uso.data, bloqueados }),
  };
}

/* -------------------------------------------------------------------------- */
/* «Descartar» y su «Deshacer»                                                  */
/* -------------------------------------------------------------------------- */

const descartarSchema = entradaSchema.extend({
  texto: z.string().trim().min(1).max(4000),
});

/** Lo que viaja al cliente para «Deshacer» un descarte. */
export interface DescarteHecho {
  block_id: number;
  firma: string;
}

/** Veta en ese nivel la FORMA de una derivada: no vuelve a salir hasta que lo deshaga. */
export async function descartarDerivada(
  input: z.input<typeof descartarSchema>,
): Promise<ActionResult<DescarteHecho & { /** Su fila en «Últimos cambios»: la reclama el «Deshacer». */ cambio_id: string | null }>> {
  const user = await requireCoach();
  const parsed = descartarSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  const disciplina = asDisciplineCode(parsed.data.discipline_code);
  if (!disciplina) return { ok: false, error: "Disciplina no válida." };

  const firma = firmaEnLaCelda({ disciplina, zona: parsed.data.zone_code }, parsed.data.texto);
  if (!firma) return { ok: false, error: "No se puede descartar: no se lee su forma." };

  const supabase = await createClient();
  const celda = await leerCeldaDerivable(supabase, {
    discipline_code: disciplina,
    zone_code: parsed.data.zone_code,
    objective_code: parsed.data.objective_code,
  });
  if (!celda.ok) return { ok: false, error: celda.error };
  const blockId = celda.data.niveles.find((n) => n.nivel === parsed.data.nivel)?.block_id ?? null;
  if (blockId == null) return { ok: false, error: "Ese nivel no existe todavía." };

  const r = await vetarForma(supabase, blockId, firma, parsed.data.texto, user.id);
  if (!r.ok) return r;
  const hecho: DescarteHecho = { block_id: blockId, firma };
  // Lo descartado se recupera desde «Últimos cambios».
  const donde = dondeEnLaBiblioteca({ ...parsed.data, discipline_code: disciplina, level_n: parsed.data.nivel });
  const cambio_id = await apuntarCambio(supabase, {
    ambito: "biblioteca",
    tipo: TIPO_DESCARTAR_DERIVADA,
    que: `Descartado «${parsed.data.texto.slice(0, 120)}» en ${donde}`,
    donde,
    deshacer: hecho,
  });
  revalidatePath("/library", "layout");
  return { ok: true, data: { ...hecho, cambio_id } };
}

const deshacerDescarteSchema = z.object({
  block_id: z.number().int().positive(),
  firma: z.string().min(1).max(2000),
});

/** El «Deshacer» de descartar: la forma vuelve a salir. Con `cambioId` (toast y lista), una vez. */
export async function deshacerDescarte(token: DescarteHecho, cambioId?: string | null): Promise<ActionResult> {
  const user = await requireCoach();
  const parsed = deshacerDescarteSchema.safeParse(token);
  const c = z.string().uuid().nullish().safeParse(cambioId);
  if (!parsed.success || !c.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = await deshacerUnaVez(supabase, user.id, c.data, () => quitarVeto(supabase, parsed.data.block_id, parsed.data.firma));
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/library", "layout");
  return { ok: true, data: undefined };
}
