/**
 * _dureza-semantica.ts — ¿CUÁNTO DEL PROBLEMA YA ESTÁ PARCHEADO? Solo lectura.
 *
 * `select-rung-by-semantics.ts` ya desvía a paso-por-ÍNDICE las celdas cuyo eje
 * real es el VOLUMEN (`progression_semantics.volumen_zona = 'creciente'`),
 * porque ahí la dureza es ciega por construcción. Se mide cuántas celdas están
 * cubiertas por ese desvío y cuántas siguen eligiendo por dureza.
 */
import { cliente, pct } from "./_dureza-datos";

async function main() {
  const supa = cliente();
  const filas: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa
      .from("workout_blocks")
      .select("id, progression_semantics, progression_mechanic, hardness_span, family_id, level_id, discipline_id, zone_id, objective_id")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    filas.push(...(page as Array<Record<string, unknown>>));
    if (page.length < 1000) break;
  }
  const n = filas.length;
  console.log(`# workout_blocks: ${n} filas (paginado)\n`);

  const conSem = filas.filter((b) => b.progression_semantics != null);
  console.log(`## progression_semantics`);
  console.log(`  · con valor: ${conSem.length} (${pct(conSem.length, n)}) · sin valor: ${n - conSem.length}`);

  const cuenta = (campo: string) => {
    const m = new Map<string, number>();
    for (const b of conSem) {
      const s = b.progression_semantics as Record<string, unknown>;
      const v = String(s?.[campo] ?? "(ausente)");
      m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  for (const campo of ["volumen_zona", "direccion", "confianza"]) {
    console.log(`  · ${campo}: ${cuenta(campo).map(([k, v]) => `${k}=${v}`).join(" · ")}`);
  }

  // ¿Qué política le tocaría a cada bloque? (orden de precedencia del módulo)
  let fallbackDureza = 0;
  let porIndiceVolumen = 0;
  let rotacion = 0;
  let rampaDureza = 0;
  for (const b of filas) {
    const s = b.progression_semantics as Record<string, unknown> | null;
    if (!s || s.confianza === "baja") {
      fallbackDureza++;
      continue;
    }
    if (s.volumen_zona === "creciente") {
      porIndiceVolumen++;
      continue;
    }
    if (s.direccion === "rotacion") {
      rotacion++;
      continue;
    }
    rampaDureza++;
  }
  console.log(`\n## Política que le tocaría a cada bloque (precedencia de select-rung-by-semantics)`);
  console.log(`  · 0 · fallback a RAMPA DE DUREZA (sin semántica o confianza baja): ${fallbackDureza} (${pct(fallbackDureza, n)})`);
  console.log(`  · 1 · paso por ÍNDICE porque el eje es el VOLUMEN: ${porIndiceVolumen} (${pct(porIndiceVolumen, n)})`);
  console.log(`  · 2 · política de VARIEDAD (rotación): ${rotacion} (${pct(rotacion, n)})`);
  console.log(`  · 3 · RAMPA DE DUREZA declarada (hacia_continuo): ${rampaDureza} (${pct(rampaDureza, n)})`);
  console.log(`  → eligen por DUREZA hoy: ${fallbackDureza + rampaDureza} bloques (${pct(fallbackDureza + rampaDureza, n)})`);

  console.log(`\n## progression_mechanic`);
  const mm = new Map<string, number>();
  for (const b of filas) mm.set(String(b.progression_mechanic ?? "(null)"), (mm.get(String(b.progression_mechanic ?? "(null)")) ?? 0) + 1);
  console.log("  " + [...mm].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(" · "));

  console.log(`\n## hardness_span`);
  const spans = filas.map((b) => b.hardness_span as number | null).filter((x): x is number => x != null);
  console.log(`  · con valor: ${spans.length} (${pct(spans.length, n)})`);
  console.log(`  · <= 0 (plana o invertida): ${spans.filter((x) => x <= 0).length} · < 0: ${spans.filter((x) => x < 0).length}`);
  console.log(`  · <= 0,02 (umbral de "plana" del motor): ${spans.filter((x) => x <= 0.02).length}`);

  const fams = new Set(filas.map((b) => b.family_id).filter(Boolean));
  console.log(`\n## Familias distintas referenciadas por los bloques: ${fams.size} · bloques SIN family_id: ${filas.filter((b) => !b.family_id).length}`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
