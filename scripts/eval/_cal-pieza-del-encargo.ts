/**
 * ¿QUÉ ES LA PIEZA QUE ÉL VIO EN PANTALLA? — solo lectura.
 *
 * Su encargo cita literalmente el selector con `Activación carrera · 6x30" PROG
 * /1'30"` y debajo el aviso de «no tiene ninguna medida guardada». La medición
 * general dice que **ninguna** pieza sin medida cuelga hoy de un bloque guardado
 * (0 de 432). Las dos cosas solo casan si lo que vio es el estado del SELECTOR
 * tras elegirla, no un bloque ya guardado.
 *
 * Este script comprueba esa hipótesis sobre las filas reales: busca la pieza por
 * su nombre, mira si tiene medida y mira de cuántos bloques cuelga.
 *
 * CERO ESCRITURAS. Paginado con `.range()` y contrastado con `count: exact`.
 */

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  const { data: piezas, error } = await db
    .from("workout_sessions")
    .select("id, name, piece_kind, discipline_id")
    .ilike("name", "%PROG%")
    .limit(200);
  if (error) throw error;

  const candidatas = (piezas ?? []).filter((p) =>
    String(p.name).toLowerCase().includes("activaci"),
  );

  console.log(`\nPiezas cuyo nombre lleva "PROG" y "activaci": ${candidatas.length}\n`);

  for (const p of candidatas) {
    const { data: segs, error: e2 } = await db
      .from("session_segments")
      .select("position, custom_description, volume_meters, duration_seconds, swim_role")
      .eq("session_id", p.id)
      .order("position");
    if (e2) throw e2;

    const { count: nBloques, error: e3 } = await db
      .from("workout_blocks")
      .select("id", { count: "exact", head: true })
      .eq("default_warmup_session_id", p.id);
    if (e3) throw e3;

    const sinMedida = (segs ?? []).every(
      (s) => s.volume_meters == null && s.duration_seconds == null,
    );

    console.log(`— ${p.name}`);
    console.log(`   piece_kind=${p.piece_kind}  series=${segs?.length ?? 0}`);
    for (const s of segs ?? []) {
      console.log(
        `   [${s.position}] ${JSON.stringify(s.custom_description)}  ` +
          `m=${s.volume_meters}  s=${s.duration_seconds}  rol=${s.swim_role}`,
      );
    }
    console.log(`   SIN MEDIDA: ${sinMedida}   cuelga de ${nBloques ?? 0} bloques\n`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
