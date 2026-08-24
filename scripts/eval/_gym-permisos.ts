/** SOLO LECTURA — roles y policies del catálogo. */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
async function main() {
  const { data, error } = await supa.from("profiles").select("*").limit(20);
  if (error) return console.log("profiles ERR", error.code, error.message);
  if (data?.[0]) console.log("cols:", Object.keys(data[0]).join(", "));
  data?.forEach((p: any) => console.log(`  ${p.id?.slice(0,8)} role=${p.role} name=${p.full_name ?? p.name ?? "?"}`));
}
main().catch((e) => { console.error(e); process.exit(1); });
