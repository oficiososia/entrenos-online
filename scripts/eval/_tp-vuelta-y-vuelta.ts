/**
 * IDA Y VUELTA: lo que él exporta de TrainingPeaks contra lo que hay guardado.
 * Solo lectura. Compara byte a byte las descripciones de una celda entera.
 */
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

function filas(t: string): string[][] {
  const o: string[][] = []; let f: string[] = []; let c = ""; let q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i+1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { f.push(c); c = ""; }
    else if (ch === "\n") { f.push(c); c=""; if (f.some(x=>x!=="")) o.push(f); f=[]; }
    else if (ch !== "\r") c += ch; }
  if (c || f.length) { f.push(c); if (f.some(x=>x!=="")) o.push(f); } return o;
}

const suyo = new Map<string, string>();   // "nivel|peldaño" -> descripción
for (const dir of (process.env.TP_DIRS ?? "tp2,tp3").split(",")) {
  const raw = fs.readFileSync(String.raw`C:/Users/migue/AppData/Local/Temp/claude/C--Users-migue-Desktop-entrenos-online/f5ca59a1-d71c-445f-bbb4-94ad6c5112ed/scratchpad/` + dir + "/workouts.csv", "utf8").replace(/^\uFEFF/, "");
  const [cab, ...rows] = filas(raw);
  const iT = cab.indexOf("Title"), iD = cab.indexOf("WorkoutDescription");
  for (const r of rows) {
    const t = (r[iT] ?? "").trim(), d = (r[iD] ?? "").trim();
    const m = /^\s*(\d+)N\.(\w+)-Z6\./.exec(t); if (!m || !d) continue;
    const pel = m[2] === "TOP" ? 10 : Number(m[2]);
    suyo.set(`${m[1]}|${pel}`, d);
  }
}

async function main() {
const { data, error } = await db
  .from("workout_blocks")
  .select("level_id, zones!inner(code), disciplines!inner(code), objectives!inner(code), workouts(variation_index, description)")
  .eq("zones.code", "Z6").eq("disciplines.code", "ciclismo").eq("objectives.code", process.env.TP_OBJ ?? "desarrollo_activar");
if (error) { console.error("fallo leyendo:", error.message); process.exit(1); }

const nuestro = new Map<string, string>();
for (const b of (data ?? []) as any[])
  for (const w of b.workouts ?? [])
    if (w.description) nuestro.set(`${b.level_id}|${w.variation_index}`, w.description);

console.log(`suyos (TrainingPeaks): ${suyo.size}   ·   nuestros (base): ${nuestro.size}`);
let iguales = 0; const distintos: string[] = []; const soloSuyos: string[] = []; const soloNuestros: string[] = [];
for (const [k, v] of suyo) {
  const n = nuestro.get(k);
  if (n === undefined) { soloSuyos.push(k); continue; }
  if (n === v) iguales++;
  else distintos.push(`   N${k.replace("|", " peldaño ")}\n      TP:   ${JSON.stringify(v)}\n      base: ${JSON.stringify(n)}`);
}
for (const k of nuestro.keys()) if (!suyo.has(k)) soloNuestros.push(k);
console.log("");
console.log(`IDÉNTICOS byte a byte: ${iguales}`);
console.log(`distintos: ${distintos.length}   ·   solo en TP: ${soloSuyos.length}   ·   solo en la base: ${soloNuestros.length}`);
if (distintos.length) { console.log(""); distintos.slice(0, 10).forEach(l => console.log(l)); }
if (soloSuyos.length) console.log("\nsolo en TP: " + soloSuyos.join(", "));
if (soloNuestros.length) console.log("\nsolo en la base: " + soloNuestros.join(", "));
}
void main();
