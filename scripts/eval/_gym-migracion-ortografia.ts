/**
 * SOLO LECTURA — genera la migración PROPUESTA que corrige la ortografía del
 * catálogo de gimnasio en la base. NO escribe en la base: escribe un fichero
 * `.sql` que se queda sin aplicar hasta que el entrenador dé el visto bueno.
 *
 * De dónde salen los dos lados:
 *   · el valor NUEVO, de `lib/strength/catalog.ts` (la fuente del seed);
 *   · el valor VIEJO, del INSERT de la migración que sembró el catálogo
 *     (`20260807065810_strength_exercise_catalog.sql`), no de la base — así el
 *     generador es reproducible sin red y sin credenciales.
 *
 * El UPDATE que emite lleva guarda: solo toca la fila si `name`/`note` siguen
 * siendo EXACTAMENTE el literal viejo. Si el entrenador ya lo editó a mano, la
 * migración lo respeta y no lo pisa.
 *
 *   npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_gym-migracion-ortografia.ts
 */
import fs from "node:fs";
import path from "node:path";

import { STRENGTH_CATALOG } from "../../lib/strength/catalog";

const SEED = "supabase/migrations/20260807065810_strength_exercise_catalog.sql";

/**
 * La migración que este script generó YA ESTÁ APLICADA (2026-08-27, versión
 * 20260827154224): comprobado contra remoto el 2026-08-29 con sus propias
 * guardas — 23 filas con el valor acentuado, 0 con el viejo. Volver a correr
 * el generador hoy produce un fichero de UPDATEs que no tocarían ninguna fila.
 *
 * Escribe en un fichero APARTE a propósito. Antes apuntaba a
 * `PROPUESTA_NO_APLICADA_20260826120000_gimnasio_ortografia.sql`, un nombre que
 * ya no existe: regenerar habría resucitado un fichero muerto al lado del vivo.
 */
const SALIDA = "supabase/migrations/_regenerado_gimnasio_ortografia.sql";

/** `('code', 'name', 'pattern', prio, 'equip', 'regimen', array[…], 'note'|null)` */
const FILA_RE =
  /\(\s*'([a-z0-9_]+)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'[a-z_]+'\s*,\s*\d+\s*,\s*'[a-z_]+'\s*,\s*'[a-z]+'\s*,\s*array\[[^\]]*\]::text\[\]\s*,\s*(null|'(?:[^']|'')*')\s*\)/g;

function desescapar(s: string): string {
  return s.replace(/''/g, "'");
}

function escapar(s: string): string {
  return s.replace(/'/g, "''");
}

function main() {
  const sql = fs.readFileSync(SEED, "utf8");
  const viejos = new Map<string, { name: string; note: string | null }>();
  for (const m of sql.matchAll(FILA_RE)) {
    const code = m[1]!;
    const name = desescapar(m[2]!);
    const noteRaw = m[3]!;
    const note = noteRaw === "null" ? null : desescapar(noteRaw.slice(1, -1));
    viejos.set(code, { name, note });
  }

  const cambios: Array<{ code: string; campo: "name" | "note"; viejo: string; nuevo: string }> = [];
  for (const e of STRENGTH_CATALOG) {
    const v = viejos.get(e.code);
    if (!v) {
      console.error(`!! ${e.code} no aparece en el seed — se salta`);
      continue;
    }
    if (v.name !== e.name) cambios.push({ code: e.code, campo: "name", viejo: v.name, nuevo: e.name });
    const notaNueva = e.note ?? null;
    if (v.note !== notaNueva && notaNueva != null && v.note != null) {
      cambios.push({ code: e.code, campo: "note", viejo: v.note, nuevo: notaNueva });
    }
  }

  console.log(`Filas leídas del seed: ${viejos.size}`);
  console.log(`Cambios: ${cambios.length} (${cambios.filter((c) => c.campo === "name").length} nombres, ${cambios.filter((c) => c.campo === "note").length} avisos)`);

  const codigos = [...new Set(cambios.map((c) => c.code))];

  const out: string[] = [];
  out.push(`-- PROPUESTA — NO APLICADA. Escrita el 2026-08-26 y sin correr.`);
  out.push(`--`);
  out.push(`-- QUÉ HACE: pone las tildes que faltan en ${cambios.length} textos del catálogo de`);
  out.push(`-- gimnasio (${cambios.filter((c) => c.campo === "name").length} nombres y ${cambios.filter((c) => c.campo === "note").length} avisos de ejecución), sobre ${codigos.length} de los`);
  out.push(`-- ${STRENGTH_CATALOG.length} ejercicios. «Sentadilla bulgara» → «Sentadilla búlgara»,`);
  out.push(`-- «corrige asimetrias» → «corrige asimetrías». Ni una palabra cambia: solo`);
  out.push(`-- tildes y eñes.`);
  out.push(`--`);
  out.push(`-- POR QUÉ: esos textos van a la pantalla del entrenador y a la ficha del`);
  out.push(`-- atleta tal cual. El código ya está corregido (lib/strength/catalog.ts), así`);
  out.push(`-- que mientras esto no se aplique la base y el código divergen — y la`);
  out.push(`-- pantalla de Biblioteca > Gimnasio lo dice en su cabecera, contado.`);
  out.push(`--`);
  out.push(`-- SE PUEDE DESHACER: sí. El bloque de VUELTA ATRÁS del final devuelve cada`);
  out.push(`-- texto a su valor de hoy, con la misma guarda.`);
  out.push(`--`);
  out.push(`-- IDEMPOTENTE: cada UPDATE lleva \`and <campo> = <literal viejo>\`. Correrla dos`);
  out.push(`-- veces no hace nada la segunda, y si el entrenador ya editó ese texto a mano`);
  out.push(`-- la migración NO lo pisa: la guarda no casa y la fila se queda como está.`);
  out.push(`--`);
  out.push(`-- SOBRE LA RESIEMBRA: 20260807065810 hace`);
  out.push(`-- \`on conflict (code) do update set name, note, regimen\`. Como esta migración`);
  out.push(`-- lleva marca de tiempo POSTERIOR, un replay completo aplica primero el seed y`);
  out.push(`-- después esta, y el resultado es el correcto. Reaplicar SOLO el seed sí`);
  out.push(`-- revierte las tildes.`);
  out.push(`--`);
  out.push(`-- CÓMO SE REGENERA: npx tsx --tsconfig scripts/eval/tsconfig.json \\`);
  out.push(`--   scripts/eval/_gym-migracion-ortografia.ts`);
  out.push(``);
  out.push(`begin;`);
  out.push(``);

  for (const c of cambios) {
    out.push(
      `update public.strength_exercises set ${c.campo} = '${escapar(c.nuevo)}', updated_at = now()`,
    );
    out.push(`  where code = '${c.code}' and ${c.campo} = '${escapar(c.viejo)}';`);
  }

  out.push(``);
  out.push(`-- Comprobación: cuántas filas quedan con el texto viejo. Debe dar 0.`);
  out.push(`-- select count(*) from public.strength_exercises where`);
  out.push(
    `--   ${cambios
      .map((c) => `(code = '${c.code}' and ${c.campo} = '${escapar(c.viejo)}')`)
      .join("\n--   or ")};`,
  );
  out.push(``);
  out.push(`commit;`);
  out.push(``);
  out.push(`-- ─────────────────────────────────────────────────────────────────────────`);
  out.push(`-- VUELTA ATRÁS — descomentar y correr para dejarlo como estaba.`);
  out.push(`-- ─────────────────────────────────────────────────────────────────────────`);
  out.push(`-- begin;`);
  for (const c of cambios) {
    out.push(
      `-- update public.strength_exercises set ${c.campo} = '${escapar(c.viejo)}', updated_at = now()`,
    );
    out.push(`--   where code = '${c.code}' and ${c.campo} = '${escapar(c.nuevo)}';`);
  }
  out.push(`-- commit;`);
  out.push(``);

  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, out.join("\n"), "utf8");
  console.log(`Escrito ${SALIDA}`);
}

main();
