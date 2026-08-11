/**
 * seed-strength-media.ts — DRY-RUN por defecto. Rellena `strength_exercises.media_url`
 * con imágenes estáticas (una foto por ejercicio) para que la ficha del atleta deje de
 * ver una tarjeta muda: hoy `media_url` está vacía en las 39 filas del catálogo.
 *
 * ─── FUENTE DE MEDIA ─────────────────────────────────────────────────────────
 *   yuhonas/free-exercise-db  ·  https://github.com/yuhonas/free-exercise-db
 *   Licencia: The Unlicense (dominio público). Sin atribución obligatoria, uso
 *   comercial permitido. Las imágenes son JPG estáticas servidas en:
 *     https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/<ID>/0.jpg
 *   Descargamos la foto y la RE-ALOJAMOS en nuestro propio Storage (bucket
 *   `strength-media`) para no depender de raw.githubusercontent.com en runtime.
 *
 * ─── VERIFICACIÓN DE IDs (hecha antes de escribir este script) ───────────────
 *   Los 36 IDs mapeados se validaron DOS veces contra la fuente:
 *     1) el campo `"id"` existe en dist/exercises.json (grep exacto), y
 *     2) `exercises/<ID>/0.jpg` devuelve HTTP 200.
 *   36/36 OK. Cobertura del catálogo: 36/39 (los 3 huecos se marcan media_url = NULL).
 *
 * ─── AVISO: 6 ANÁLOGOS A REVISAR POR EL COACH ───────────────────────────────
 *   No hay foto EXACTA del ejercicio del coach en el dataset; se usa el vecino
 *   más cercano. El coach debe MIRARLOS antes de dar OK a --apply:
 *     · sentadilla_bulgara      → Split_Squat_with_Dumbbells   (split squat, no búlgara con pie en banco)
 *     · peso_muerto_una_pierna  → Kettlebell_One-Legged_Deadlift (kettlebell, no mancuerna)
 *     · curl_femoral_nordico    → Natural_Glute_Ham_Raise      (GHR asistido, no nórdico puro)
 *     · cmj                     → Freehand_Jump_Squat          (jump squat, no CMJ con contramovimiento explícito)
 *     · plancha_lateral         → Side_Bridge                  (mismo movimiento, otro nombre — el más fiel)
 *     · rotacion_externa_hombro → External_Rotation            (rotación externa genérica)
 *   ⚠ CRÍTICO: `tiron_gomas_nado` NO tiene equivalente decente en el dataset
 *     (no hay un tirón de nado con gomas). Queda como HUECO (media_url = NULL),
 *     no forzamos una foto que engañe.
 *
 * ─── HUECOS (3, media_url = NULL a propósito) ────────────────────────────────
 *   skipping_alto, tiron_gomas_nado, bird_dog — sin foto fiel en la fuente.
 *
 * ─── EJECUCIÓN ───────────────────────────────────────────────────────────────
 *   DRY-RUN (imprime el plan, NO toca nada — Storage ni BD):
 *     npx dotenvx run -f .env.local -- npx tsx scripts/seed-strength-media.ts
 *
 *   APPLY (crea bucket, sube SOLO los 30 directos + los 3 huecos a NULL — NO
 *   toca los 6 análogos todavía, ver más abajo):
 *     npx dotenvx run -f .env.local -- npx tsx scripts/seed-strength-media.ts --apply
 *
 *   APPLY + análogos (los 6 de arriba TAMBIÉN — solo tras el OK explícito del
 *   coach viendo la comparación foto-propuesta ↔ nombre-de-su-ejercicio):
 *     npx dotenvx run -f .env.local -- npx tsx scripts/seed-strength-media.ts --apply --include-analogs
 *
 *   ⚠ NO lanzar --apply sin OK del coach: escribe en Storage y en `strength_exercises`.
 *   ⚠ NO lanzar --include-analogs sin que haya MIRADO los 6 análogos: no son la
 *     foto exacta del ejercicio, son el vecino más parecido del dataset.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

/* ── Config ──────────────────────────────────────────────────────────────── */
const APPLY = process.argv.includes("--apply");
// Los 6 análogos (vecino más cercano, no la foto exacta) se quedan FUERA de
// --apply por defecto: el coach los revisa primero (comparación foto ↔
// nombre). Solo se escriben si además se pasa este flag — decisión del coach,
// 2026-08-11: "las 30 exactas puedes aplicarlas, las 6 dudosas no hasta que
// las vea".
const INCLUDE_ANALOGS = process.argv.includes("--include-analogs");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
// strength_exercises no está (todavía) en lib/database.types.ts → `any`, como el seed de Z4.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient(url, serviceKey, { auth: { persistSession: false } });

const BUCKET = "strength-media";
const FED_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises";

/* ── Mapa validado: code del catálogo → free-exercise-db ID ───────────────────
 * Los 36 IDs verificados (JSON id + 0.jpg = 200) el 2026-08-08.
 * Los 3 `code` ausentes de este mapa son los huecos (ver GAPS). */
const CODE_TO_FED_ID: Record<string, string> = {
  // — DIRECTOS (30): foto fiel del mismo ejercicio —
  sentadilla_trasera: "Barbell_Squat",
  prensa_piernas: "Leg_Press",
  sentadilla_goblet: "Goblet_Squat",
  sentadilla_frontal: "Front_Barbell_Squat",
  zancada_caminando: "Barbell_Walking_Lunge",
  step_up_cajon: "Dumbbell_Step_Ups",
  peso_muerto: "Barbell_Deadlift",
  peso_muerto_rumano: "Romanian_Deadlift",
  hip_thrust: "Barbell_Hip_Thrust",
  puente_gluteo: "Barbell_Glute_Bridge",
  elevacion_talones_pie: "Standing_Barbell_Calf_Raise",
  elevacion_talones_sentado: "Seated_Calf_Raise",
  elevacion_talones_una_pierna: "Standing_Dumbbell_Calf_Raise",
  salto_cajon: "Front_Box_Jump",
  multisaltos_horizontales: "Standing_Long_Jump",
  drop_jump: "Depth_Jump_Leap",
  salto_comba: "Rope_Jumping",
  press_banca: "Barbell_Bench_Press_-_Medium_Grip",
  press_militar: "Standing_Military_Press",
  flexiones: "Pushups",
  press_mancuernas: "Dumbbell_Shoulder_Press",
  dominada: "Pullups",
  remo_barra: "Bent_Over_Barbell_Row",
  remo_mancuerna: "Bent_Over_Two-Dumbbell_Row",
  jalon_pecho: "Wide-Grip_Lat_Pulldown",
  plancha_frontal: "Plank",
  pallof_press: "Pallof_Press",
  dead_bug: "Dead_Bug",
  rueda_abdominal: "Barbell_Ab_Rollout",
  pull_over_mancuerna: "Straight-Arm_Dumbbell_Pullover",

  // — ANÁLOGOS (6): vecino más cercano. EL COACH LOS REVISA (ver cabecera) —
  sentadilla_bulgara: "Split_Squat_with_Dumbbells",
  peso_muerto_una_pierna: "Kettlebell_One-Legged_Deadlift",
  curl_femoral_nordico: "Natural_Glute_Ham_Raise",
  cmj: "Freehand_Jump_Squat",
  plancha_lateral: "Side_Bridge",
  rotacion_externa_hombro: "External_Rotation",
};

/* ── Huecos: sin foto fiel en la fuente → media_url = NULL explícito ─────────── */
const GAPS = new Set<string>(["skipping_alto", "tiron_gomas_nado", "bird_dog"]);

/** Análogos, solo para etiquetarlos en el log del plan. */
const ANALOGS = new Set<string>([
  "sentadilla_bulgara",
  "peso_muerto_una_pierna",
  "curl_femoral_nordico",
  "cmj",
  "plancha_lateral",
  "rotacion_externa_hombro",
]);

/* ── Main ────────────────────────────────────────────────────────────────── */
async function main() {
  // Verificación de cobertura contra la BD real (read-only): todo code debe estar
  // cubierto (mapa) o ser un hueco declarado; ningún code puede quedar sin decisión.
  const { data: rows, error } = await supa
    .from("strength_exercises")
    .select("code, name, media_url")
    .order("code");
  if (error) throw error;

  const dbCodes: string[] = (rows ?? []).map((r: { code: string }) => r.code);
  const nameByCode = new Map<string, string>(
    (rows ?? []).map((r: { code: string; name: string }) => [r.code, r.name]),
  );

  const covered = Object.keys(CODE_TO_FED_ID);
  const directs = covered.filter((c) => !ANALOGS.has(c));
  // Lo que esta ejecución concreta va a ESCRIBIR: en dry-run, nada; en apply,
  // los directos siempre + los análogos SOLO si se pidió --include-analogs.
  const willWrite = new Set<string>(APPLY ? (INCLUDE_ANALOGS ? covered : directs) : []);
  const decided = new Set<string>([...covered, ...GAPS]);
  const undecided = dbCodes.filter((c) => !decided.has(c));
  const unknownMapped = covered.filter((c) => !dbCodes.includes(c));
  const unknownGaps = [...GAPS].filter((c) => !dbCodes.includes(c));

  /* ── Impresión del PLAN ─────────────────────────────────────────────────── */
  const line = "═".repeat(78);
  console.log(line);
  console.log(`SEMBRADO DE MEDIA DE FUERZA — ${APPLY ? "APPLY (escribe Storage + BD)" : "DRY-RUN (no toca nada)"}`);
  console.log(line);
  console.log(`Fuente: free-exercise-db (Unlicense/dominio público)`);
  console.log(`Bucket destino: ${BUCKET} (público) · ruta <code>/0.jpg`);
  console.log(`Filas en strength_exercises: ${dbCodes.length}`);
  console.log(`Cobertura: ${covered.length}/${dbCodes.length} con foto (${directs.length} directos + ${ANALOGS.size} análogos) · ${GAPS.size} huecos (NULL)`);
  if (APPLY) {
    console.log(
      INCLUDE_ANALOGS
        ? `Esta ejecución escribe los ${willWrite.size} (directos + análogos).`
        : `Esta ejecución escribe SOLO los ${willWrite.size} directos. Los ${ANALOGS.size} análogos quedan pendientes (--include-analogs tras el OK del coach).`,
    );
  }
  console.log("");

  console.log("① CON FOTO — se sube <ID>/0.jpg → strength-media/<code>/0.jpg y UPDATE media_url");
  console.log("─".repeat(78));
  for (const code of covered) {
    const id = CODE_TO_FED_ID[code];
    const tag = ANALOGS.has(code) ? " ⚠análogo (revisar)" : "";
    const applyTag = APPLY ? (willWrite.has(code) ? " → SE ESCRIBE" : " → pendiente (no en esta ejecución)") : "";
    const dst = `${BUCKET}/${code}/0.jpg`;
    console.log(`  ${code}${tag}${applyTag}`);
    console.log(`      src: ${FED_BASE}/${id}/0.jpg`);
    console.log(`      dst: ${dst}`);
  }
  console.log("");

  console.log("② HUECOS — media_url = NULL explícito (sin foto fiel en la fuente)");
  console.log("─".repeat(78));
  for (const code of GAPS) {
    const extra = code === "tiron_gomas_nado" ? "  (no hay tirón de nado con gomas en el dataset)" : "";
    console.log(`  ${code}  (${nameByCode.get(code) ?? "?"})${extra}`);
  }
  console.log("");

  if (undecided.length || unknownMapped.length || unknownGaps.length) {
    console.log("⚠ DISCREPANCIAS CATÁLOGO ↔ BD");
    console.log("─".repeat(78));
    if (undecided.length)
      console.log(`  · Codes en BD sin decisión (ni foto ni hueco): ${undecided.join(", ")}`);
    if (unknownMapped.length)
      console.log(`  · Codes mapeados que NO existen en BD: ${unknownMapped.join(", ")}`);
    if (unknownGaps.length)
      console.log(`  · Huecos que NO existen en BD: ${unknownGaps.join(", ")}`);
    console.log("");
  }

  console.log(line);
  console.log("RESUMEN");
  console.log(line);
  console.log(`  · ${covered.length} ejercicios con foto (${directs.length} directos + ${ANALOGS.size} análogos = ${covered.length})`);
  console.log(`  · ${GAPS.size} huecos → media_url = NULL`);
  console.log(`  · ${undecided.length} codes en BD sin decisión (debe ser 0)`);
  console.log("");

  if (!APPLY) {
    console.log("DRY-RUN: no se ha tocado ni Storage ni la BD. Revisa el plan arriba.");
    console.log(`Para sembrar los ${directs.length} directos: añade --apply (requiere OK del coach).`);
    console.log("⚠ Los 6 análogos NO se aplican con --apply solo: hace falta --include-analogs, y eso");
    console.log("  solo tras enseñarle al coach la comparación foto propuesta ↔ nombre de su ejercicio.");
    return;
  }

  /* ── APPLY ────────────────────────────────────────────────────────────────
   * Solo bajo --apply: crea bucket, descarga, sube, escribe media_url. */
  if (undecided.length) {
    throw new Error(
      `Hay ${undecided.length} code(s) en BD sin decisión: ${undecided.join(", ")}. ` +
        `Amplía CODE_TO_FED_ID o GAPS antes de --apply.`,
    );
  }

  // 1) Bucket público idempotente.
  const { data: buckets } = await supa.storage.listBuckets();
  const exists = (buckets ?? []).some((b: { name: string }) => b.name === BUCKET);
  if (!exists) {
    const { error: cbErr } = await supa.storage.createBucket(BUCKET, { public: true });
    if (cbErr) throw new Error(`createBucket(${BUCKET}): ${cbErr.message}`);
    console.log(`Bucket "${BUCKET}" creado (público).`);
  } else {
    console.log(`Bucket "${BUCKET}" ya existe — se reutiliza.`);
  }

  // 2) Por cada code con foto QUE TOQUE ESCRIBIR ESTA VEZ (willWrite: directos
  //    siempre, análogos solo con --include-analogs): descarga → sube (upsert)
  //    → getPublicUrl → UPDATE.
  let ok = 0;
  let failed = 0;
  let skippedAnalogs = 0;
  for (const code of covered) {
    if (!willWrite.has(code)) {
      skippedAnalogs++;
      console.log(`  ⏭ ${code} — análogo, pendiente de OK del coach (usa --include-analogs)`);
      continue;
    }
    const id = CODE_TO_FED_ID[code];
    const srcUrl = `${FED_BASE}/${id}/0.jpg`;
    const path = `${code}/0.jpg`;
    try {
      const res = await fetch(srcUrl);
      if (!res.ok) throw new Error(`GET ${srcUrl} → ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());

      const { error: upErr } = await supa.storage
        .from(BUCKET)
        .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
      if (upErr) throw new Error(`upload ${path}: ${upErr.message}`);

      const { data: pub } = supa.storage.from(BUCKET).getPublicUrl(path);
      const publicUrl: string = pub.publicUrl;

      const { error: updErr } = await supa
        .from("strength_exercises")
        .update({ media_url: publicUrl })
        .eq("code", code);
      if (updErr) throw new Error(`update ${code}: ${updErr.message}`);

      ok++;
      console.log(`  ✓ ${code} → ${publicUrl}`);
    } catch (e) {
      failed++;
      console.error(`  ✗ ${code}: ${(e as Error).message}`);
    }
  }

  // 3) Huecos: media_url = NULL explícito.
  for (const code of GAPS) {
    const { error: nErr } = await supa
      .from("strength_exercises")
      .update({ media_url: null })
      .eq("code", code);
    if (nErr) console.error(`  ✗ ${code} (NULL): ${nErr.message}`);
    else console.log(`  ○ ${code} → media_url = NULL (hueco declarado)`);
  }

  console.log("");
  console.log(
    `APPLY completado: ${ok} con foto, ${failed} fallos, ${GAPS.size} huecos a NULL` +
      (skippedAnalogs ? `, ${skippedAnalogs} análogos pendientes (--include-analogs).` : "."),
  );
  if (failed) throw new Error(`${failed} ejercicio(s) fallaron — revisa el log.`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
