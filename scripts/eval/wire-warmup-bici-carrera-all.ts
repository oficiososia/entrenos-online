/**
 * wire-warmup-bici-carrera-all.ts — cablea la pieza de calentamiento/cooldown
 * COMPARTIDA (discipline_id NULL) en TODOS los bloques de bici y carrera que hoy
 * no la tienen. Idempotente: solo donde default_* IS NULL (no pisa al coach).
 * DRY-RUN por defecto; --apply escribe.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
async function main() {
  const APPLY = process.argv.includes("--apply");
  const s: any = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: disc } = await s.from("disciplines").select("id, code");
  const bikeId = disc.find((d: any) => d.code === "ciclismo").id;
  const runId = disc.find((d: any) => d.code === "carrera").id;
  // Piezas compartidas (discipline_id NULL, template)
  const { data: wus } = await s.from("workout_sessions").select("id, piece_kind, name").is("discipline_id", null).eq("kind", "template");
  const wu = (wus || []).find((p: any) => p.piece_kind === "warmup");
  const cd = (wus || []).find((p: any) => p.piece_kind === "cooldown");
  console.log("piezas compartidas → warmup:", wu?.id, "| cooldown:", cd?.id, `(de ${(wus||[]).length} null-disc)`);
  if (!wu || !cd) { console.log("Faltan las piezas compartidas — corre antes el seed."); return; }
  const { data: blocks } = await s.from("workout_blocks").select("id, default_warmup_session_id, default_cooldown_session_id").in("discipline_id", [bikeId, runId]);
  const needWU = (blocks || []).filter((b: any) => !b.default_warmup_session_id).length;
  const needCD = (blocks || []).filter((b: any) => !b.default_cooldown_session_id).length;
  console.log(`bici+carrera: ${(blocks||[]).length} bloques · sin warmup=${needWU} · sin cooldown=${needCD}`);
  if (!APPLY) { console.log("DRY-RUN: no se escribe. Añade --apply."); return; }
  const r1 = await s.from("workout_blocks").update({ default_warmup_session_id: wu.id }).in("discipline_id", [bikeId, runId]).is("default_warmup_session_id", null).select("id");
  const r2 = await s.from("workout_blocks").update({ default_cooldown_session_id: cd.id }).in("discipline_id", [bikeId, runId]).is("default_cooldown_session_id", null).select("id");
  console.log(`APPLY: warmup cableado en ${(r1.data||[]).length} · cooldown en ${(r2.data||[]).length}${r1.error?" ERR:"+r1.error.message:""}${r2.error?" ERR:"+r2.error.message:""}`);
}
main().then(() => process.exit(0));
