/**
 * QUITA LOS CANDADOS QUE PUSO UNA MIGRACIÓN, NO ÉL.
 *
 * Autorizado por él el 2026-08-20: «quita los candados».
 *
 * Los 248 bloques con `level_locked = true` los puso en masa la migración
 * `20260626000000_propagate_families_to_catalog_clean_groups.sql`, cuyo
 * `UPDATE workout_blocks SET family_id=…, level_locked=true` NO lleva filtro de
 * nivel y bloquea la columna entera N1-N10. Medido: de 55 coordenadas, 29
 * enteras bloqueadas y 26 enteras libres, CERO a medias — una mano deja
 * parciales, una migración no. Ninguno lo fijó él.
 *
 * Medido antes de escribir: peldaños expuestos a borrarse hoy 2, tras
 * desbloquear también 2. Diferencia cero. No es destructivo.
 *
 * REVERSIBLE: antes de tocar nada guarda los ids en
 * `scripts/_candados-quitados-<sello>.json`. Para deshacerlo, volver a poner
 * `level_locked = true` en exactamente esos ids.
 */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const leerBloqueados = async () => {
  const out = [];
  for (let d = 0; ; d += 1000) {
    const { data, error } = await db.from("workout_blocks")
      .select("id, level_id, family_id, discipline_id, zone_id, objective_id")
      .eq("level_locked", true).order("id").range(d, d + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
};

const antes = await leerBloqueados();
console.log(`bloques con candado ANTES: ${antes.length}`);
if (antes.length === 0) { console.log("nada que hacer."); process.exit(0); }

const sello = process.argv[2] ?? "sin-sello";
const copia = `scripts/_candados-quitados-${sello}.json`;
fs.writeFileSync(copia, JSON.stringify(antes, null, 1), "utf8");
console.log(`copia de seguridad → ${copia}`);

const ids = antes.map((b) => b.id);
let tocados = 0;
for (let i = 0; i < ids.length; i += 200) {
  const lote = ids.slice(i, i + 200);
  const { error } = await db.from("workout_blocks").update({ level_locked: false }).in("id", lote);
  if (error) throw error;
  tocados += lote.length;
}
console.log(`actualizados: ${tocados}`);

const despues = await leerBloqueados();
console.log(`bloques con candado DESPUÉS: ${despues.length}`);
if (despues.length !== 0) console.log(`  ⚠ quedan ${despues.length}: ${despues.slice(0,10).map(b=>b.id).join(", ")}`);
