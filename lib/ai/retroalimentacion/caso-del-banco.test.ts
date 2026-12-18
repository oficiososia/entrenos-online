import { describe, expect, it } from "vitest";

import {
  casoDelBanco,
  medirCaso,
  resumirMedidas,
  seudonimo,
  tablaDeMedidas,
  type FilaParaElBanco,
} from "@/lib/ai/retroalimentacion/caso-del-banco";

const SAL = "sal-de-prueba-0123456789";
const ATLETA = "11111111-1111-4111-8111-111111111111";
const HUECO = "22222222-2222-4222-8222-222222222222";

const fila = (o: Partial<FilaParaElBanco> = {}): FilaParaElBanco => ({
  id: "33333333-3333-4333-8333-333333333333",
  punto: "pedido_entreno",
  tarea: "workout_request",
  modelo: "claude-haiku-5-5",
  version_prompt: null,
  athlete_id: ATLETA,
  grupo_id: null,
  disciplina: "ciclismo",
  entrada: { pedido: "series", hueco_id: HUECO, salud: { lesiones: "rodilla" } },
  propuesto: { texto: "4x8' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" },
  guardado: { texto: "4x10' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" },
  desenlace: "editada",
  diferencia: null,
  motivo_codigo: null,
  motivo: null,
  al_banco: "pendiente",
  creado_en: "2026-12-17T10:00:00Z",
  ...o,
});

describe("casoDelBanco", () => {
  it("sin salud y sin ningún UUID: todo pasa a seudónimo estable", () => {
    const c = casoDelBanco(fila(), SAL)!;
    const json = JSON.stringify(c);
    expect(json).not.toContain("rodilla");
    expect(json).not.toContain("salud");
    expect(json).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    expect(c.atleta).toBe(seudonimo(ATLETA, SAL));
    expect(c.entrada?.hueco_id).toBe(seudonimo(HUECO, SAL));
    expect(c.referencia).toEqual({ texto: "4x10' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" });
  });

  it("otra sal, otro seudónimo; sin sal no exporta", () => {
    expect(seudonimo(ATLETA, SAL)).not.toBe(seudonimo(ATLETA, "otra-sal-distinta-987654"));
    expect(() => seudonimo(ATLETA, "")).toThrow();
  });

  it("no entran lo nunca decidido, lo deshecho ni lo excluido; la descartada va sin referencia", () => {
    expect(casoDelBanco(fila({ desenlace: "mostrada" }), SAL)).toBeNull();
    expect(casoDelBanco(fila({ desenlace: "deshecha" }), SAL)).toBeNull();
    expect(casoDelBanco(fila({ al_banco: "excluido" }), SAL)).toBeNull();
    const d = casoDelBanco(fila({ desenlace: "descartada", guardado: null, motivo_codigo: "muy_duro" }), SAL)!;
    expect(d.referencia).toBeNull();
    expect(d.motivo).toEqual({ codigo: "muy_duro", texto: null });
  });
});

describe("medirCaso", () => {
  it("tal cual y mejora frente a lo que se propuso", () => {
    const c = casoDelBanco(fila(), SAL)!;
    const igual = medirCaso(c, { texto: "4x10' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" });
    expect(igual.talCual).toBe(true);
    expect(igual.distancia).toBe(0);
    expect(igual.mejora).toBe(true);
    const peor = medirCaso(c, { texto: "4x8' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" });
    expect(peor.talCual).toBe(false);
    expect(peor.mejora).toBe(false);
  });

  it("repetir lo que él descartó es la regresión que se cuenta", () => {
    const c = casoDelBanco(fila({ desenlace: "descartada", guardado: null }), SAL)!;
    expect(medirCaso(c, { texto: "4x8' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" }).repiteLoDescartado).toBe(true);
    expect(medirCaso(c, { texto: "6x3' Z5 r=1' Z1", disciplina: "ciclismo", zona: "Z5" }).repiteLoDescartado).toBe(false);
  });

  it("resumen y tabla", () => {
    const c = casoDelBanco(fila(), SAL)!;
    const d = casoDelBanco(fila({ desenlace: "descartada", guardado: null }), SAL)!;
    const r = resumirMedidas([
      medirCaso(c, { texto: "4x10' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" }),
      medirCaso(d, { texto: "4x8' Z4 r=2' Z1", disciplina: "ciclismo", zona: "Z4" }),
    ]);
    expect(r).toMatchObject({ casos: 2, conReferencia: 1, talCualPct: 100, descartadas: 1, repiteLoDescartadoPct: 100 });
    expect(tablaDeMedidas("pedido_entreno", r)).toContain("| pedido_entreno | 2 | 1 | 100 % |");
  });
});
