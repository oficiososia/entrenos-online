/**
 * GUARDIA DE LA CUOTA DE IA (auditoría de seguridad ronda 2, R2-M2).
 *
 * Toda ENTRADA (un `route.ts` de `app/` o un fichero `"use server"` de `app/`
 * o `lib/`) que, siguiendo sus imports (estáticos y `import()`), llegue a un
 * módulo que llama al modelo (`generateObject`, `generateText`, `streamText`,
 * `embed*`, `transcribe`, `messages.create`…) tiene que pasar por la cuota de
 * `lib/ai/cuota.ts` de una de estas tres formas:
 *   1. la llama ella misma (`await comprobarCuotaIA(`, `await
 *      respuestaSiCuotaAgotada(` o `await errorSiCuotaAgotada(`);
 *   2. la llama un módulo por el que pasa y que está en `CUBIERTA_MAS_ABAJO`
 *      (el relleno de la foto la mira por generación; el informe de carrera,
 *      en `generarVersion`);
 *   3. está en `EXCEPCIONES`, con su porqué.
 * Si una entrada nueva llega al modelo sin nada de eso, este test falla. Si una
 * excepción deja de hacer falta (ya no llega al modelo, o ya mira la cuota),
 * también: la lista no se pudre.
 *
 * Ojo: la cuota de las entradas de la ronda 2 (las de `errorSiCuotaAgotada` y
 * las de `CUBIERTA_MAS_ABAJO`) solo corta con la bandera `AI_CUOTA_TODAS`
 * encendida (`cuotaEnTodasLasEntradas`). El test vigila el CABLEADO, no la
 * bandera: así, el día que se encienda, no falta ninguna.
 *
 * Es un análisis de imports, no de llamadas: se pasa de largo por una arista
 * que solo trae helpers deterministas de un módulo que también llama al modelo.
 * Esas aristas van en `ARISTAS_SIN_MODELO`, con lo que importan.
 */
import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "..", "..");

/** Llamadas al modelo de los SDK (`ai`, `@ai-sdk/*`, `@anthropic-ai/sdk`). */
const LLAMA_AL_MODELO =
  /\b(generateObject|generateText|streamText|streamObject|embedMany|embed|experimental_transcribe|transcribe)\s*\(|\.messages\.(create|stream)\s*\(/;
const LLAMA_A_LA_CUOTA = /\bawait\s+(comprobarCuotaIA|respuestaSiCuotaAgotada|errorSiCuotaAgotada)\s*\(/;

/**
 * Aristas `importador → importado` que NO llevan al modelo: el importador solo
 * trae funciones deterministas del importado.
 */
const ARISTAS_SIN_MODELO: ReadonlyArray<readonly [string, string, string]> = [
  [
    "lib/ai/swim/main-patterns.ts",
    "lib/ai/swim-generator.ts",
    "solo normalizeNotation, roundSwimDistancesToPool, capContinuousUmbral, isHighIntensityZone, defaultVolumeForLevel y topeContinuoDeNado: guardas de notación y volumen, sin modelo",
  ],
];

/** Entrada → módulo de su camino que mira la cuota por ella. */
const CUBIERTA_MAS_ABAJO: Readonly<Record<string, string>> = {
  // El relleno de la foto (PATH B): una generación por casilla que falte, así
  // que la cuota se mira ANTES DE CADA generación (`conCuotaDeIA`).
  "app/(app)/periodization/[id]/foto-actions.ts": "lib/periodization/generate-on-miss-production.ts",
  "app/(app)/periodization/[id]/dial-actions.ts": "lib/periodization/generate-on-miss-production.ts",
  "app/(app)/periodization/[id]/mesocycle-mode-actions.ts": "lib/periodization/generate-on-miss-production.ts",
  "app/(app)/periodization/[id]/period-objective-actions.ts": "lib/periodization/generate-on-miss-production.ts",
  "app/(app)/periodization/[id]/materializacion-actions.ts": "lib/periodization/generate-on-miss-production.ts",
  // El informe de carrera: `generarVersion` mira la cuota del entrenador
  // (`dep.cuotaDeIaAgotada`) además del tope del día por informe; agotada,
  // la versión sale por reglas.
  "app/(app)/competiciones/actions.ts": "lib/preparacion-carrera/motor/servidor.ts",
};

/** Entradas que llegan al modelo SIN la cuota del entrenador, y por qué. */
const EXCEPCIONES: Readonly<Record<string, string>> = {
  "app/api/mcp/route.ts":
    "Bearer del dueño (MCP_API_TOKEN) comparado en tiempo constante y coach fijado por entorno: no es una sesión de entrenador, el cliente no tiene usuario y la cuota es para el entrenador de la app.",
  "app/api/cron/preparar-carrera/route.ts":
    "cron con CRON_SECRET, sin sesión de entrenador; cada informe lleva su tope persistente de versiones con IA por día (redactorConTope, R2-B4).",
  "app/api/preparar-carrera/al-recibir/route.ts":
    "formulario público sin sesión (hoy apagado: formularios_publicos.activo = false); tope por informe y día. Antes de encenderlo: regla S-18 del WAF (R2-B4).",
  "app/(app)/competiciones/[id]/guia/route.ts":
    "solo lee (estructuraDe, revisionDe) de motor/servidor.ts para pintar la guía; no genera.",
  "app/(app)/competiciones/prevision-actions.ts":
    "la previsión aprueba, revisa o descarta con lo ya redactado (prevision/servidor.ts no usa dep.redactor); no genera.",
  "app/api/cron/prevision-carrera/route.ts":
    "solo lee lo entregado (leerProductosDelInforme) de motor/servidor.ts; no genera.",
};

/* -------------------------------------------------------------------------- */

function sinComentarios(src: string): string {
  let out = "";
  let i = 0;
  let cadena: string | null = null;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (cadena) {
      out += c;
      if (c === "\\") {
        out += d ?? "";
        i += 2;
        continue;
      }
      if (c === cadena) cadena = null;
      i++;
      continue;
    }
    if (c === "/" && d === "*") {
      const fin = src.indexOf("*/", i + 2);
      i = fin < 0 ? src.length : fin + 2;
      continue;
    }
    if (c === "/" && d === "/") {
      const fin = src.indexOf("\n", i + 2);
      i = fin < 0 ? src.length : fin;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") cadena = c;
    out += c;
    i++;
  }
  return out;
}

function ficheros(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...ficheros(p));
    else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

const rel = (p: string) => path.relative(RAIZ, p).split(path.sep).join("/");

function cargarGrafo() {
  const fuentes = new Map<string, string>();
  for (const d of ["app", "lib", "components"]) {
    for (const f of ficheros(path.join(RAIZ, d))) fuentes.set(rel(f), sinComentarios(fs.readFileSync(f, "utf8")));
  }
  const resolver = (desde: string, spec: string): string | null => {
    let base: string;
    if (spec.startsWith("@/")) base = spec.slice(2);
    else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(desde), spec));
    else return null;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) if (fuentes.has(c)) return c;
    return null;
  };
  const cortadas = new Set(ARISTAS_SIN_MODELO.map(([a, b]) => `${a}→${b}`));
  const deps = new Map<string, Set<string>>();
  for (const [f, s] of fuentes) {
    const out = new Set<string>();
    // `import type` / `export type` no cargan nada en ejecución.
    for (const m of s.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/g)) {
      if (m[1]) continue;
      const r = resolver(f, m[2]);
      if (r && !cortadas.has(`${f}→${r}`)) out.add(r);
    }
    for (const m of s.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) {
      const r = resolver(f, m[1]);
      if (r && !cortadas.has(`${f}→${r}`)) out.add(r);
    }
    deps.set(f, out);
  }
  const conModelo = new Set([...fuentes].filter(([, s]) => LLAMA_AL_MODELO.test(s)).map(([f]) => f));
  const entradas = [...fuentes]
    .filter(([f, s]) => (f.startsWith("app/") && /\/route\.ts$/.test(f)) || /^\s*["']use server["']/.test(s))
    .map(([f]) => f);
  /** Todo lo que alcanza `f` (incluido él). */
  const alcance = (f: string): Set<string> => {
    const vistos = new Set([f]);
    const cola = [f];
    while (cola.length) {
      for (const d of deps.get(cola.shift()!) ?? []) {
        if (vistos.has(d)) continue;
        vistos.add(d);
        cola.push(d);
      }
    }
    return vistos;
  };
  return { fuentes, conModelo, entradas, alcance };
}

const grafo = cargarGrafo();
const llegaAlModelo = grafo.entradas.filter((e) => [...grafo.alcance(e)].some((f) => grafo.conModelo.has(f)));
const miraLaCuota = (f: string) => LLAMA_A_LA_CUOTA.test(grafo.fuentes.get(f) ?? "");

describe("guardia: toda entrada que llega al modelo pasa por la cuota de IA", () => {
  it("encuentra entradas y módulos con modelo (el análisis no está ciego)", () => {
    expect(grafo.conModelo.has("lib/ai/generate-object-guarded.ts")).toBe(true);
    expect(llegaAlModelo).toContain("app/api/chat/route.ts");
    expect(llegaAlModelo.length).toBeGreaterThan(15);
  });

  it("ninguna entrada sin cuota fuera de las excepciones", () => {
    const sinCuota = llegaAlModelo.filter((e) => {
      if (miraLaCuota(e)) return false;
      const abajo = CUBIERTA_MAS_ABAJO[e];
      if (abajo && grafo.alcance(e).has(abajo) && miraLaCuota(abajo)) return false;
      return !(e in EXCEPCIONES);
    });
    expect(sinCuota).toEqual([]);
  });

  it("las listas no se pudren: cada excepción y cada cobertura sigue haciendo falta", () => {
    const sobran = [...Object.keys(EXCEPCIONES), ...Object.keys(CUBIERTA_MAS_ABAJO)].filter(
      (e) => !llegaAlModelo.includes(e) || miraLaCuota(e),
    );
    expect(sobran).toEqual([]);
    for (const [a, b] of ARISTAS_SIN_MODELO) {
      expect(grafo.fuentes.has(a) && grafo.fuentes.has(b), `${a} → ${b}`).toBe(true);
    }
  });

  it("un comentario no cuenta como llamada a la cuota", () => {
    expect(LLAMA_A_LA_CUOTA.test(sinComentarios("// await comprobarCuotaIA(sb, id)\n/* await errorSiCuotaAgotada(sb, id) */"))).toBe(false);
    expect(LLAMA_A_LA_CUOTA.test(sinComentarios("const e = await errorSiCuotaAgotada(sb, user.id);"))).toBe(true);
  });
});
