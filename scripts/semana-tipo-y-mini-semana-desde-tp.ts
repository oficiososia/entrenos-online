/**
 * scripts/semana-tipo-y-mini-semana-desde-tp.ts — deja la SEMANA TIPO de un
 * plan de grupo y la MINI SEMANA de UNO de sus bloques como lo que manda en
 * TrainingPeaks. Orden expresa del entrenador (23-oct-2026, Adarraga): «Corrige
 * la Semana tipo del grupo y rellena la mini semana del bloque de base del
 * 28-sep con lo de TP; el resto de bloques déjalos para que los ponga yo.»
 *
 * Caminos de la app, no SQL a mano:
 *   · la semana tipo con `cambiarDiaDeLaSemanaTipo` (lib/grupos/
 *     semana-tipo-del-grupo-queries.ts), un toque por chip, como la tarjeta
 *     «Semana tipo»: primero los que se quitan y luego los que se ponen (así
 *     nunca se roza el tope de larga/calidad);
 *   · la mini semana con `guardarMiniSemana` (lib/periodization/
 *     mini-semana-queries.ts), la mini semana ENTERA del bloque y una sola vez
 *     (decisión 18: cada toque guarda el estado entero; el último toque deja
 *     esto), validada antes por `validarMiniSemana`.
 *
 * Lo que se pone (constantes abajo, §6.4 de docs/specs/mapa-de-temporada/
 * propuesta.md): semana tipo = carrera calidad X y larga D, bici larga S, nado
 * sin larga ni calidad. Mini semana del bloque = L nado técnica 33′ · carrera
 * suave 30′ · gym; M bici suave 90′; X nado técnica 31′ · carrera series Z5
 * 50′; J nado técnica 30′ · bici suave 72′; V nado técnica 31′ · carrera suave
 * 30′ · gym; S bici larga 120′; D vacío. Sin zona = la de su tipo por defecto.
 *
 * Idempotente: si la semana tipo ya es la de destino no toca nada; la mini
 * semana solo se escribe si el bloque no tiene la suya (si ya es propia, se
 * para y lo dice: no pisa lo que él haya tocado).
 *
 * USO (por defecto NO escribe; enseña antes → después):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/semana-tipo-y-mini-semana-desde-tp.ts \
 *     --grupo=<group_id> --plan=<plan del grupo> --bloque=<mesocycle_id>
 *   ... --apply --backup=<ruta.json>
 *
 * DESHACER (con la copia `--backup`): la semana tipo, volver a tocar los chips
 * hasta `prefsAntes` (o este mismo script con esas constantes); la mini
 * semana, `usarLaSemanaTipoDeLaTemporada` sobre el bloque (estaba sin la suya:
 * `semana_tipo_propia=false` y 0 sesiones).
 */

import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { cambiarDiaDeLaSemanaTipo } from "@/lib/grupos/semana-tipo-del-grupo-queries";
import { leerDayPreferences, type DayPreferenceItem } from "@/lib/periodization/day-preferences";
import { textoDeLaSesion, validarMiniSemana, type SesionTipo } from "@/lib/periodization/mini-semana";
import { guardarMiniSemana, leerMiniSemanasDelPlan } from "@/lib/periodization/mini-semana-queries";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const GRUPO = arg("grupo");
const PLAN = arg("plan");
const BLOQUE = arg("bloque");
const BACKUP = arg("backup");

/** La semana tipo de destino (1 = lunes … 7 = domingo). */
const SEMANA_TIPO: DayPreferenceItem[] = [
  { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 3 },
  { disciplineCode: "carrera", slotKind: "larga", dayOfWeek: 7 },
  { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
];

type SinId = Omit<SesionTipo, "id" | "orden" | "caracter" | "nota">;
const m = (min: number) => min * 60;
/** La mini semana de destino, en el orden del día. */
const MINI_SEMANA: SinId[] = [
  { dia: 1, disciplina: "natacion", tipo: "tecnica", zonas: [], duracionS: m(33) },
  { dia: 1, disciplina: "carrera", tipo: "suave", zonas: [], duracionS: m(30) },
  { dia: 1, disciplina: "gimnasio", tipo: "gym", zonas: [], duracionS: null },
  { dia: 2, disciplina: "ciclismo", tipo: "suave", zonas: [], duracionS: m(90) },
  { dia: 3, disciplina: "natacion", tipo: "tecnica", zonas: [], duracionS: m(31) },
  { dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z5"], duracionS: m(50) },
  { dia: 4, disciplina: "natacion", tipo: "tecnica", zonas: [], duracionS: m(30) },
  { dia: 4, disciplina: "ciclismo", tipo: "suave", zonas: [], duracionS: m(72) },
  { dia: 5, disciplina: "natacion", tipo: "tecnica", zonas: [], duracionS: m(31) },
  { dia: 5, disciplina: "carrera", tipo: "suave", zonas: [], duracionS: m(30) },
  { dia: 5, disciplina: "gimnasio", tipo: "gym", zonas: [], duracionS: null },
  { dia: 6, disciplina: "ciclismo", tipo: "larga", zonas: [], duracionS: m(120) },
];

const clave = (p: DayPreferenceItem) => `${p.disciplineCode}|${p.slotKind}|${p.dayOfWeek}`;

function sesionesDeDestino(): SesionTipo[] {
  const ordenDelDia = new Map<number, number>();
  return MINI_SEMANA.map((s) => {
    const orden = ordenDelDia.get(s.dia) ?? 0;
    ordenDelDia.set(s.dia, orden + 1);
    return { ...s, id: randomUUID(), orden, caracter: null, nota: null };
  });
}

async function main() {
  if (!GRUPO || !PLAN || !BLOQUE) throw new Error("Faltan --grupo, --plan y --bloque");
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const db = createClient(url, key, { auth: { persistSession: false } }) as unknown as SupabaseLike;

  // 1 · Lo que hay.
  const prefs = await leerDayPreferences(db, PLAN);
  if (!prefs.ok) throw new Error(`No se pudo leer la semana tipo: ${prefs.error}`);
  const minis = await leerMiniSemanasDelPlan(db, PLAN);
  if (minis.estado !== "ok") throw new Error(`No se pudieron leer las mini semanas: ${minis.mensaje}`);
  const bloque = minis.bloques.find((b) => b.mesocicloId === BLOQUE);
  if (!bloque) throw new Error(`El bloque ${BLOQUE} no es del plan ${PLAN}`);

  // 2 · Los toques de la semana tipo: primero quitar, luego poner.
  const destino = new Set(SEMANA_TIPO.map(clave));
  const actual = new Set(prefs.prefs.map(clave));
  const quitar = prefs.prefs.filter((p) => !destino.has(clave(p)));
  const poner = SEMANA_TIPO.filter((p) => !actual.has(clave(p)));

  // 3 · La mini semana.
  const sesiones = sesionesDeDestino();
  const v = validarMiniSemana(sesiones);
  if (!v.ok) throw new Error(`La mini semana de destino no valida: ${v.error}`);

  console.log("SEMANA TIPO antes:", prefs.prefs.map(clave).join("  "));
  console.log("  quitar:", quitar.map(clave).join("  ") || "—");
  console.log("  poner: ", poner.map(clave).join("  ") || "—");
  console.log(`MINI SEMANA del bloque ${bloque.inicio}..${bloque.fin}: propia=${bloque.propia}, ${bloque.sesiones.length} sesiones`);
  for (const s of v.sesiones) console.log(`  ${"LMXJVSD"[s.dia - 1]} ${s.orden} ${textoDeLaSesion(s)}`);
  if (bloque.propia) console.log("  ⚠ el bloque ya tiene la suya: NO se escribe la mini semana.");

  if (!APPLY) {
    console.log("\nEn seco: no se ha escrito nada. Añade --apply --backup=<ruta.json>.");
    return;
  }

  writeFileSync(
    BACKUP!,
    JSON.stringify({ fecha: new Date().toISOString(), planId: PLAN, grupoId: GRUPO, prefsAntes: prefs.prefs, bloqueAntes: bloque }, null, 2),
  );
  console.log(`\nCopia en ${BACKUP}`);

  for (const p of [...quitar.map((x) => ({ ...x, activar: false })), ...poner.map((x) => ({ ...x, activar: true }))]) {
    const r = await cambiarDiaDeLaSemanaTipo(db, {
      grupoId: GRUPO,
      planId: PLAN,
      disciplina: p.disciplineCode,
      tipo: p.slotKind,
      dia: p.dayOfWeek,
      activar: p.activar,
    });
    if (!r.ok) throw new Error(`Toque ${clave(p)} (${p.activar ? "poner" : "quitar"}): ${r.error}`);
    console.log(`  ${p.activar ? "+" : "−"} ${clave(p)}`);
  }

  if (!bloque.propia) {
    const g = await guardarMiniSemana(db, { planId: PLAN, mesocicloId: BLOQUE, sesiones: v.sesiones });
    if (!g.ok) throw new Error(`guardarMiniSemana: ${g.error}`);
    console.log(`  mini semana guardada: ${g.sesiones.length} sesiones`);
  }

  const despues = await leerDayPreferences(db, PLAN);
  console.log("SEMANA TIPO después:", despues.ok ? despues.prefs.map(clave).join("  ") : despues.error);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
