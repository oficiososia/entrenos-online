"use server";

/**
 * Guardar una transición multitransición (fase 9, 20-dic) y su «Deshacer».
 * FINAS: el modelo y las cuentas viven en `lib/library/transiciones/multitransicion.ts`.
 * Se guarda como UNA sesión (`workout_sessions`, pieza `transition`) con sus
 * tramos en `session_segments`, cada uno con su disciplina y, los de un brick,
 * con cuántas vueltas da y su descanso. Sin la migración 20261220140000 no se
 * guarda nada y se dice. Se apunta en «Últimos cambios».
 * La llama la pestaña «Transición» de la ventana «Meter un entreno».
 */

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { apuntarCambio, marcarDeshechoPorToken } from "@/lib/ultimos-cambios/queries";
import { TIPO_GUARDAR_TRANSICION } from "@/lib/library/ultimos-cambios";
import {
  NOMBRE_DISCIPLINA,
  filasDeLaTransicion,
  queFaltaParaGuardar,
  type Transicion,
} from "@/lib/library/transiciones/multitransicion";

const disciplina = z.enum(["natacion", "ciclismo", "carrera"]);
const tramo = z.object({ disciplina, texto: z.string().trim().min(1).max(500) });
const transicionSchema = z.object({
  nombre: z.string().trim().max(80).optional(),
  calentamiento: tramo.nullable(),
  bricks: z
    .array(
      z.object({
        vueltas: z.number().int().min(1).max(30),
        descansoS: z.number().int().min(0).max(3600),
        tramos: z.array(tramo).min(2).max(6),
      }),
    )
    .min(1)
    .max(5),
  vuelta: tramo.nullable(),
});

export type TransicionGuardada = { session_id: string; nombre: string };
type Resultado<T = void> = { ok: true; data: T } | { ok: false; error: string };

export const FALTA_MIGRACION_TRANSICIONES =
  "Para repetir bricks falta aplicar la migración de transiciones (20261220140000). No se ha guardado nada.";

export async function guardarTransicion(input: z.input<typeof transicionSchema>): Promise<Resultado<TransicionGuardada>> {
  const user = await requireCoach();
  const p = transicionSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Transición no válida." };
  const tr: Transicion = p.data;
  const falta = queFaltaParaGuardar(tr);
  if (falta.length > 0) return { ok: false, error: falta[0]! };

  const supabase = await createClient();
  const filas = filasDeLaTransicion(tr);
  const { data: discs, error: discErr } = await supabase.from("disciplines").select("id, code");
  if (discErr) return { ok: false, error: "No he podido leer las disciplinas." };
  const idDe = new Map((discs ?? []).map((d) => [d.code as string, d.id as number]));
  const lider = tr.bricks[0]!.tramos[0]!.disciplina;
  const nombre =
    p.data.nombre ||
    `Transición ${[...new Set(tr.bricks.flatMap((b) => b.tramos.map((t) => NOMBRE_DISCIPLINA[t.disciplina])))].join("→")}${
      tr.bricks[0]!.vueltas > 1 ? ` ×${tr.bricks[0]!.vueltas}` : ""
    }`;

  const { data: sesion, error } = await supabase
    .from("workout_sessions")
    .insert({ kind: "template", piece_kind: "transition", owner_user_id: user.id, discipline_id: idDe.get(lider) ?? null, name: nombre })
    .select("id")
    .single();
  if (error || !sesion) {
    console.error("[guardarTransicion] sesión:", error);
    return { ok: false, error: "No se ha podido guardar la transición." };
  }
  // Las columnas de brick aún no están en los tipos generados (migración sin aplicar).
  const segmentos = filas.map((f) => ({
    session_id: sesion.id,
    position: f.position,
    segment_kind: f.segment_kind,
    discipline_id: idDe.get(f.disciplina) ?? null,
    custom_description: f.custom_description,
    duration_seconds: f.duration_seconds,
    volume_meters: f.volume_meters,
    workout_id: null,
    brick_grupo: f.brick_grupo,
    brick_vueltas: f.brick_vueltas,
    brick_descanso_s: f.brick_descanso_s,
  }));
  const { error: segErr } = await supabase.from("session_segments").insert(segmentos as never);
  if (segErr) {
    await supabase.from("workout_sessions").delete().eq("id", sesion.id).eq("owner_user_id", user.id);
    if (segErr.code === "42703" || segErr.code === "PGRST204") return { ok: false, error: FALTA_MIGRACION_TRANSICIONES };
    console.error("[guardarTransicion] tramos:", segErr);
    return { ok: false, error: "No se han podido guardar los tramos. No ha quedado nada." };
  }

  const token = { session_id: sesion.id };
  await apuntarCambio(supabase, {
    ambito: "biblioteca",
    tipo: TIPO_GUARDAR_TRANSICION,
    que: `Guardada la transición «${nombre}»`,
    donde: null,
    deshacer: token,
  });
  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "layout");
  return { ok: true, data: { session_id: sesion.id, nombre } };
}

const deshacerSchema = z.object({ session_id: z.string().uuid() });

/** Quita la transición recién guardada (sus tramos caen con ella). */
export async function deshacerGuardarTransicion(token: unknown): Promise<Resultado> {
  const user = await requireCoach();
  const t = deshacerSchema.safeParse(token);
  if (!t.success) return { ok: false, error: "No se puede deshacer: falta lo que había antes." };
  const supabase = await createClient();
  const { error } = await supabase.from("workout_sessions").delete().eq("id", t.data.session_id).eq("owner_user_id", user.id);
  if (error) return { ok: false, error: "No se ha podido quitar la transición." };
  await marcarDeshechoPorToken(supabase, TIPO_GUARDAR_TRANSICION, token);
  updateTag(`library:blocks:${user.id}`);
  revalidatePath("/library", "layout");
  return { ok: true, data: undefined };
}
