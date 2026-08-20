/**
 * ANTES DE ELEGIR EL EJE DE FILAS, MEDIRLO. Cero cambios en el motor.
 *
 * Su corrección del 2026-08-19: *«sigo sin entender por qué me salen dos
 * peldaños en la misma celda»*, y la decisión que la acompaña — *«Es la opción 1
 * pero en la columna, o sea hacia abajo, porque es más concentrado manteniendo
 * volumen»*. La fila deja de ser «tamaño de trozo» y pasa a ser DENSIDAD.
 *
 * Este barrido responde, sobre el catálogo entero y SIN tocar nada:
 *
 *   1. ¿Cuántos peldaños suyos se apilan hoy (misma forma Y misma dosis)?
 *   2. ¿Cuántos de esos apilamientos se DESHACEN si el descanso entra en el eje?
 *   3. ¿Cuántos se deshacen si una serie COMPUESTA deja de caer por su media?
 *   4. ¿Cuántos se deshacen con las dos cosas, y cuántos siguen apilados?
 *   5. ¿En cuántas celdas se puede LEER el descanso, y en cuántas no? Donde no
 *      se pueda, la respuesta es decirlo, no estimarlo.
 *
 * Las dos medidas salen de `measureHardness`, que ya las calcula: `density`
 * (trabajo / (trabajo + recuperación)) con su `densityReliable` —falso cuando el
 * trabajo va en metros y el descanso en segundos, que es media natación— y el
 * par `pieces` / `effectivePieces`, cuyo cociente vale 1 exacto en una serie
 * uniforme y más de 1 en cuanto los trozos son desiguales.
 *
 * SOLO LECTURA. Paginado (PostgREST corta en 1.000 filas sin avisar).
 */
import "dotenv/config";

import { createClient } from "@supabase/supabase-js";

import { estructuraDePeldano, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { measureHardness } from "@/lib/workouts/hardness";
import { sameContinuity, VOLUME_TOLERANCE, CONTINUITY_MATCH_RATIO } from "@/lib/workouts/cell-matrix";
import type { Database } from "@/lib/database.types";
import type { DisciplineCode } from "@/lib/workouts/parser";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function leerEspina(): Promise<Array<Record<string, never>>> {
  const PAGINA = 1000;
  const out: Array<Record<string, never>> = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select(
        "id, description, structure, variation_index, workout_blocks!inner(id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n))",
      )
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    out.push(...((data ?? []) as never as Array<Record<string, never>>));
    if (!data || data.length < PAGINA) break;
  }
  return out;
}

interface Medido {
  id: number;
  texto: string;
  volumen: number;
  continuidad: number;
  densidad: number;
  densidadFiable: boolean;
  trozos: number;
  trozosEfectivos: number;
  /** `pieces / effectivePieces`. 1 exacto = serie uniforme. */
  desigualdad: number;
}

/** ¿Misma dosis? La MISMA vara con la que la rejilla pinta una casilla (±3%). */
function mismaDosis(a: number, b: number): boolean {
  const escala = Math.max(a, b);
  return escala === 0 ? true : Math.abs(a - b) / escala <= VOLUME_TOLERANCE;
}

/** ¿Serie uniforme? Con trozos iguales `effectivePieces` vale `pieces` exacto. */
function esUniforme(m: Medido): boolean {
  return m.desigualdad <= 1 + 1e-6;
}

async function main() {
  const data = await leerEspina();

  const porCelda = new Map<string, Array<{ p: PeldanoDeCelda; disciplina: string; zona: string }>>();
  for (const r of data) {
    const wb = (r as never as { workout_blocks: Record<string, never> }).workout_blocks;
    const g = (k: string, f: string) => (wb[k] as never as Record<string, string>)[f];
    const disciplina = g("disciplines", "code");
    const zona = g("zones", "code");
    const clave = `${disciplina}|${zona}|${g("objectives", "code")}|${(wb as never as { athlete_levels: { n: number } }).athlete_levels.n}`;
    const p: PeldanoDeCelda = {
      id: (r as never as { id: number }).id,
      texto: ((r as never as { description: string | null }).description ?? "").trim(),
      structure: (r as never as { structure: unknown }).structure,
      indice: (r as never as { variation_index: number | null }).variation_index,
    };
    porCelda.set(clave, [...(porCelda.get(clave) ?? []), { p, disciplina, zona }]);
  }

  let apiladosHoy = 0;
  let gruposHoy = 0;
  let separaDensidad = 0;
  let separaCompuesta = 0;
  let separaLasDos = 0;
  let siguenApilados = 0;
  let celdasDensidadFiable = 0;
  let celdasDensidadNoFiable = 0;
  let celdasMixtas = 0;
  let peldanosCompuestos = 0;
  let peldanosMedidos = 0;
  let compuestosQueChocanConUniforme = 0;
  const ejemplos: string[] = [];
  /** Cuántas filas DISTINTAS salen de sus propios peldaños, con y sin descanso. */
  let anclasHoy = 0;
  let anclasConDensidad = 0;

  for (const [clave, grupo] of porCelda) {
    const medidos: Medido[] = [];
    for (const { p, disciplina, zona } of grupo) {
      const st = estructuraDePeldano(p, disciplina as DisciplineCode, zona);
      if (!st) continue;
      const h = measureHardness(st, { targetZone: zona });
      if (!h.measurable || h.zoneSeconds <= 0 || h.unit === null) continue;
      medidos.push({
        id: p.id,
        texto: p.texto,
        volumen: Math.round(h.zoneSeconds),
        continuidad: h.shapeContinuity,
        densidad: h.density,
        densidadFiable: h.densityReliable,
        trozos: h.pieces,
        trozosEfectivos: h.effectivePieces,
        desigualdad: h.effectivePieces > 0 ? h.pieces / h.effectivePieces : 1,
      });
    }
    if (medidos.length === 0) continue;
    peldanosMedidos += medidos.length;
    peldanosCompuestos += medidos.filter((m) => !esUniforme(m)).length;

    const fiables = medidos.filter((m) => m.densidadFiable).length;
    if (fiables === medidos.length) celdasDensidadFiable++;
    else if (fiables === 0) celdasDensidadNoFiable++;
    else celdasMixtas++;

    // Filas distintas que salen de SUS peldaños, con la vara de hoy y con la
    // nueva. Es la cifra que responde a «las filas salen de su propia escalera».
    const filasHoy: Medido[] = [];
    for (const m of [...medidos].sort((a, b) => a.continuidad - b.continuidad)) {
      if (!filasHoy.some((f) => sameContinuity(f.continuidad, m.continuidad))) filasHoy.push(m);
    }
    anclasHoy += filasHoy.length;
    const filasNuevas: Medido[] = [];
    for (const m of [...medidos].sort((a, b) => a.continuidad * a.densidad - b.continuidad * b.densidad)) {
      const coordenada = (x: Medido) => (x.densidadFiable ? x.continuidad * x.densidad : x.continuidad);
      if (
        !filasNuevas.some(
          (f) =>
            sameContinuity(coordenada(f), coordenada(m)) && esUniforme(f) === esUniforme(m),
        )
      ) {
        filasNuevas.push(m);
      }
    }
    anclasConDensidad += filasNuevas.length;

    // Los APILAMIENTOS de hoy: misma forma (±15% de continuidad) y misma dosis.
    const visto = new Set<number>();
    for (let i = 0; i < medidos.length; i++) {
      const a = medidos[i]!;
      if (visto.has(a.id)) continue;
      const juntos = medidos.filter(
        (b) => sameContinuity(a.continuidad, b.continuidad) && mismaDosis(a.volumen, b.volumen),
      );
      if (juntos.length < 2) continue;
      for (const j of juntos) visto.add(j.id);
      gruposHoy++;
      apiladosHoy += juntos.length;

      // ¿Se deshace el montón con cada arreglo?
      const conDensidad = new Set(
        juntos.map((m) =>
          m.densidadFiable ? Math.round(m.continuidad * m.densidad * 1e4) : -1,
        ),
      );
      // Separan de verdad = las coordenadas nuevas ya no caen en la misma banda.
      const separaPorDensidad = juntos.some((x) =>
        juntos.some(
          (y) =>
            x.id !== y.id &&
            x.densidadFiable &&
            y.densidadFiable &&
            !sameContinuity(x.continuidad * x.densidad, y.continuidad * y.densidad),
        ),
      );
      void conDensidad;
      const separaPorForma = juntos.some((x) => juntos.some((y) => x.id !== y.id && esUniforme(x) !== esUniforme(y)));
      if (separaPorForma) {
        compuestosQueChocanConUniforme += juntos.filter((m) => !esUniforme(m)).length;
      }

      if (separaPorDensidad && separaPorForma) separaLasDos++;
      else if (separaPorDensidad) separaDensidad++;
      else if (separaPorForma) separaCompuesta++;
      else {
        siguenApilados++;
        if (ejemplos.length < 12) {
          ejemplos.push(
            `${clave}  (${juntos.length})  ` +
              juntos.map((m) => `«${m.texto}»`).join(" · ") +
              `  [dens ${juntos.map((m) => (m.densidadFiable ? m.densidad.toFixed(3) : "?")).join("/")}]`,
          );
        }
      }
    }
  }

  const pct = (x: number, d: number) => (d === 0 ? "—" : `${((100 * x) / d).toFixed(1)}%`);

  console.log(`\n${"=".repeat(72)}`);
  console.log("EL EJE DE FILAS, MEDIDO ANTES DE TOCARLO");
  console.log("=".repeat(72));
  console.log(`Celdas con peldaños medibles: ${porCelda.size}`);
  console.log(`Peldaños suyos medidos:       ${peldanosMedidos}`);
  console.log(`  · con trozos DESIGUALES (compuestos): ${peldanosCompuestos} (${pct(peldanosCompuestos, peldanosMedidos)})`);

  console.log(`\n¿SE PUEDE LEER EL DESCANSO? (density fiable = trabajo y descanso en la misma unidad)`);
  console.log(`  celdas donde SÍ en todos:   ${celdasDensidadFiable}`);
  console.log(`  celdas donde NO en ninguno: ${celdasDensidadNoFiable}`);
  console.log(`  celdas mixtas:              ${celdasMixtas}`);

  console.log(`\nAPILAMIENTOS (misma forma ±${CONTINUITY_MATCH_RATIO * 100}% y misma dosis ±${VOLUME_TOLERANCE * 100}%)`);
  console.log(`  montones:            ${gruposHoy}`);
  console.log(`  peldaños apilados:   ${apiladosHoy}`);
  console.log(`  · los deshace SOLO el descanso:   ${separaDensidad}  (${pct(separaDensidad, gruposHoy)})`);
  console.log(`  · los deshace SOLO la compuesta:  ${separaCompuesta}  (${pct(separaCompuesta, gruposHoy)})`);
  console.log(`  · los deshacen LAS DOS:           ${separaLasDos}  (${pct(separaLasDos, gruposHoy)})`);
  console.log(`  · SIGUEN apilados:                ${siguenApilados}  (${pct(siguenApilados, gruposHoy)})`);
  console.log(`  peldaños compuestos que chocan con una uniforme: ${compuestosQueChocanConUniforme}`);

  console.log(`\nFILAS QUE SALEN DE SUS PROPIOS PELDAÑOS`);
  console.log(`  con la vara de hoy (solo tamaño de trozo): ${anclasHoy}`);
  console.log(`  con densidad + forma:                      ${anclasConDensidad}`);

  console.log(`\nLOS QUE SEGUIRÍAN APILADOS (hasta 12)`);
  for (const e of ejemplos) console.log(`  ${e}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
