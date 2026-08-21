/**
 * SU NOTACIÓN, CONTADA SOBRE EL TEXTO CRUDO Y SIN CONTAMINAR.
 *
 * La trampa: una regex de «recuperación en tiempo» del tipo `/\d+"` también
 * caza la mitad de una SALIDA (`C/1'45`). Aquí se quitan PRIMERO todas las
 * salidas del texto y solo después se cuenta lo que queda.
 *
 * Y se teclean los DOS apóstrofos: recto U+0027 y tipográfico U+2019 (en el
 * catálogo el tipográfico es el 98%).
 *
 * También: el mismo censo sobre su corpus crudo de TrainingPeaks, que está
 * fuera del repo (C:\Users\migue\Desktop\historico-tp).
 *
 * SOLO LECTURA.
 */
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/* Apóstrofo recto y tipográfico; comilla recta y tipográfica. */
const AP = "['’]";
const CO = '["”]';

/** `C/1'`, `c/1'45`, `C/2:15`, `c/30"` — la SALIDA. Siempre tiempo. */
const RE_SALIDA = new RegExp(`\\b[cC]\\s*/\\s*\\d+\\s*(?:${AP}\\s*\\d*|${CO}|:\\s*\\d+)?`, "g");
/** `R=150Z1`, `r=100 Z1`, `/100Z1` — RECUPERACIÓN en DISTANCIA. */
const RE_REC_DIST = /[rR]\s*=\s*\d+\s*\.?\s*[zZ]\s*\d|\/\s*\d{2,4}\s*[zZ]\s*\d/g;
/** `r=15"`, `R=2'`, `/30"`, `/10”` — RECUPERACIÓN en TIEMPO (ya sin salidas). */
const RE_REC_TIEMPO = new RegExp(`[rR]\\s*=?\\s*\\d+\\s*(?:${AP}|${CO})|/\\s*\\d+\\s*(?:${AP}|${CO})`, "g");

interface Res {
  n: number;
  salida: number;
  recDist: number;
  recTiempo: number;
  conSalida: number;
  conRecDist: number;
  conRecTiempo: number;
  /* Su patrón puro: al menos una salida (tiempo) y al menos una R= en metros. */
  salidaYRecDist: number;
}
const nueva = (): Res => ({
  n: 0,
  salida: 0,
  recDist: 0,
  recTiempo: 0,
  conSalida: 0,
  conRecDist: 0,
  conRecTiempo: 0,
  salidaYRecDist: 0,
});

function medir(texto: string, r: Res) {
  r.n++;
  const salidas = texto.match(RE_SALIDA) ?? [];
  // Se QUITAN del texto antes de contar recuperaciones.
  const sinSalidas = texto.replace(RE_SALIDA, " ");
  const rd = sinSalidas.match(RE_REC_DIST) ?? [];
  const sinDist = sinSalidas.replace(RE_REC_DIST, " ");
  const rt = sinDist.match(RE_REC_TIEMPO) ?? [];
  r.salida += salidas.length;
  r.recDist += rd.length;
  r.recTiempo += rt.length;
  if (salidas.length) r.conSalida++;
  if (rd.length) r.conRecDist++;
  if (rt.length) r.conRecTiempo++;
  if (salidas.length && rd.length) r.salidaYRecDist++;
}

function pinta(nombre: string, r: Res) {
  const p = (a: number, b: number) => (b === 0 ? "  -  " : `${((a / b) * 100).toFixed(1)}%`);
  const totalDescansos = r.salida + r.recDist + r.recTiempo;
  const enTiempo = r.salida + r.recTiempo;
  console.log(
    `${nombre.padEnd(20)} n=${String(r.n).padStart(5)} | ` +
      `salidas(T) ${String(r.salida).padStart(5)} (${p(r.conSalida, r.n).padStart(6)} entr.) | ` +
      `recup DIST ${String(r.recDist).padStart(5)} (${p(r.conRecDist, r.n).padStart(6)}) | ` +
      `recup TIEMPO ${String(r.recTiempo).padStart(5)} (${p(r.conRecTiempo, r.n).padStart(6)}) | ` +
      `EN TIEMPO ${p(enTiempo, totalDescansos).padStart(6)} de ${totalDescansos}`,
  );
}

interface Fila {
  description: string | null;
  workout_blocks: { disciplines: { code: string }; zones: { code: string } };
}

async function leer(): Promise<Fila[]> {
  const PAGINA = 1000;
  const out: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("description, workout_blocks!inner(disciplines!inner(code), zones!inner(code))")
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

/** CSV mínimo con comillas dobles escapadas. */
function parseCsv(txt: string): string[][] {
  const filas: string[][] = [];
  let campo = "";
  let fila: string[] = [];
  let dentro = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i]!;
    if (dentro) {
      if (c === '"') {
        if (txt[i + 1] === '"') {
          campo += '"';
          i++;
        } else dentro = false;
      } else campo += c;
    } else if (c === '"') dentro = true;
    else if (c === ",") {
      fila.push(campo);
      campo = "";
    } else if (c === "\n") {
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else if (c !== "\r") campo += c;
  }
  if (campo || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
}

async function main() {
  const cab = (t: string) => console.log(`\n${"=".repeat(120)}\n${t}\n${"=".repeat(120)}`);

  cab("A. EL CATALOGO (workouts con variation_index): su notacion, sin contaminar la salida con la recuperacion");
  const filas = await leer();
  console.log(`poblacion: ${filas.length} peldanos`);
  const porDisc = new Map<string, Res>();
  const porZonaNat = new Map<string, Res>();
  for (const f of filas) {
    const t = (f.description ?? "").trim();
    if (!t) continue;
    const d = f.workout_blocks.disciplines.code;
    let r = porDisc.get(d);
    if (!r) porDisc.set(d, (r = nueva()));
    medir(t, r);
    if (d === "natacion") {
      const z = f.workout_blocks.zones.code;
      let rz = porZonaNat.get(z);
      if (!rz) porZonaNat.set(z, (rz = nueva()));
      medir(t, rz);
    }
  }
  console.log("");
  for (const [d, r] of [...porDisc].sort((a, b) => b[1].n - a[1].n)) pinta(d, r);
  console.log("\nNATACION POR ZONA:");
  for (const [z, r] of [...porZonaNat].sort()) pinta(`  natacion ${z}`, r);

  cab("B. SU CORPUS CRUDO DE TRAININGPEAKS (fuera del repo)");
  const base = "C:/Users/migue/Desktop/historico-tp";
  const porTipo = new Map<string, Res>();
  let leidos = 0;
  for (const y of ["y2425", "y2526"]) {
    const ruta = `${base}/${y}/workouts.csv`;
    if (!existsSync(ruta)) {
      console.log(`no existe: ${ruta}`);
      continue;
    }
    const csv = parseCsv(readFileSync(ruta, "utf8"));
    const cabecera = csv[0]!;
    const iTipo = cabecera.indexOf("WorkoutType");
    const iDesc = cabecera.indexOf("WorkoutDescription");
    for (const f of csv.slice(1)) {
      const t = (f[iDesc] ?? "").trim();
      if (!t) continue;
      leidos++;
      const tipo = f[iTipo] ?? "?";
      let r = porTipo.get(tipo);
      if (!r) porTipo.set(tipo, (r = nueva()));
      medir(t, r);
    }
  }
  console.log(`entrenos con descripcion: ${leidos}\n`);
  for (const [t, r] of [...porTipo].sort((a, b) => b[1].n - a[1].n)) pinta(t, r);

  cab("C. COSTE REGISTRADO POR MODELO (task=workout_ladder)");
  const { data: uso } = await db
    .from("ai_usage")
    .select("model, prompt_tokens, completion_tokens, cost_usd, metadata, created_at")
    .eq("task", "workout_ladder")
    .order("created_at", { ascending: false })
    .limit(500);
  const porModelo = new Map<string, { n: number; pt: number; ct: number; usd: number }>();
  for (const u of (uso ?? []) as unknown as Array<Record<string, number | string>>) {
    const m = String(u.model);
    let a = porModelo.get(m);
    if (!a) porModelo.set(m, (a = { n: 0, pt: 0, ct: 0, usd: 0 }));
    a.n++;
    a.pt += Number(u.prompt_tokens) || 0;
    a.ct += Number(u.completion_tokens) || 0;
    a.usd += Number(u.cost_usd) || 0;
  }
  for (const [m, a] of porModelo) {
    console.log(
      `${m.padEnd(24)} n=${String(a.n).padStart(4)}  prompt/llamada ${(a.pt / a.n).toFixed(0).padStart(6)}  ` +
        `salida/llamada ${(a.ct / a.n).toFixed(0).padStart(6)}  USD/llamada ${(a.usd / a.n).toFixed(5)}  total ${a.usd.toFixed(4)}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
