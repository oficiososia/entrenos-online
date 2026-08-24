/**
 * ¿Los entrenos que él está importando YA ESTABAN en el catálogo?
 * Solo lectura. Compara sus tres exports contra las tres celdas de la base.
 */
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
const db = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
function filas(t:string):string[][]{const o:string[][]=[];let f:string[]=[];let c="";let q=false;
 for(let i=0;i<t.length;i++){const ch=t[i];
  if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++;}else q=false;}else c+=ch;}
  else if(ch==='"')q=true;else if(ch===","){f.push(c);c="";}
  else if(ch==="\n"){f.push(c);c="";if(f.some(x=>x!==""))o.push(f);f=[];}
  else if(ch!=="\r")c+=ch;}
 if(c||f.length){f.push(c);if(f.some(x=>x!==""))o.push(f);}return o;}

const BASE = String.raw`C:/Users/migue/AppData/Local/Temp/claude/C--Users-migue-Desktop-entrenos-online/f5ca59a1-d71c-445f-bbb4-94ad6c5112ed/scratchpad`;
const CELDAS = [
  { obj: "desarrollo_activar",   nombre: "Activar y recuperar",   dirs: ["tp2","tp3"], rx: /^(\d+)N\.(\w+)-Z6/ },
  { obj: "desarrollo_habilidad", nombre: "Habilidad de mantener", dirs: ["tp4"],       rx: /^(\d+)N\.(\w+)-Z6/ },
  { obj: "mantenimiento",        nombre: "Mantenimiento",         dirs: ["tp5","tp6"], rx: /^M\.(\d+)N\.(\w+)-Z6/ },
];
async function main(){
console.log("celda                    | suyos | en base | idénticos | distintos | solo en TP | solo en base");
console.log("-".repeat(104));
for (const c of CELDAS) {
  const suyo = new Map<string,string>();
  for (const d of c.dirs) {
    const raw = fs.readFileSync(`${BASE}/${d}/workouts.csv`, "utf8").replace(/^\uFEFF/, "");
    const [cab, ...rows] = filas(raw);
    const iT = cab.indexOf("Title"), iD = cab.indexOf("WorkoutDescription");
    for (const r of rows) { const t=(r[iT]??"").trim(), tx=(r[iD]??"").trim();
      const m=c.rx.exec(t); if(!m||!tx)continue;
      suyo.set(`${m[1]}|${m[2]==="TOP"?10:Number(m[2])}`, tx); }
  }
  const {data,error}=await db.from("workout_blocks")
   .select("level_id, zones!inner(code), disciplines!inner(code), objectives!inner(code), workouts(variation_index, description)")
   .eq("zones.code","Z6").eq("disciplines.code","ciclismo").eq("objectives.code", c.obj);
  if(error){console.log(`${c.nombre}: FALLO ${error.message}`);continue;}
  const base=new Map<string,string>();
  for(const b of (data??[]) as any[]) for(const w of b.workouts??[]) if(w.description) base.set(`${b.level_id}|${w.variation_index}`, w.description);
  let ig=0,dif=0,soloTP=0;
  for(const [k,v] of suyo){ const n=base.get(k); if(n===undefined){soloTP++;continue;} if(n===v)ig++; else dif++; }
  let soloBase=0; for(const k of base.keys()) if(!suyo.has(k)) soloBase++;
  console.log(`${c.nombre.padEnd(24)} | ${String(suyo.size).padStart(5)} | ${String(base.size).padStart(7)} | ${String(ig).padStart(9)} | ${String(dif).padStart(9)} | ${String(soloTP).padStart(10)} | ${String(soloBase).padStart(12)}`);
}
}
void main();
