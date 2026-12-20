"use server";

/**
 * Server actions de «Generar para los diez» (rejilla derivada, P8). FINAS:
 * validan, abren sesión y delegan en `lib/library/generar-diez-niveles.ts`.
 *
 * Las llaman el diálogo «Duplicar semana» tras «Escribir otro»
 * (`components/periodization/duplicate-week-dialog.tsx`, por
 * `DiezNivelesDelPeldano`), la ventana «Meter un entreno» al guardar en
 * cualquier nivel (`components/library/ventana-entreno/bajar-a-otros-niveles.tsx`,
 * con lo que él marca) y «Bajar
 * N… a todos los niveles» de la pantalla de la celda
 * (`components/library/bajar-el-nivel.tsx`): vista previa, generar y
 * «Deshacer». La vista previa no escribe; generar escribe las derivadas como
 * `machine_generated` y devuelve el «Deshacer», que vuelve validado.
 *
 * Guardar el peldaño nuevo NO pasa por aquí: lo hace `escribirEntreno`
 * (`escribir-entreno-actions.ts`, con `escribirSemillaDelPlan` y su
 * «Deshacer»). Aquí solo se baja a los otros niveles.
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { apuntarCambio, deshacerUnaVez } from "@/lib/ultimos-cambios/queries";
import { TIPO_BAJAR_NIVELES, TIPO_BAJAR_NIVEL_ENTERO, dondeEnLaBiblioteca } from "@/lib/library/ultimos-cambios";
import {
  deshacerDiezNiveles,
  deshacerDiezNivelesSchema,
  deshacerNivelEnDiez,
  deshacerNivelEnDiezSchema,
  generarNivelParaDiezNiveles,
  generarParaDiezNiveles,
  type ResultadoDiezNiveles,
  type ResultadoNivelEnDiez,
} from "@/lib/library/generar-diez-niveles";

const idSchema = z.number().int().positive();
/** El id de la fila de «Últimos cambios»: el «Deshacer» del toast lo reclama (`deshacerUnaVez`). */
const cambioIdSchema = z.string().uuid().nullish();
type ConCambio<R> = R & { cambio_id?: string | null };

/** Lo que haría «generar para los diez» con ese peldaño, sin escribir nada. */
export async function previsualizarDiezNiveles(workoutId: number): Promise<ResultadoDiezNiveles> {
  const user = await requireCoach();
  const id = idSchema.safeParse(workoutId);
  if (!id.success) return { ok: false, error: "Entreno no válido." };
  const supabase = await createClient();
  return generarParaDiezNiveles(id.data, { supabase, userId: user.id, modo: "vista_previa" });
}

const seleccionSchema = z
  .object({
    niveles: z.array(z.number().int().min(1).max(10)).min(1).max(10),
    textos: z.record(z.string().regex(/^(10|[1-9])$/), z.string().trim().min(1).max(2000)).optional(),
  })
  .optional();

/**
 * Escribe la cadena y devuelve lo escrito y su «Deshacer». Con `seleccion`
 * (la ventana de la biblioteca: «marca los que quieras; puedes tocar el
 * texto»), solo esos niveles por debajo del suyo, con su texto corregido.
 */
export async function generarDiezNiveles(
  workoutId: number,
  seleccion?: z.input<typeof seleccionSchema>,
): Promise<ConCambio<ResultadoDiezNiveles>> {
  const user = await requireCoach();
  const id = idSchema.safeParse(workoutId);
  if (!id.success) return { ok: false, error: "Entreno no válido." };
  const sel = seleccionSchema.safeParse(seleccion);
  if (!sel.success) return { ok: false, error: "Niveles no válidos." };
  const textos = sel.data?.textos
    ? Object.fromEntries(Object.entries(sel.data.textos).map(([k, v]) => [Number(k), v]))
    : undefined;
  const supabase = await createClient();
  const r = await generarParaDiezNiveles(id.data, {
    supabase,
    userId: user.id,
    modo: "escribir",
    ...(sel.data ? { seleccion: { niveles: sel.data.niveles, ...(textos ? { textos } : {}) } } : {}),
  });
  let cambio_id: string | null = null;
  if (r.ok && r.data.deshacer && r.data.deshacer.escritos.length > 0) {
    const n = r.data.deshacer.escritos.length;
    cambio_id = await apuntarCambio(supabase, {
      ambito: "biblioteca",
      tipo: TIPO_BAJAR_NIVELES,
      que: `Bajado el #${r.data.semilla.variation_index} de N${r.data.semilla.nivel} a ${n} nivel${n === 1 ? "" : "es"}`,
      donde: dondeEnLaBiblioteca(r.data.coord),
      deshacer: r.data.deshacer,
    });
  }
  revalidatePath("/library", "layout");
  return r.ok ? { ...r, cambio_id } : r;
}

/**
 * Deshace lo que escribió `generarDiezNiveles`. El token se valida antes de
 * tocar nada; con `cambioId` (el toast y la lista) se reclama antes: una vez.
 */
export async function deshacerGenerarDiezNiveles(
  token: unknown,
  cambioId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireCoach();
  const t = deshacerDiezNivelesSchema.safeParse(token);
  const c = cambioIdSchema.safeParse(cambioId);
  if (!t.success || !c.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = await deshacerUnaVez(supabase, user.id, c.data, () => deshacerDiezNiveles(supabase, t.data));
  revalidatePath("/library", "layout");
  return r;
}

/* -------------------------------------------------------------------------- */
/* «Bajar N… a todos los niveles»: el nivel entero                              */
/* -------------------------------------------------------------------------- */

const nivelSchema = z.object({
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  zone_code: z.string().regex(/^Z[1-8]$/),
  objective_code: z.string().min(1).max(60),
  nivel: z.number().int().min(1).max(10),
});

/** Lo que haría bajar cada peldaño del nivel a los diez, sin escribir nada. */
export async function previsualizarNivelEnDiez(input: z.input<typeof nivelSchema>): Promise<ResultadoNivelEnDiez> {
  const user = await requireCoach();
  const p = nivelSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Nivel no válido." };
  const { nivel, ...coord } = p.data;
  const supabase = await createClient();
  return generarNivelParaDiezNiveles(coord, nivel, { supabase, userId: user.id, modo: "vista_previa" });
}

/** Escribe la cadena de cada peldaño del nivel y devuelve su «Deshacer». */
export async function generarNivelEnDiez(input: z.input<typeof nivelSchema>): Promise<ConCambio<ResultadoNivelEnDiez>> {
  const user = await requireCoach();
  const p = nivelSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Nivel no válido." };
  const { nivel, ...coord } = p.data;
  const supabase = await createClient();
  const r = await generarNivelParaDiezNiveles(coord, nivel, { supabase, userId: user.id, modo: "escribir" });
  let cambio_id: string | null = null;
  if (r.ok && r.data.deshacer && r.data.deshacer.pasos.length > 0) {
    cambio_id = await apuntarCambio(supabase, {
      ambito: "biblioteca",
      tipo: TIPO_BAJAR_NIVEL_ENTERO,
      que: `Bajado N${nivel} entero a los otros niveles`,
      donde: dondeEnLaBiblioteca(coord),
      deshacer: r.data.deshacer,
    });
  }
  revalidatePath("/library", "layout");
  return r.ok ? { ...r, cambio_id } : r;
}

/** Deshace `generarNivelEnDiez`. El token se valida antes de tocar nada; con `cambioId`, una vez. */
export async function deshacerNivelEnDiezAccion(
  token: unknown,
  cambioId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireCoach();
  const t = deshacerNivelEnDiezSchema.safeParse(token);
  const c = cambioIdSchema.safeParse(cambioId);
  if (!t.success || !c.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const r = await deshacerUnaVez(supabase, user.id, c.data, () => deshacerNivelEnDiez(supabase, t.data));
  revalidatePath("/library", "layout");
  return r;
}
