// @vitest-environment node
/**
 * LAS FRONTERAS DE LOS SEGMENTOS EN LA APP DEL ENTRENADOR, comprobadas sobre
 * el código (`docs/specs/mis-rutas/MIS-SEGMENTOS.md` §2.3 y §6; su gemelo en
 * Nexo es `entrenos-atleta/lib/segmentos/fronteras.test.ts`):
 *
 *   · NADA DE ESTO VA AL GRUPO: ningún fichero del grupo (social, chat y sus
 *     pantallas) nombra las tablas de segmentos ni importa su código;
 *   · MEDIR LO PASADO, NO RECOMENDAR LO FUTURO: `lib/segmentos/` y sus
 *     pantallas no importan nada de lo que elige, planifica o adapta un
 *     entreno (`lib/planning/`, `lib/periodization/`, `lib/workouts/`,
 *     `lib/library/`, `lib/ai/`), y la planificación no importa
 *     `lib/segmentos/`. Casar un segmento con un entreno queda fuera hasta una
 *     revisión legal;
 *   · LAS PANTALLAS SOLO LEEN: las páginas y los componentes no importan el
 *     detector ni la búsqueda; medir es cosa de las actions y de la traída;
 *   · NO NACIÓ UN SEGUNDO MODELO: ni `tramo_pasos` ni `lib/tramos`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../..");

function ficheros(carpeta: string): string[] {
  const dir = path.join(RAIZ, carpeta);
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) out.push(...ficheros(path.join(carpeta, nombre)));
    else if (/\.(ts|tsx)$/.test(nombre)) out.push(path.join(carpeta, nombre));
  }
  return out;
}

const leer = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const esTest = (f: string) => /\.test\.tsx?$/.test(f);
/** Lo que un fichero importa (`from "…"` e `import("…")`). */
const importa = (texto: string): string[] => [...texto.matchAll(/(?:from\s+|import\(\s*)["']([^"']+)["']/g)].map((m) => m[1]);

const PANTALLAS = ["components/segmentos", "app/(app)/athletes/segmentos", "app/(app)/athletes/[id]/segmentos"];

describe("nada de los segmentos va al grupo", () => {
  const DEL_GRUPO = ["lib/grupo-social", "lib/grupo-chat", "components/grupos/chat", "components/grupos/comunidad"];
  it("ningún fichero del grupo nombra sus tablas ni importa su código", () => {
    const todos = DEL_GRUPO.flatMap(ficheros);
    expect(todos.length).toBeGreaterThan(20);
    const culpables = todos.filter((f) => /segmento_pasos|["'`]segmentos["'`]|lib\/segmentos|components\/segmentos/.test(leer(f)));
    expect(culpables).toEqual([]);
  });
});

describe("medir lo pasado, no recomendar lo futuro", () => {
  const PROHIBIDO = [/^@\/lib\/planning\//, /^@\/lib\/periodization\//, /^@\/lib\/workouts\//, /^@\/lib\/library\//, /^@\/lib\/ai\//];
  it("`lib/segmentos/`, `lib/rutas/` y sus pantallas no importan nada de lo que planifica o adapta un entreno", () => {
    const todos = [...ficheros("lib/segmentos"), ...ficheros("lib/rutas"), ...PANTALLAS.flatMap(ficheros)];
    expect(todos.length).toBeGreaterThan(20);
    const culpables = todos.flatMap((f) => importa(leer(f)).filter((i) => PROHIBIDO.some((p) => p.test(i))).map((i) => `${f} → ${i}`));
    expect(culpables).toEqual([]);
  });

  it("la planificación, la biblioteca y la IA no importan `lib/segmentos/`", () => {
    const todos = ["lib/planning", "lib/periodization", "lib/library", "lib/ai", "lib/workouts"].flatMap(ficheros);
    expect(todos.length).toBeGreaterThan(100);
    const culpables = todos.filter((f) => importa(leer(f)).some((i) => /lib\/segmentos|components\/segmentos/.test(i)));
    expect(culpables).toEqual([]);
  });
});

describe("las pantallas solo leen", () => {
  it("ninguna página ni componente importa el detector, la búsqueda, la medición ni la escritura", () => {
    const pantallas = PANTALLAS.flatMap(ficheros).filter((f) => !esTest(f) && !f.endsWith("actions.ts"));
    expect(pantallas.length).toBeGreaterThan(8);
    const MIDEN = [/lib\/segmentos\/detectar$/, /lib\/segmentos\/historico$/, /lib\/segmentos\/al-llegar$/, /lib\/segmentos\/sin-sesion$/, /lib\/segmentos\/del-entrenador-escritura$/];
    const culpables = pantallas.flatMap((f) => importa(leer(f)).filter((i) => MIDEN.some((p) => p.test(i))).map((i) => `${f} → ${i}`));
    expect(culpables).toEqual([]);
  });

  it("la lectura no escribe: `del-entrenador-queries.ts` no tiene ni un insert, update, delete, upsert ni rpc", () => {
    expect(leer("lib/segmentos/del-entrenador-queries.ts")).not.toMatch(/\.(insert|update|delete|upsert|rpc)\(/);
  });
});

describe("un solo modelo", () => {
  it("no hay tabla `tramo_pasos` ni carpeta `lib/tramos` en el código", () => {
    expect(existsSync(path.join(RAIZ, "lib/tramos"))).toBe(false);
    const todos = [...ficheros("lib"), ...ficheros("app"), ...ficheros("components")].filter((f) => !f.endsWith(path.join("segmentos", "fronteras.test.ts")));
    const culpables = todos.filter((f) => /tramo_pasos|lib\/tramos/.test(leer(f)));
    expect(culpables).toEqual([]);
  });
});
