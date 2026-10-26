/**
 * scripts/recalcular-ritmo-tp.ts — vuelve a contar el RITMO por distancia
 * (`trainingpeaks_mmp.ritmo`, la curva «Picos de ritmo · Carrera» de Carga) de
 * las carreras de un atleta desde los ZIP de ficheros de TrainingPeaks
 * («WorkoutFileExport-…zip») que tengas en el disco.
 *
 * Por qué: lo guardado del 20 al 23-oct-2026 se contó con la cuenta de antes
 * del arreglo de la «grabación inteligente» (25-oct): una carrera de 19 km se
 * quedaba en 5 km. Simón, Marcos y Alejandro tenían 0 picos de 10 km con más
 * de cien carreras de más de 10 km cada uno. Volver a dar los ZIP en el
 * importador hace lo mismo; esto evita la pantalla.
 *
 * Las reglas son las del importador (`lib/importacion-tp/recalcular-ritmo.ts`:
 * `casarEntrenos` + `ritmoQueCorrige`). Solo toca la columna `ritmo` de filas
 * que YA existen; no crea filas.
 *
 * USO (por defecto NO escribe: cuenta y enseña lo que cambiaría):
 *   TZ=Europe/Madrid npx dotenvx run -f .env.local --quiet -- npx tsx \
 *     --tsconfig scripts/eval/tsconfig.v2.json scripts/recalcular-ritmo-tp.ts \
 *     --athlete=<uuid> --zip="<WorkoutFileExport-...zip>" [--zip=<otro.zip> …]
 *   ... --apply --backup=<ruta.json>
 *
 * `TZ`: el día de cada fichero sin hora local se saca en la zona del proceso,
 * como en el navegador del entrenador.
 *
 * DESHACER: la copia (`--backup`) guarda `{ actividad_id, ritmo }` de antes de
 * cada fila cambiada; `update trainingpeaks_mmp set ritmo = <ritmo> where
 * actividad_id = <id>` con cada una.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerRitmoGuardado, type RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { sesionesDelRango } from "@/lib/importacion-tp/entrenos-core";
import { leerFicheroDeTp } from "@/lib/importacion-tp/leer-fichero";
import { entrenosUnicos } from "@/lib/importacion-tp/pasada-entrenos";
import { distanciaMaxima, planDeRitmo } from "@/lib/importacion-tp/recalcular-ritmo";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const ATLETA = arg("athlete");
const BACKUP = arg("backup");
const ZIPS = process.argv.filter((a) => a.startsWith("--zip=")).map((a) => a.slice("--zip=".length));
const POR_CONSULTA = 100;
const A_LA_VEZ = 8;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const resumen = (r: RitmoGuardado | null) =>
  r ? Object.entries(r).map(([d, s]) => `${Number(d) >= 1000 ? `${+(Number(d) / 1000).toFixed(1)}k` : `${d}m`} ${mmss(s)}`).join(" · ") : "—";

async function main() {
  if (!ATLETA || ZIPS.length === 0) throw new Error("Faltan --athlete=<uuid> y al menos un --zip=<fichero.zip>");
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient<Database>(url, key, { auth: { persistSession: false } });

  // 1. Los ficheros de entreno de los ZIP, sin copias (las mismas que el importador).
  const ficheros = [];
  for (const ruta of ZIPS) {
    const b = readFileSync(ruta);
    const f = await leerFicheroDeTp(path.basename(ruta), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    if (!f.entrenos) throw new Error(`«${ruta}» no trae ficheros de entreno (${f.lectura && !f.lectura.ok ? f.lectura.error : "solo CSV"})`);
    console.log(`${path.basename(ruta)}: ${f.entrenos.leidos.length} ficheros leídos`);
    ficheros.push({ atletaRef: ATLETA, entrenos: f.entrenos.leidos });
  }
  const { unicos, repetidos } = entrenosUnicos(ficheros, ATLETA);
  if (unicos.length === 0) throw new Error("Ningún fichero de entreno leído");
  const dias = unicos.map((e) => e.dia).sort();

  // 2. Sus sesiones guardadas en esos días y el ritmo de sus filas.
  const s = await sesionesDelRango(sb, ATLETA, dias[0], dias.at(-1)!);
  if (!s.ok) throw new Error(`leyendo las sesiones: ${s.error.message}`);
  const guardados = new Map<string, RitmoGuardado | null>();
  const ids = s.sesiones.map((x) => x.id);
  for (let i = 0; i < ids.length; i += POR_CONSULTA) {
    const { data, error } = await sb.from("trainingpeaks_mmp").select("actividad_id, ritmo").in("actividad_id", ids.slice(i, i + POR_CONSULTA));
    if (error) throw new Error(`leyendo trainingpeaks_mmp: ${error.message}`);
    for (const f of data ?? []) guardados.set(f.actividad_id, leerRitmoGuardado(f.ritmo));
  }

  // 3. Qué cambia.
  const plan = planDeRitmo(unicos, s.sesiones, guardados);
  const llegan = (d: number, cual: "antes" | "despues") => plan.cambios.filter((c) => distanciaMaxima(c[cual]) >= d).length;
  console.log(`\n${unicos.length} ficheros (${repetidos} copias fuera) · ${s.sesiones.length} sesiones del ${dias[0]} al ${dias.at(-1)}`);
  console.log(`Cambian ${plan.cambios.length} · iguales ${plan.iguales} · sesión sin fila ${plan.sinFila} · sin casar ${plan.sinCasar}`);
  console.log(`De las que cambian, llegan a 10 km: ${llegan(10000, "antes")} → ${llegan(10000, "despues")} · a 21,1 km: ${llegan(21097, "antes")} → ${llegan(21097, "despues")}`);
  for (const c of plan.cambios.slice(0, 15)) console.log(`  ${c.dia} ${c.actividadId}\n     antes   ${resumen(c.antes)}\n     después ${resumen(c.despues)}`);
  if (plan.cambios.length > 15) console.log(`  … y ${plan.cambios.length - 15} más`);

  if (!APPLY) {
    console.log("\n(Sin --apply: no se ha escrito nada.)");
    return;
  }

  // 4. Escribir: primero la copia, luego de A_LA_VEZ en A_LA_VEZ.
  writeFileSync(BACKUP!, JSON.stringify(plan.cambios.map((c) => ({ actividad_id: c.actividadId, ritmo: c.antes })), null, 2));
  console.log(`\nCopia de lo de antes en ${BACKUP}`);
  let hechas = 0;
  for (let i = 0; i < plan.cambios.length; i += A_LA_VEZ) {
    const trozo = plan.cambios.slice(i, i + A_LA_VEZ);
    const r = await Promise.all(trozo.map((c) => sb.from("trainingpeaks_mmp").update({ ritmo: c.despues }).eq("actividad_id", c.actividadId)));
    const fallo = r.find((x) => x.error);
    if (fallo?.error) throw new Error(`escribiendo (van ${hechas}): ${fallo.error.message}`);
    hechas += trozo.length;
  }
  console.log(`Escritas ${hechas} filas.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
