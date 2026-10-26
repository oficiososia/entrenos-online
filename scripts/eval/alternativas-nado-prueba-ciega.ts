/**
 * alternativas-nado-prueba-ciega.ts — LA PRUEBA CIEGA de «Alternativas» de
 * natación (juicio del coordinador, 26-oct-2026: «mide con la prueba ciega
 * 19→26-oct, no solo con el juez»). Para cada nado del 19-oct (los del grupo
 * Adarraga y el lunes de Alejandro) propone lo que propone la app —su
 * repertorio HASTA el 19-oct (gratis) y una de swim-pro en su notación (de
 * pago)— y lo compara con lo que él escribió el 26-oct: bloques, trozo más
 * largo, reparto dentro de la repetición, sus piezas, metros y material.
 *
 * Solo LEE (corpus, biblioteca) con la service role, sin tocar nada suyo; lo
 * único que escribe es la fila de coste de cada llamada de IA en `ai_usage`.
 *
 * Uso: npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/alternativas-nado-prueba-ciega.ts <carpeta-de-salida> [--sin-ia]
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { contextoDeCelda } from "@/lib/library/derivar-nivel";
import { leerCeldaDerivable } from "@/lib/library/derivar/celda-queries";
import { pesosDeNivel } from "@/lib/library/derivar/diez-niveles";
import { funcionDelNado, piezasDe, TOLERANCIA_POR_NIVEL, zonaMasAltaEscrita } from "@/lib/grupos/alternativas-del-hueco";
import { ejemplosDeSuFuncion, escribirYComprobar } from "@/lib/grupos/alternativas-del-hueco-queries";
import { formasNuevas } from "@/lib/grupos/forma-nueva";
import { repertorioDelGrupo } from "@/lib/grupos/forma-nueva-queries";
import {
  aSusMetros,
  descansosEnLaZona,
  formasConSuDensidad,
  medirEnSuNotacion,
  metrosEnLaZona,
  mismaFuncionEnSuNotacion,
  nadoPorNivel,
  palabrasFueraDeSuGlosario,
  zonaDeTrabajoVecina,
} from "@/lib/grupos/nado-en-su-notacion";
import { repartoQueNoCuadra } from "@/lib/workouts/bloques-en-su-notacion";
import { leerTecnicasDelGrupo } from "@/lib/grupos/tecnica-por-atleta-queries";
import type { SupabaseLike } from "@/lib/grupos/plan-del-grupo-queries";

const GRUPO_ADARRAGA = "660892d4-16d1-48dd-af1a-000258b2b284";
const HASTA = "2026-10-19";
const NIVEL_DEL_GRUPO = 7;
const NIVELES = [3, 6, 8] as const;

interface Caso {
  dia: string;
  original: string;
  metros: number;
  /** Su nado de ese día la semana siguiente (la respuesta), si lo hay. */
  suyo26?: string;
  metros26?: number;
}

const CASOS: Caso[] = [
  {
    dia: "Lunes",
    original: `2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 600/20" TUBO pa`,
    metros: 2800,
    suyo26: `6x100/10" AL Z1\n3x200/20". 100X-100C3C5\n8x75/10" 25 Pn estilos - 50 Z1\n6x100/15" 50PROG 1-3 / 50Z1\n200 Z1`,
    metros26: 3200,
  },
  {
    dia: "Miércoles",
    original: `6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2) 8x100/10" br pa tubo (25 REM-25Z1) 8x50/10" PROG 1-3 (Z1-Z2)`,
    metros: 3000,
    suyo26: `4x150/15" 50Z1-25BZ\n8x50/10" 25PMD-25prog\n4x150/15" AL VML\n8x25/10" Prog 1-4\n4x150/15" 25 sensaciones - 25 Z1\n8x50/10" 25X-25Z1`,
    metros26: 2800,
  },
  {
    dia: "Jueves",
    original: `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x300/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 8x50/10" PROG 1-3 2x300/10 MAT CRUZ`,
    metros: 2800,
    suyo26: `2x200/20" pa tubo\n2x\n4x25/20" AL OND SUB\n2x100/10" VML\n200/20" resp c3/c5\n6x50/10" 1Z1-1PROGZ3\n-----\n12x75/10" Z2\n-----\n200Z1`,
    metros26: 3100,
  },
  {
    dia: "Viernes",
    original: `4x150/10" pa AL Z1 2x 8x75/10" 25Z1-25PN ESP-25Z1 8x25/10" PROG 1-4 -------- 2x 8x25/30" SUB OND 200z1 respc3/c5`,
    metros: 3000,
    suyo26: `2x400/20" 100Z1-100 (puños-ok-manos-prog)-100Z1-100RESC C3-C5.\n2x200/15" AL 75Z1-25PROG\n2x100/15" 5CL PROOG - 5CLZ1\n-----\n3x\n4x25/15"Z8\n2x100/10" BR\n4x25/10" PN pos.\n200 TUBO pa\n-----\n200Z1`,
    metros26: 3400,
  },
];

/** El nado Z3 de la cuenta de prueba (el único con formas gratuitas). */
const Z3: Caso = { dia: "Z3 (4-nov, cuenta de prueba)", original: `Nado 2.500 m: 10x100 Z3 r20"`, metros: 2500 };

/** Trozos con reparto dentro de la repetición: «25PMD-25prog», «1-Z1 1-M», «50Z1-25BZ». */
function repartos(texto: string): number {
  return [...texto.matchAll(/\b\d+\s*[A-Za-zÁ-ú]*\s*-\s*\d+/g)].length;
}

function medida(texto: string, zona: string) {
  const m = medirEnSuNotacion(texto, zona);
  return {
    metros: m.metros,
    bloques: m.bloques,
    trozoMaximo: m.trozoMaximo,
    repartos: repartos(texto),
    material: m.metrosConMaterial,
    palas: m.metrosConPalas,
    piezas: piezasDe(texto),
    sinMedir: m.sinMedir.length,
    fueraDelGlosario: palabrasFueraDeSuGlosario(texto),
    repartoQueNoCuadra: repartoQueNoCuadra(texto),
    enZona: zona === "Z1" ? null : { metros: metrosEnLaZona(texto, zona), descansos: descansosEnLaZona(texto, zona) },
  };
}

function jaccard(a: readonly string[], b: readonly string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  const i = [...A].filter((x) => B.has(x)).length;
  const u = new Set([...A, ...B]).size;
  return u === 0 ? 1 : i / u;
}

async function main() {
  const salida = process.argv[2];
  if (!salida) throw new Error("Falta la carpeta de salida");
  const sinIa = process.argv.includes("--sin-ia");
  // `--solo=<día>`: solo ese caso, en su propio fichero (para no repetir lo ya pagado).
  const solo = process.argv.find((a) => a.startsWith("--solo="))?.slice("--solo=".length) ?? null;
  // `--ia=<día>`: swim-pro solo en ese caso (lo demás, gratis).
  const iaSolo = process.argv.find((a) => a.startsWith("--ia="))?.slice("--ia=".length) ?? null;
  mkdirSync(salida, { recursive: true });
  const sb = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const repertorio = await repertorioDelGrupo(sb as unknown as SupabaseLike, GRUPO_ADARRAGA, new Set(["natacion"]), HASTA);
  const tecnicas = await leerTecnicasDelGrupo(sb as unknown as SupabaseLike, { grupoId: GRUPO_ADARRAGA, athleteIds: [] });
  const pesosDe = async (zona: string) => {
    const c = await leerCeldaDerivable(sb, { discipline_code: "natacion", zone_code: zona, objective_code: "desarrollo_activar" });
    return c.ok ? pesosDeNivel(contextoDeCelda(c.data), "m") : new Map<number, number>();
  };
  const pesos = { Z1: await pesosDe("Z1"), Z3: await pesosDe("Z3") } as Record<string, Map<number, number>>;
  // Lo mismo que la app (`nadoPorNivel`): null = ese nivel no la recibe (no cabe sin romper un ciclo).
  const porNivel = (texto: string, zona: string) => {
    const p = pesos[zona]!;
    const todos = nadoPorNivel(texto, { nivel: NIVEL_DEL_GRUPO, pesos: p, zona, tolerancia: TOLERANCIA_POR_NIVEL });
    return Object.fromEntries(
      NIVELES.map((n) => {
        const t = todos.find((x) => x.nivel === n)?.texto ?? null;
        const f = (p.get(n) ?? 1) / (p.get(NIVEL_DEL_GRUPO) ?? 1);
        return [n, { texto: t, metros: t ? medirEnSuNotacion(t, zona).metros : null, factor: Number(f.toFixed(3)) }];
      }),
    );
  };

  const resultados: unknown[] = [];
  for (const caso of [...CASOS, Z3].filter((c) => !solo || c.dia.startsWith(solo))) {
    const funcion = funcionDelNado(caso.original, null, caso.metros)!;
    const gratis = formasNuevas({ actual: { texto: caso.original, disciplina: "natacion", distanciaM: caso.metros }, repertorio })
      .filter((x) => mismaFuncionEnSuNotacion(x.texto, funcion))
      .filter((x) => funcion.zona !== "Z1" || (zonaMasAltaEscrita(x.texto) ?? "Z1") === "Z1")
      .flatMap((x) => {
        const a = aSusMetros(x.texto, caso.metros);
        return a.dentro ? [{ ...x, texto: a.texto }] : [];
      })
      .map((x) => ({ origen: "repertorio", texto: x.texto, medida: medida(x.texto, funcion.zona), niveles: porNivel(x.texto, funcion.zona) }))
      // Lo suyo fuera de su glosario, al final (como en la app).
      .sort((a, b) => Number(a.medida.fueraDelGlosario.length > 0) - Number(b.medida.fueraDelGlosario.length > 0));
    const formas =
      funcion.zona === "Z1"
        ? []
        : formasConSuDensidad({
            funcion,
            nivel: NIVEL_DEL_GRUPO,
            objetivo: "desarrollo_activar",
            original: caso.original,
            evitar: [caso.original],
            sesionEntera: true,
            semilla: 1,
            suyos: repertorio.filter((x) => x.disciplina === "natacion" && x.funcion.zona === funcion.zona).map((x) => x.texto),
            vecinos: repertorio.filter((x) => x.disciplina === "natacion" && x.funcion.zona === zonaDeTrabajoVecina(funcion.zona)).map((x) => x.texto),
          }).map((f) => ({
            origen: "forma",
            texto: f.texto,
            medida: medida(f.texto, funcion.zona),
            niveles: porNivel(f.texto, funcion.zona),
          }));
    const ejemplos = ejemplosDeSuFuncion({ texto: caso.original, funcion, repertorio }).filter((e) => !CASOS.some((c) => c.suyo26 === e));
    let ia: unknown = null;
    if (!sinIa && (!iaSolo || caso.dia.startsWith(iaSolo))) {
      // El foco técnico de Adarraga (el hilo); el Z3 es de la cuenta de prueba, sin foco.
      const foco = caso === Z3 ? [] : (tecnicas.delGrupoEn(HASTA)?.carencias ?? []);
      const r = await escribirYComprobar(sb, { funcion: { zona: funcion.zona, metros: caso.metros }, nivel: NIVEL_DEL_GRUPO, original: caso.original, ejemplos, evitar: [], foco });
      ia = r.ok
        ? { ok: true, texto: r.data.texto, objetivo: r.data.objetivo, costeUsd: r.data.costeUsd, intentos: r.data.intentos, rechazos: r.data.rechazos, medida: medida(r.data.texto, funcion.zona), niveles: porNivel(r.data.texto, funcion.zona) }
        : { ok: false, error: r.error };
    }
    const suyo = caso.suyo26 ? medida(caso.suyo26, funcion.zona) : null;
    const piezasIa = ia && (ia as { ok: boolean }).ok ? (ia as { medida: { piezas: string[] } }).medida.piezas : [];
    resultados.push({
      dia: caso.dia,
      original: caso.original,
      funcion,
      medidaOriginal: medida(caso.original, funcion.zona),
      ejemplos: ejemplos.length,
      gratis,
      formas,
      ia,
      suyo26: caso.suyo26 ? { texto: caso.suyo26, metros: caso.metros26, medida: suyo } : null,
      parecido: suyo
        ? {
            piezasIaVsSuyo26: Number(jaccard(piezasIa, suyo.piezas).toFixed(2)),
            piezasOriginalVsSuyo26: Number(jaccard(piezasDe(caso.original), suyo.piezas).toFixed(2)),
          }
        : null,
    });
    console.log("·", caso.dia, "gratis", gratis.length, "formas", formas.length, "ia", ia ? ((ia as { ok: boolean }).ok ? "ok" : "rechazada") : "—");
  }
  const fichero = solo ? `prueba-ciega-${solo}.json` : "prueba-ciega.json";
  writeFileSync(path.join(salida, fichero), JSON.stringify({ hasta: HASTA, repertorio: repertorio.length, resultados }, null, 2));
  console.log("escrito", path.join(salida, fichero), "· repertorio", repertorio.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
