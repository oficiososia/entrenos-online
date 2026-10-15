import { describe, expect, it } from "vitest";
import { asSchema } from "ai";
import { z } from "zod";

import {
  MARCA_ATLETA,
  RESUMEN_GUARDAS,
  TOPE_DESCRIPCION_EN_PROMPT,
  anonimizar,
  construirPromptDeTemporada,
  estimarCosteDeResumen,
  leerResumenGuardado,
  lunesDeLaTemporada,
  numeroDeAfirmaciones,
  palabrasDelRoster,
  resumenLlmSchema,
  sanearResumen,
  type ResumenLlm,
} from "@/lib/ai/resumen-temporada-historica";
import type { SesionDeCorpus } from "@/lib/corpus/sesiones";
import { REGLAS_DE_LECTURA } from "@/lib/corpus/reglas-de-lectura";

const TEMPORADA = { desde: "2024-07-01", hasta: "2025-06-30" };

function sesion(n: number, dia: string, extra: Partial<SesionDeCorpus> = {}): SesionDeCorpus {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    workout_day: dia,
    tipo: "Run",
    titulo: `Sesión ${n}`,
    descripcion: "20'Z1 4x40\" progresivos",
    duracion_planificada_h: 1,
    distancia_planificada_m: null,
    ...extra,
  };
}

const SESIONES: SesionDeCorpus[] = [
  sesion(1, "2024-07-02"),
  sesion(2, "2024-07-09", { titulo: "8x2' Z4", descripcion: "8x2' Z4 r=1'" }),
  sesion(3, "2024-07-16", { titulo: "4x6' Z4", descripcion: "4x6' Z4 r=2'" }),
  sesion(4, "2024-07-23", { titulo: "3x8' Z4", descripcion: "3x8' Z4 r=2'" }),
  sesion(5, "2024-09-15", { tipo: "Swim", titulo: "Aguas abiertas", distancia_planificada_m: 3000 }),
];

const vacias = (): ResumenLlm["idea"]["citas"] => ({ semanas: [], sesiones: [] });

function crudo(parcial: Partial<ResumenLlm> = {}): ResumenLlm {
  return {
    idea: { texto: "Base y umbral de carrera hacia el triatlón de septiembre.", citas: { semanas: ["2024-07-08"], sesiones: [] } },
    bloques: [
      {
        desde: "2024-07-08",
        hasta: "2024-07-28",
        fase: "construccion",
        foco: "umbral de carrera Z4",
        cierre: "consolidacion",
        citas: { semanas: ["2024-07-08", "2024-07-17"], sesiones: ["s2", "s3", "s4"] },
      },
    ],
    competiciones: [],
    calendario_club: null,
    progresiones: [],
    ...parcial,
  };
}

/* -------------------------------------------------------------------------- */

describe("anonimizar: los nombres del roster no llegan al modelo", () => {
  const palabras = palabrasDelRoster([
    { nombre: "Lucía", apellidos: "Fernández de la Rosa" },
    { nombre: "Al", apellidos: "Ruiz" },
  ]);

  it("toma nombres y apellidos sin tildes ni partículas, y deja fuera los de menos de 3 letras", () => {
    expect([...palabras].sort()).toEqual(["fernandez", "lucia", "rosa", "ruiz"]);
  });

  it("borra el nombre con o sin tildes, en mayúsculas o minúsculas, y junta la racha en UN «[atleta]»", () => {
    expect(anonimizar("Rodaje con Lucía", palabras)).toBe(`Rodaje con ${MARCA_ATLETA}`);
    expect(anonimizar("LUCIA FERNANDEZ al 100%", palabras)).toBe(`${MARCA_ATLETA} al 100%`);
    expect(anonimizar("Series con lucia y ruiz", palabras)).toBe(`Series con ${MARCA_ATLETA} y ${MARCA_ATLETA}`);
  });

  it("no toca trozos de palabra ni lo que no es nombre", () => {
    expect(anonimizar("Rosales 4x500 Z4 al umbral", palabras)).toBe("Rosales 4x500 Z4 al umbral");
    expect(anonimizar("", palabras)).toBe("");
  });
});

describe("construirPromptDeTemporada", () => {
  const roster = palabrasDelRoster([{ nombre: "Lucía", apellidos: "Fernández" }]);
  const conNombres = [
    ...SESIONES,
    sesion(6, "2024-10-01", { titulo: "Test con Lucía", descripcion: "Lucia: FERNÁNDEZ hace 3x10' Z4\ncon AL PA" }),
  ];
  const { system, prompt } = construirPromptDeTemporada({
    temporada: TEMPORADA,
    sesiones: conNombres,
    palabrasDelRoster: roster,
  });

  it("ningún nombre del roster viaja, en ninguna forma", () => {
    const plano = (system + prompt).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    expect(plano).not.toContain("lucia");
    expect(plano).not.toContain("fernandez");
    expect(prompt).toContain(`Test con ${MARCA_ATLETA}`);
  });

  it("solo viaja lo planificado: ni ids ni huellas, y cada fila con su referencia sN", () => {
    expect(prompt).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(prompt).not.toMatch(/huella|importacion/i);
    expect(prompt).toContain("s1 · 2024-07-02 · ma · Run · «Sesión 1» · 1:00 h · — ·");
    expect(prompt).toContain("s5 · 2024-09-15 · do · Swim · «Aguas abiertas» · 1:00 h · 3000 m");
  });

  it("pinta TODAS las semanas de la temporada, también las vacías (el silencio es información)", () => {
    expect(prompt).toContain("Semana del lunes 2024-07-01 · 1 sesiones · 1:00 h");
    expect(prompt).toContain("Semana del lunes 2024-08-05 · sin sesiones");
    expect(prompt.match(/Semana del lunes/g)?.length).toBe(lunesDeLaTemporada(TEMPORADA.desde, TEMPORADA.hasta).length);
  });

  it("los saltos de línea de la descripción viajan como « | »", () => {
    expect(prompt).toContain("Z4 | con AL PA");
  });

  it("lleva las reglas de lectura (sin sus fuentes)", () => {
    for (const r of REGLAS_DE_LECTURA) expect(system).toContain(r.texto);
    expect(system).not.toContain(REGLAS_DE_LECTURA[0]!.fuente);
  });

  it("una descripción enorme se corta en el prompt", () => {
    const larga = sesion(9, "2024-07-03", { descripcion: "x".repeat(TOPE_DESCRIPCION_EN_PROMPT * 3) });
    const p = construirPromptDeTemporada({ temporada: TEMPORADA, sesiones: [larga], palabrasDelRoster: new Set() });
    expect(p.prompt).toContain(`${"x".repeat(TOPE_DESCRIPCION_EN_PROMPT)}…`);
    expect(p.prompt).not.toContain("x".repeat(TOPE_DESCRIPCION_EN_PROMPT + 1));
  });
});

describe("resumenLlmSchema: la ley de los esquemas (el .min(1) que costó 2,58 $)", () => {
  // El JSON Schema REAL: el mismo que el SDK manda al proveedor (no el zod leído a ojo).
  const js = asSchema(resumenLlmSchema as never).jsonSchema as Record<string, unknown>;

  /** Recorre el JSON Schema real y junta lo que viola la ley. */
  function violaciones(node: unknown, ruta: string, out: string[]): string[] {
    if (node == null || typeof node !== "object") return out;
    const n = node as Record<string, unknown>;
    for (const k of ["minItems", "minLength", "minProperties"]) {
      if (typeof n[k] === "number" && (n[k] as number) > 0) out.push(`${ruta} · ${k}`);
    }
    if (n.type === "object" && n.properties) {
      const req = new Set((n.required as string[]) ?? []);
      for (const [k, v] of Object.entries(n.properties as Record<string, unknown>)) {
        if (!req.has(k)) out.push(`${ruta}.${k} · opcional (OpenAI estricto lo rechaza)`);
        violaciones(v, `${ruta}.${k}`, out);
      }
    }
    if (n.items) violaciones(n.items, `${ruta}[]`, out);
    for (const alt of ((n.anyOf ?? n.oneOf) as unknown[]) ?? []) violaciones(alt, ruta, out);
    return out;
  }

  it("ningún mínimo de cardinalidad y ningún campo opcional: lo ausentable es null", () => {
    expect(violaciones(js, "", [])).toEqual([]);
  });

  it("y el detector puede fallar: caza un .min(1) y un .optional() puestos a propósito", () => {
    const malo = z.object({ a: z.array(z.string()).min(1), b: z.string().optional() });
    const v = violaciones(asSchema(malo as never).jsonSchema, "", []);
    expect(v.some((x) => x.includes("minItems"))).toBe(true);
    expect(v.some((x) => x.startsWith(".b"))).toBe(true);
  });
});

describe("sanearResumen: cada afirmación con su procedencia, o fuera", () => {
  const entrada = { temporada: TEMPORADA, sesiones: SESIONES };

  it("lo bien citado pasa: refs → ids de corpus_sesiones, fechas → su lunes, y las semanas fuera del tramo se quitan", () => {
    const { resumen, vacio } = sanearResumen(crudo(), entrada);
    expect(vacio).toBe(false);
    expect(resumen.bloques).toHaveLength(1);
    const b = resumen.bloques[0]!;
    // 2024-07-17 (miércoles) → su lunes 2024-07-15.
    expect(b.citas.semanas).toEqual(["2024-07-08", "2024-07-15"]);
    expect(b.citas.sesiones).toEqual([SESIONES[1]!.id, SESIONES[2]!.id, SESIONES[3]!.id]);
    expect(resumen.descartes).toEqual({ sin_evidencia: 0, fuera_de_temporada: 0, sesion_desconocida: 0, incompleta: 0 });
    expect(numeroDeAfirmaciones(resumen)).toBe(2);
  });

  it("sin citas → fuera (sin_evidencia)", () => {
    const { resumen } = sanearResumen(
      crudo({ progresiones: [{ disciplina: "carrera", zona: "Z4", peldanos: "8x2' → 4x6'", desde: "2024-07-08", hasta: "2024-07-21", citas: vacias() }] }),
      entrada,
    );
    expect(resumen.progresiones).toEqual([]);
    expect(resumen.descartes.sin_evidencia).toBe(1);
  });

  it("una cita fuera de la temporada descarta la afirmación ENTERA (fuera_de_temporada)", () => {
    const { resumen } = sanearResumen(
      crudo({
        competiciones: [
          { fecha: "2024-09-15", prueba: "olímpico", senales: ["fila"], citas: { semanas: ["2023-09-11"], sesiones: ["s5"] } },
        ],
      }),
      entrada,
    );
    expect(resumen.competiciones).toEqual([]);
    expect(resumen.descartes.fuera_de_temporada).toBe(1);
  });

  it("una fecha propia fuera de la temporada o inventada (2025-02-30) también descarta", () => {
    const { resumen } = sanearResumen(
      crudo({
        competiciones: [
          { fecha: "2025-08-10", prueba: null, senales: ["silencio"], citas: { semanas: ["2025-06-02"], sesiones: [] } },
          { fecha: "2025-02-30", prueba: null, senales: ["silencio"], citas: { semanas: ["2025-02-24"], sesiones: [] } },
        ],
      }),
      entrada,
    );
    expect(resumen.competiciones).toEqual([]);
    expect(resumen.descartes.fuera_de_temporada).toBe(2);
  });

  it("una sN que no existe descarta la afirmación (sesion_desconocida)", () => {
    const { resumen } = sanearResumen(
      crudo({ idea: { texto: "Algo.", citas: { semanas: ["2024-07-08"], sesiones: ["s999"] } } }),
      entrada,
    );
    expect(resumen.idea).toBeNull();
    expect(resumen.descartes.sesion_desconocida).toBe(1);
  });

  it("acepta «S3» o «3» como la fila s3", () => {
    const { resumen } = sanearResumen(
      crudo({ idea: { texto: "Algo.", citas: { semanas: [], sesiones: ["S3", " 4 "] } } }),
      entrada,
    );
    expect(resumen.idea?.citas.sesiones).toEqual([SESIONES[2]!.id, SESIONES[3]!.id]);
  });

  it("una fila que existe pero cae fuera del tramo del bloque se quita, y si no queda nada, el bloque se va", () => {
    const { resumen, vacio } = sanearResumen(
      crudo({
        bloques: [
          { desde: "2024-07-08", hasta: "2024-07-14", fase: null, foco: "carrera", cierre: null, citas: { semanas: [], sesiones: ["s5"] } },
        ],
      }),
      entrada,
    );
    expect(resumen.bloques).toEqual([]);
    expect(resumen.descartes.sin_evidencia).toBe(1);
    expect(vacio).toBe(true);
  });

  it("foco vacío → incompleta; desde/hasta al revés se ordenan; un lunes antes de una temporada que empieza en martes se recorta a la temporada", () => {
    const martes = { desde: "2025-07-01", hasta: "2026-06-30" };
    const filas = [sesion(1, "2025-07-02"), sesion(2, "2025-07-09")];
    const { resumen } = sanearResumen(
      {
        idea: { texto: "x", citas: { semanas: ["2025-06-30"], sesiones: [] } },
        bloques: [
          { desde: "2025-07-13", hasta: "2025-06-30", fase: "base", foco: "base aeróbica", cierre: null, citas: { semanas: ["2025-06-30", "2025-07-07"], sesiones: ["s1"] } },
          { desde: "2025-07-01", hasta: "2025-07-13", fase: "base", foco: "   ", cierre: null, citas: { semanas: ["2025-07-07"], sesiones: [] } },
        ],
        competiciones: [],
        calendario_club: null,
        progresiones: [],
      },
      { temporada: martes, sesiones: filas },
    );
    expect(resumen.bloques).toHaveLength(1);
    expect(resumen.bloques[0]).toMatchObject({ desde: "2025-07-01", hasta: "2025-07-13" });
    expect(resumen.bloques[0]!.citas.semanas).toEqual(["2025-06-30", "2025-07-07"]);
    expect(resumen.descartes.incompleta).toBe(1);
  });

  it("vacío = ningún bloque se sostiene, aunque quede la idea", () => {
    const { vacio, resumen } = sanearResumen(crudo({ bloques: [] }), entrada);
    expect(vacio).toBe(true);
    expect(resumen.idea).not.toBeNull();
  });

  it("lo saneado se vuelve a leer con su esquema; lo que no lo cumple se lee como null", () => {
    const { resumen } = sanearResumen(crudo(), entrada);
    expect(leerResumenGuardado(JSON.parse(JSON.stringify(resumen)))).toEqual(resumen);
    expect(leerResumenGuardado({ version: 2 })).toBeNull();
    expect(leerResumenGuardado(null)).toBeNull();
  });
});

describe("estimarCosteDeResumen: lo que enseña el botón antes de gastar", () => {
  it("una temporada típica (550 filas, 53 semanas) cae en la horquilla medida de 0,05-0,20 $", () => {
    const e = estimarCosteDeResumen(550, 53);
    expect(e.probableUsd).toBeGreaterThan(0.05);
    expect(e.probableUsd).toBeLessThan(0.12);
    expect(e.maximoUsd).toBeGreaterThan(e.probableUsd);
    expect(e.maximoUsd).toBeLessThanOrEqual(0.2);
  });

  it("las guardas de la llamada: sin reintento y con tope de salida", () => {
    expect(RESUMEN_GUARDAS.maxRetries).toBe(0);
    expect(RESUMEN_GUARDAS.maxOutputTokens).toBeGreaterThan(0);
    expect(RESUMEN_GUARDAS.timeoutMs).toBeLessThan(300_000);
  });
});
