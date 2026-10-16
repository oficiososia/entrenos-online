/**
 * Lo que él corrige de una propuesta: se vuelve a medir con LA MISMA
 * verificación que lo de la IA (`verificarPropuesta` — se compara con ella,
 * no con una copia), «lo que se copia» sale de la principal corregida, lo que
 * falla se enseña paso a paso, y el origen al guardar es suyo escrito solo en
 * lo que tocó.
 */
import { describe, expect, it } from "vitest";

import { verificarPropuesta } from "@/lib/ai/pedido-de-entreno";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { leerPedido } from "./leer-pedido";
import { peldanosDelBloque, semanasDelBloque } from "./escalera-del-bloque";
import {
  ORIGEN_DE_LO_APROBADO,
  ORIGEN_DE_LO_EDITADO,
  origenDelPaso,
  pasoEditado,
  remedirPropuesta,
  type PapelDelPaso,
} from "./editar-propuesta";

const PEDIDO = leerPedido("2 h bici series Z4");
const ORIGINALES: Array<{ papel: PapelDelPaso; texto: string }> = [
  { papel: "descarga", texto: "6x3' Z4 r=2' Z1" },
  { papel: "base", texto: "8x3' Z4 r=2' Z1" },
  { papel: "carga", texto: "9x3' Z4 r=2' Z1" },
  { papel: "carga", texto: "10x3' Z4 r=2' Z1" },
];
const remedir = (textos: string[]) =>
  remedirPropuesta({ pedido: PEDIDO, nivel: 10, contexto: null, zonaDelResto: null, originales: ORIGINALES, textos });

/** Lo que diría la verificación de la IA de esos mismos textos. */
function deLaIA(textos: string[]) {
  return verificarPropuesta(
    { pedido: PEDIDO, nivel: 10, peldanosDeLaCelda: [], bloque: { semanas: 4, patron: "3+1", pide: peldanosDelBloque(semanasDelBloque(4, "3+1")) } },
    { principal: textos[1]!, contexto: null, zona_del_resto: null },
  );
}

describe("remedirPropuesta", () => {
  it("sin tocar: mide lo mismo que la IA (✓, lo que se copia, la escalera) y no está editada", () => {
    const textos = ORIGINALES.map((o) => o.texto);
    const r = remedir(textos);
    const ia = deLaIA(textos);
    expect(r.violaciones).toEqual(ia.violaciones);
    expect(r.ok).toBe(true);
    expect(r.editada).toBe(false);
    expect(r.principal).toBe("8x3' Z4 r=2' Z1");
    expect(r.medida.volumen).toBe(24 * 60);
    // El marco de su doctrina alrededor (el redondeo del resto es de `marco.ts`).
    expect(r.lineas).toHaveLength(5);
    expect(r.lineas.slice(1, 3)).toEqual(["20’ progresivo", "8x3' Z4 r=2' Z1"]);
    expect(r.lineas[0]).toMatch(/Z1-Z2$/);
    expect(r.lineas[4]).toBe("10’ Z1");
    expect(r.pasos.map((p) => p.etiqueta)).toEqual([null, null, "+1 rep", "+1 rep"]);
  });

  it("corregir la principal vuelve a medir: zona en minutos, resto de lo que se copia y su ✓", () => {
    const r = remedir(["6x3' Z4 r=2' Z1", "3x(5' Z4 r=2' Z2) R=10' Z1", "9x3' Z4 r=2' Z1", "10x3' Z4 r=2' Z1"]);
    expect(r.editada).toBe(true);
    expect(r.pasos[1]!.editado).toBe(true);
    expect(r.pasos[0]!.editado).toBe(false);
    expect(r.principal).toBe("3x(5' Z4 r=2' Z2) R=10' Z1");
    expect(r.pasos[1]!.volumen).toBe(15 * 60);
    expect(r.lineas[2]).toBe("3x(5' Z4 r=2' Z2) R=10' Z1");
    expect(r.marco!.principal).toBe(r.medida.total);
    // Lo que se copia cuadra con las 2 h pedidas: calentamiento + principal + vuelta + resto.
    expect(Math.abs(r.marco!.calentamiento + r.marco!.principal + r.marco!.vuelta + r.marco!.resto - 7200)).toBeLessThanOrEqual(300); // grano de 5’ (marco.ts)
    // El TOTAL de la fila es esa suma real, vuelta a medir con la principal corregida.
    expect(r.total).toBe(r.marco!.calentamiento + r.marco!.principal + r.marco!.vuelta + r.marco!.resto);
    // La paridad con la verificación de la IA vuelve cuando `verificarPropuesta`
    // llame a `remedirPropuesta` (hoy la IA ya no escribe la escalera).
  });

  it("lo que falla se enseña EN SU PASO, y la escalera aparte", () => {
    const r = remedir(["6x3' Z4 r=2' Z1", "8x3' Z4 r=2' Z1", "9x3' Z5 r=2' Z1", "20x3' Z4 r=2' Z1"]);
    expect(r.ok).toBe(false);
    expect(r.pasos[2]!.violaciones.join()).toMatch(/zona de trabajo es Z5/);
    expect(r.pasos[1]!.violaciones).toEqual([]);
    expect(r.violacionesDeLaEscalera.join()).toMatch(/sube un/);
    expect(r.violaciones).toContain(`paso 2: ${r.pasos[2]!.violaciones[0]}`);
    // La escalera ya no la escribe la IA, así que su verificación no la ve: la
    // paridad entera vuelve cuando `verificarPropuesta` llame a `remedirPropuesta`.
  });

  it("un paso vacío se marca (no se puede guardar)", () => {
    const r = remedir(["", "8x3' Z4 r=2' Z1", "9x3' Z4 r=2' Z1", "10x3' Z4 r=2' Z1"]);
    expect(r.conVacio).toBe(true);
    expect(r.ok).toBe(false);
  });

  it("sin escalera: una sola principal, sin verificación de escalera", () => {
    const r = remedirPropuesta({
      pedido: PEDIDO,
      nivel: 10,
      contexto: "en llano",
      zonaDelResto: "Z2",
      originales: [{ papel: "base", texto: "8x3' Z4 r=2' Z1" }],
      textos: ["5x6' Z4 r=3' Z1"],
    });
    expect(r.violacionesDeLaEscalera).toEqual([]);
    expect(r.lineas).toContain("5x6' Z4 r=3' Z1 (en llano)");
    expect(r.lineas[0]).toMatch(/Z2$/);
  });
});

describe("de quién es lo guardado", () => {
  it("tal cual: aprobado; corregido: escrito por él; un espacio no es una corrección; los dos son suyos", () => {
    expect(origenDelPaso("8x3' Z4 r=2' Z1", "8x3' Z4 r=2' Z1")).toBe(ORIGEN_DE_LO_APROBADO);
    expect(origenDelPaso("8x3' Z4 r=2' Z1", " 8x3'  Z4 r=2' Z1 ")).toBe("coach_approved");
    expect(pasoEditado("8x3' Z4 r=2' Z1", "8x3' Z4 r=90\" Z1")).toBe(true);
    expect(origenDelPaso("8x3' Z4 r=2' Z1", "8x3' Z4 r=90\" Z1")).toBe(ORIGEN_DE_LO_EDITADO);
    expect(ORIGEN_DE_LO_EDITADO).toBe("coach_authored");
    expect(origenDelPaso(null, "8x3' Z4 r=2' Z1")).toBe("coach_authored");
    expect(esDelEntrenador(ORIGEN_DE_LO_APROBADO) && esDelEntrenador(ORIGEN_DE_LO_EDITADO)).toBe(true);
  });
});
