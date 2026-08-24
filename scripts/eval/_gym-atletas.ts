/** SOLO LECTURA — qué sabe la app del gimnasio de cada atleta. */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
async function main() {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa.from("athletes")
      .select("id, first_name, last_name, is_active, is_test, includes_gym, equipment_profile, weekly_hours_target, min_weekly_hours, max_weekly_hours, modality, body_weight_kg, current_fitness_level")
      .order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  console.log(`atletas: ${all.length} (activos ${all.filter(a=>a.is_active).length}, de prueba ${all.filter(a=>a.is_test).length})`);
  const g = all.filter((a) => a.includes_gym);
  console.log(`includes_gym=true: ${g.length}/${all.length}`);
  console.log(`includes_gym=false: ${all.filter(a=>a.includes_gym===false).length}  null: ${all.filter(a=>a.includes_gym==null).length}`);
  const conEq = all.filter((a) => a.equipment_profile && Object.keys(a.equipment_profile).length > 0);
  console.log(`equipment_profile no vacío: ${conEq.length}/${all.length}`);
  conEq.slice(0, 5).forEach((a) => console.log(`  ${a.first_name}: ${JSON.stringify(a.equipment_profile)}`));
  const claves = new Map<string, number>();
  for (const a of conEq) for (const k of Object.keys(a.equipment_profile)) claves.set(k, (claves.get(k) ?? 0) + 1);
  console.log(`claves de equipment_profile vistas: ${[...claves].map(([k,n])=>`${k}=${n}`).join("  ")}`);
  console.log(`con body_weight_kg: ${all.filter(a=>a.body_weight_kg).length}/${all.length}`);
  console.log(`con weekly_hours_target: ${all.filter(a=>a.weekly_hours_target).length}/${all.length}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
