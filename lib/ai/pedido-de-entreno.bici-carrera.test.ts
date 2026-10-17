/**
 * BICI Y CARRERA SIGUEN IGUAL tras el trabajo de natación del 17-oct
 * (ejemplos por zona, vocabulario del glosario, palanca, huella de forma,
 * salidas, contraste P11). Lo compartido —`construirPromptDelPedido`,
 * `verificarPropuesta`, `verificarPrincipal`, `excluidoIgual`, el lector— se
 * fotografió con el código de ANTES (snapshot generado sobre el commit
 * anterior) y aquí se comprueba que no se mueve ni una letra fuera del agua.
 */
import { describe, expect, it } from "vitest";

import {
  construirPromptDelPedido,
  ejemplosParaElPrompt,
  excluidoIgual,
  verificarPropuesta,
  type EntradaDelPedido,
} from "@/lib/ai/pedido-de-entreno";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { verificarPrincipal } from "@/lib/library/pedido/verificar";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

const PEDIDOS: Array<[string, readonly string[]]> = [
  ["2 h bici series Z4", ["16x1’ PZ4 en llano. R’:1’PZ1", "15x2’ PZ4 en llano. R’:1’PZ1"]],
  ["1h30 bici Z6", ["8x1’ cuesta 5-7% PZ6 r’=1’15 PZ2"]],
  ["1h30 carrera series Z4", ["10x2’Z4 r=1’30\"Z1"]],
  ["1h carrera series Z5", []],
  ["dos horas de bici con tres series de 5 minutos en z4 con dos de descanso", []],
  ["1h bici Z2 con cambios de ritmo", []],
];

const PRINCIPALES: Array<[string, string]> = [
  ["2 h bici series Z4", "16x1’ PZ4 en llano R’:1’PZ1"],
  ["2 h bici series Z4", "6x8’ PZ4 r=2’ PZ1"],
  ["2 h bici series Z4", "5x6' Z5 r=3' Z1"],
  ["2 h bici series Z4", "8x4' r=2' Z1"],
  ["2 h bici series Z4", "2x30' Z4 r=5' Z1"],
  ["1h30 carrera series Z4", "6x1000Z4 r=2’Z1"],
  ["1h30 carrera series Z4", "8x3’Z4 r=1’30\"Z1"],
  ["1h carrera series Z5", "4x(3’Z5 r=1’ +1’Z5)R=3’"],
];

function entrada(texto: string, celda: readonly string[], excluir?: string[]): EntradaDelPedido {
  return {
    pedido: leerPedido(texto),
    nivel: 10,
    peldanosDeLaCelda: celda.map((t, i) => ({ workout_id: 1000 + i, variation_index: i + 1, texto: t })),
    suyos: celda,
    excluir,
  };
}

describe("bici y carrera: el prompt no cambia", () => {
  for (const [texto, celda] of PEDIDOS) {
    it(texto, () => {
      const e = entrada(texto, celda);
      expect(ejemplosParaElPrompt(e)).toMatchSnapshot("ejemplos");
      expect(construirPromptDelPedido(e)).toMatchSnapshot("prompt");
      const conExcluir = entrada(texto, celda, ["6x4’Z4 r=2’Z1", "10x3’ PZ4 r=2’ PZ1", "6x4’Z4 r=2’Z1", "12x2’ PZ4 r=1’ PZ1"]);
      expect(construirPromptDelPedido(conExcluir)).toMatchSnapshot("prompt con excluir");
    });
  }
});

describe("bici y carrera: la verificación no cambia", () => {
  for (const [texto, principal] of PRINCIPALES) {
    it(`${texto} · ${principal}`, () => {
      const pedido = leerPedido(texto);
      const v = verificarPrincipal({ pedido, principal, contexto: null, nivel: 10 });
      expect({ ok: v.ok, violaciones: v.violaciones, total: v.medida.total, zona: v.medida.zona }).toMatchSnapshot();
      const e = entrada(texto, [], ["6x4’ PZ4 r=2’ PZ1", "8x3’Z4 r=2’Z1"]);
      const p = verificarPropuesta(e, { principal, contexto: null, zona_del_resto: null });
      expect({ principal: p.principal, ok: p.ok, violaciones: p.violaciones, correcciones: p.correcciones }).toMatchSnapshot();
      expect(excluidoIgual(e, "6x5’ PZ4 r=2’ PZ1")).toMatchSnapshot();
    });
  }
});

describe("bici y carrera: el lector no cambia", () => {
  const TEXTOS: Array<[string, "ciclismo" | "carrera"]> = [
    ["16x1’ PZ4 en llano. R’:1’PZ1", "ciclismo"],
    ["8x1’ cuesta 5-7% PZ6 r’=1’15 PZ2", "ciclismo"],
    ["3x(5'PZ4 r=2'PZ2)R=10'", "ciclismo"],
    ["10x2’Z4 r=1’30\"Z1", "carrera"],
    ["4x(3’Z5 r=1’ +1’Z5)R=3’", "carrera"],
    ["8x400 1Z4-1Z1", "carrera"],
    ["6x1’ 1Z5-1Z2 r=1’", "ciclismo"],
  ];
  for (const [t, d] of TEXTOS) {
    it(t, () => {
      const p = parseWorkoutDescription(t, d);
      expect({ status: p.status, structure: p.structure }).toMatchSnapshot();
    });
  }
});
