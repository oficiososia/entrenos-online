/**
 * La técnica va en el CALENTAMIENTO (decisión del entrenador, 18-oct-2026):
 * ejercicios del repertorio dirigidos a sus carencias, en su escritura, que el
 * lector lee entera; los metros del calentamiento no cambian (se reparten), en
 * piscina de 25 y de 50; sin técnica, como siempre; lo que él editó manda.
 * Puro y determinista: ni BD, ni IA, ni `Math.random`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { SWIM_CARENCIA_CODES, SWIM_DRILL_REPERTOIRE, drillById } from "@/lib/ai/swim/technique-drills";
import { WARMUP_VOLUME_FLOOR_M } from "@/lib/ai/swim/session-validity";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { remedirPropuesta } from "./editar-propuesta";
import { leerPedido, type Pedido } from "./leer-pedido";
import { calentamientoDeDoctrina, marcoDeLaSesion, partesDeLaSesion } from "./marco";
import { editarLaSesion, leerLaSesion, sesionEnPantalla, textoDeLaSesion, type SesionPartida } from "./sesion-editable";
import {
  BANDA_DE_EJERCICIOS,
  BANDA_DE_METROS_DE_TECNICA,
  REPETICIONES_DE_TECNICA_M,
  REPETICIONES_MAXIMAS_POR_EJERCICIO,
  calentamientoConTecnica,
  escrituraDelEjercicio,
  tecnicaParaElPedido,
  type TecnicaEnElPedido,
} from "./tecnica-en-el-calentamiento";
import { medirPrincipal, verificarPrincipal } from "./verificar";

const PATADA: TecnicaEnElPedido = { carencias: ["patada"], semilla: "2026-11-10" };
const AGARRE_Y_RESP: TecnicaEnElPedido = { carencias: ["agarre_codo_caido", "respiracion"], semilla: "2026-11-10" };

/** Los metros que el lector lee en una línea (natación). */
function metrosLeidos(texto: string): number | null {
  return medirPrincipal(texto, "natacion", null).total;
}

afterEach(() => vi.restoreAllMocks());

describe("tecnicaParaElPedido", () => {
  it("sin técnica, nada", () => {
    expect(tecnicaParaElPedido(null, "x")).toBeNull();
  });

  it("el foco del grupo primero y luego las adaptaciones del atleta, sin repetir", () => {
    const t = {
      grupo: { nombre: "Máster", tecnica: { carencias: ["patada" as const], nota: null }, delMesociclo: true },
      atleta: { nombre: "Ana", tecnica: { carencias: ["respiracion" as const, "patada" as const], nota: null } },
    };
    expect(tecnicaParaElPedido(t, "2026-11-10")).toEqual({ carencias: ["patada", "respiracion"], semilla: "2026-11-10" });
  });

  it("con solo una nota, las carencias que se leen en ella; si no se lee ninguna, nada", () => {
    const conNota = (nota: string) => ({ grupo: null, atleta: { nombre: "Ana", tecnica: { carencias: [], nota } } });
    expect(tecnicaParaElPedido(conNota("respira siempre a la derecha"), "s")?.carencias).toContain("respiracion");
    expect(tecnicaParaElPedido(conNota("que disfrute"), "s")).toBeNull();
  });
});

describe("su escritura de cada ejercicio", () => {
  it("cada ejercicio que se puede escribir lo lee entero el lector, dentro de una serie", () => {
    let escritos = 0;
    for (const d of SWIM_DRILL_REPERTOIRE) {
      const e = escrituraDelEjercicio(d);
      if (e == null) continue;
      escritos++;
      expect(parseWorkoutDescription(`4x50 ${e}`, "natacion").status, `${d.id}: ${e}`).toBe("parsed");
    }
    expect(escritos).toBeGreaterThan(15);
  });

  it("con su vocabulario: PUÑOS, TUBO, PIES TABLA, RESP C3, N1BZ, PM", () => {
    const de = (id: string) => escrituraDelEjercicio(drillById(id)!);
    expect(de("puno_cerrado")).toBe("TEC PUÑOS");
    expect(de("sculling_frontal")).toBe("TEC TUBO");
    expect(de("patada_tabla")).toBe("PIES TABLA");
    expect(de("bilateral_3x3")).toBe("TEC RESP C3");
    expect(de("un_brazo")).toBe("TEC N1BZ");
    expect(de("catch_up")).toBe("TEC PM");
    expect(de("palas_longitud")).toBe("BR PALAS");
    expect(de("patada_espalda_streamline")).toBe("PIES ESPALDA");
  });

  it("filtrado por material: lo que su escritura no nombra (paracaídas, banda, pull-buoy) no entra", () => {
    expect(escrituraDelEjercicio(drillById("agarre_paracaidas")!)).toBeNull();
    expect(escrituraDelEjercicio(drillById("banda_tobillos")!)).toBeNull();
    expect(escrituraDelEjercicio(drillById("pull_buoy_alineacion")!)).toBeNull();
  });
});

describe("calentamientoConTecnica", () => {
  it("sin técnica (o sin carencias), el calentamiento de siempre", () => {
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: null })).toBeNull();
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: { carencias: [], semilla: "x" } })).toBeNull();
  });

  it("ejercicios del repertorio dirigidos a sus carencias, en una línea que el lector lee entera", () => {
    const c = calentamientoConTecnica({ calentamiento: 1800, tecnica: AGARRE_Y_RESP })!;
    expect(c.ejercicios.length).toBeGreaterThanOrEqual(2);
    for (const e of c.ejercicios) {
      const d = drillById(e.id)!;
      expect(d, e.id).toBeTruthy();
      expect(d.carencias.some((x) => AGARRE_Y_RESP.carencias.includes(x)), e.id).toBe(true);
      expect(c.texto).toContain(`x${c.repeticionM} ${e.escritura}`);
    }
    // La carencia dominante (la primera) tiene su ejercicio.
    expect(c.ejercicios.some((e) => drillById(e.id)!.carencias.includes("agarre_codo_caido"))).toBe(true);
    expect(c.ejercicios.some((e) => drillById(e.id)!.carencias.includes("respiracion"))).toBe(true);
    expect(c.texto).toMatch(/^\d+ progresivo \+ /);
    expect(parseWorkoutDescription(c.texto, "natacion").status).toBe("parsed");
    expect(metrosLeidos(c.texto)).toBe(1800);
    const l = leerEntreno(c.texto, "natacion");
    expect(l.estado === "uno" && l.ambar).toBe(false);
  });

  it("determinista: misma semilla, mismos ejercicios; otro día, puede cambiar; nunca Math.random", () => {
    const azar = vi.spyOn(Math, "random");
    const a = calentamientoConTecnica({ calentamiento: 1800, tecnica: PATADA });
    const b = calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...PATADA } });
    expect(a).toEqual(b);
    const textos = new Set(
      Array.from({ length: 20 }, (_, i) => calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...PATADA, semilla: `2026-11-${10 + i}` } })!.texto),
    );
    expect(textos.size).toBeGreaterThan(1);
    expect(azar).not.toHaveBeenCalled();
  });

  it("los metros: el calentamiento no crece, se reparte (progresivo + técnica = el de su doctrina)", () => {
    for (const nivel of [1, 4, 7, 10]) {
      const cal = calentamientoDeDoctrina("natacion", "Z4", nivel);
      const c = calentamientoConTecnica({ calentamiento: cal, tecnica: PATADA })!;
      expect(c.progresivo + c.metros, `N${nivel}`).toBe(cal);
      expect(c.metros).toBeGreaterThanOrEqual(BANDA_DE_METROS_DE_TECNICA.min);
      expect(c.metros).toBeLessThanOrEqual(BANDA_DE_METROS_DE_TECNICA.max);
      expect(c.progresivo).toBeGreaterThanOrEqual(WARMUP_VOLUME_FLOOR_M);
      expect(metrosLeidos(c.texto)).toBe(cal);
    }
  });

  it("piscina de 25 y de 50: todo múltiplo del largo, para cada carencia, nivel y semilla", () => {
    for (const piscina of [25, 50] as const) {
      for (const code of SWIM_CARENCIA_CODES) {
        for (const nivel of [1, 10]) {
          for (const semilla of ["2026-11-10", "2026-11-11", "2026-12-01"]) {
            const cal = calentamientoDeDoctrina("natacion", "Z2", nivel);
            const c = calentamientoConTecnica({ calentamiento: cal, tecnica: { carencias: [code], semilla }, piscina });
            expect(c, `${code} ${piscina}`).not.toBeNull();
            expect(c!.progresivo % piscina).toBe(0);
            expect(c!.metros % piscina).toBe(0);
            for (const m of c!.texto.matchAll(/(\d+)x(\d+)/g)) expect(Number(m[2]) % piscina, c!.texto).toBe(0);
            expect(parseWorkoutDescription(c!.texto, "natacion").status, c!.texto).toBe("parsed");
            expect(metrosLeidos(c!.texto), c!.texto).toBe(cal);
          }
        }
      }
    }
  });

  it("si el progresivo bajaría del piso, la técnica encoge; si no cabe nada, el de siempre", () => {
    const corto = calentamientoConTecnica({ calentamiento: 600, tecnica: PATADA })!;
    expect(corto.progresivo).toBe(WARMUP_VOLUME_FLOOR_M);
    expect(corto.metros).toBe(200);
    expect(calentamientoConTecnica({ calentamiento: WARMUP_VOLUME_FLOOR_M, tecnica: PATADA })).toBeNull();
  });
});

describe("el bloque VARÍA (19-oct-2026: «calentamientos dinámicos»)", () => {
  const semillas = Array.from({ length: 60 }, (_, i) => `2026-${String(11 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`);
  const bloques = (piscina: 25 | 50, tecnica = PATADA) =>
    semillas.map((semilla) => calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...tecnica, semilla }, piscina })!);

  it("varía el total, la repetición, el nº de ejercicios y las repeticiones de cada uno (piscina de 25)", () => {
    const bs = bloques(25, { carencias: ["patada"], semilla: "" });
    expect(new Set(bs.map((b) => b.metros)).size).toBeGreaterThan(2);
    expect(new Set(bs.map((b) => b.repeticionM))).toEqual(new Set(REPETICIONES_DE_TECNICA_M));
    expect(new Set(bs.map((b) => b.ejercicios.length)).size).toBeGreaterThan(1);
    expect(bs.some((b) => new Set(b.ejercicios.map((e) => e.repeticiones)).size > 1)).toBe(true);
  });

  it("siempre dentro de la banda, con el tope por ejercicio, uno por carencia y el calentamiento intacto", () => {
    for (const piscina of [25, 50] as const) {
      for (const t of [PATADA, AGARRE_Y_RESP]) {
        for (const b of bloques(piscina, t)) {
          expect(b.metros).toBeGreaterThanOrEqual(BANDA_DE_METROS_DE_TECNICA.min);
          expect(b.metros).toBeLessThanOrEqual(BANDA_DE_METROS_DE_TECNICA.max);
          expect(b.metros % BANDA_DE_METROS_DE_TECNICA.paso).toBe(0);
          expect(b.progresivo + b.metros).toBe(1800);
          expect(b.ejercicios.length).toBeGreaterThanOrEqual(Math.min(t.carencias.length, BANDA_DE_EJERCICIOS.max));
          expect(b.ejercicios.length).toBeLessThanOrEqual(BANDA_DE_EJERCICIOS.max);
          expect(b.ejercicios.reduce((a, e) => a + e.repeticiones, 0) * b.repeticionM).toBe(b.metros);
          for (const e of b.ejercicios) {
            expect(e.repeticiones).toBeGreaterThanOrEqual(1);
            expect(e.repeticiones).toBeLessThanOrEqual(REPETICIONES_MAXIMAS_POR_EJERCICIO);
          }
          expect(b.progresivo % piscina).toBe(0);
          expect(b.repeticionM % piscina).toBe(0);
          expect(b.texto).toMatch(/^1\d{3} progresivo \+ /);
          expect(metrosLeidos(b.texto), b.texto).toBe(1800);
        }
      }
    }
  });

  it("en piscina de 50 m la repetición es siempre de 50", () => {
    expect(new Set(bloques(50).map((b) => b.repeticionM))).toEqual(new Set([50]));
  });

  it("mismo hueco, mismo bloque; otro día, otro (sin Math.random)", () => {
    const azar = vi.spyOn(Math, "random");
    const a = calentamientoConTecnica({ calentamiento: 1800, tecnica: PATADA, piscina: 25 });
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...PATADA }, piscina: 25 })).toEqual(a);
    expect(new Set(bloques(25).map((b) => b.texto)).size).toBeGreaterThan(10);
    expect(azar).not.toHaveBeenCalled();
  });

  it("el bloque va detrás del progresivo", () => {
    for (const b of bloques(25)) expect(b.texto.startsWith(`${b.progresivo} progresivo + `)).toBe(true);
  });

  it("PMD, GAMBRILL y VML entran en el bloque con SU abreviatura y el lector los lee", () => {
    const vistos = new Set<string>();
    for (const code of SWIM_CARENCIA_CODES) {
      for (const semilla of semillas) {
        const b = calentamientoConTecnica({ calentamiento: 1800, tecnica: { carencias: [code], semilla }, piscina: 25 })!;
        for (const e of b.ejercicios) if (["punto_muerto_doble", "gambrill", "virajes_muy_largos"].includes(e.id)) vistos.add(`${e.id}=${e.escritura}`);
        expect(parseWorkoutDescription(b.texto, "natacion").status, b.texto).toBe("parsed");
      }
    }
    expect([...vistos].sort()).toEqual(["gambrill=TEC GAMBRILL", "punto_muerto_doble=TEC PMD", "virajes_muy_largos=VML"]);
  });

  it("escritura: PMD no se escribe como PM (el más largo gana) y VML se nada, sin TEC", () => {
    expect(escrituraDelEjercicio(drillById("punto_muerto_doble")!)).toBe("TEC PMD");
    expect(escrituraDelEjercicio(drillById("catch_up")!)).toBe("TEC PM");
    expect(escrituraDelEjercicio(drillById("gambrill")!)).toBe("TEC GAMBRILL");
    expect(escrituraDelEjercicio(drillById("virajes_muy_largos")!)).toBe("VML");
  });
});

describe("en el marco de la sesión", () => {
  it("el calentamiento lleva la técnica y el total, el resto y «cabe» no cambian (25 y 50)", () => {
    for (const piscina of [25, 50] as const) {
      const args = { disciplina: "natacion" as const, zona: "Z2", nivel: 10, principal: 800, pedido: 3000, piscina };
      const sin = marcoDeLaSesion(args);
      const con = marcoDeLaSesion({ ...args, tecnica: PATADA });
      expect({ ...con, tecnica: null }).toEqual({ ...sin, tecnica: null });
      expect(sin.tecnica).toBeNull();
      const partes = partesDeLaSesion(con, "8x100Z2", null);
      const antes = partes.antes;
      expect(antes.at(-1)).toBe(con.tecnica!.texto);
      expect(partesDeLaSesion(sin, "8x100Z2", null).antes.at(-1)).toBe("1800 progresivo");
      // La línea del calentamiento, leída, mide lo mismo que el calentamiento de siempre.
      expect(metrosLeidos(antes.at(-1)!)).toBe(sin.calentamiento);
      expect(con.calentamiento + con.principal + con.resto).toBe(con.total);
    }
  });

  it("fuera del agua no entra", () => {
    const m = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 1800, pedido: 7200, tecnica: PATADA });
    expect(m.tecnica).toBeNull();
    expect(partesDeLaSesion(m, "3x5’ PZ4 r=2’ PZ2", null).antes.join(" ")).not.toMatch(/TEC|PIES/);
  });
});

describe("la verificación y la pantalla", () => {
  const pedido = (t: TecnicaEnElPedido | null, piscina: 25 | 50 = 25): Pedido => ({ ...leerPedido("natación 3000 m Z2"), piscina, ...(t ? { tecnica: t } : {}) });

  it("verificarPrincipal: la misma principal pasa igual con y sin técnica; su marco la lleva", () => {
    for (const piscina of [25, 50] as const) {
      const con = verificarPrincipal({ pedido: pedido(PATADA, piscina), principal: "8x100Z2", contexto: null, nivel: 10 });
      const sin = verificarPrincipal({ pedido: pedido(null, piscina), principal: "8x100Z2", contexto: null, nivel: 10 });
      expect(con.violaciones).toEqual(sin.violaciones);
      expect(con.ok).toBe(true);
      expect(con.marco?.tecnica?.texto).toMatch(/^\d+ progresivo \+ \d+x(25|50) \S+/);
    }
  });

  it("remedirPropuesta (cada tecla): corregir la principal no quita la técnica del calentamiento", () => {
    const r = remedirPropuesta({
      pedido: pedido(PATADA),
      nivel: 10,
      contexto: null,
      zonaDelResto: null,
      originales: [{ papel: "base", texto: "8x100Z2" }],
      textos: ["6x150Z2"],
    });
    expect(r.partes.antes.at(-1)).toMatch(/^\d+ progresivo \+ /);
    expect(r.total).toBe(r.marco!.total);
    expect(r.ok).toBe(true);
  });

  it("«Poner» guarda el marco con la técnica aunque no lo toque; sin técnica, como siempre (el calculado)", () => {
    const calculada: SesionPartida = { antes: ["1400 progresivo + 4x50 PIES TABLA + 4x50 PIES"], principal: "8x100Z2", despues: ["600 Z1-Z2"] };
    expect(leerLaSesion(calculada, calculada).marco).toBeNull();
    expect(leerLaSesion(calculada, calculada, { guardarElMarco: true }).marco).toEqual({ antes: calculada.antes, despues: calculada.despues });
  });

  it("el marco que él editó manda: aunque el calculado cambie (otra técnica, otra principal), lo suyo se queda", () => {
    const calculada: SesionPartida = { antes: ["1400 progresivo + 4x50 PIES TABLA + 4x50 PIES"], principal: "8x100Z2", despues: [] };
    const editada = editarLaSesion(calculada, null, ["1000 suave + 8x50 PUÑOS", "8x100Z2"].join("\n"));
    expect(editada.antesTocado).toBe(true);
    const otraCalculada: SesionPartida = { antes: ["1400 progresivo + 4x50 TEC TUBO + 4x50 TEC PM"], principal: "8x100Z2", despues: [] };
    const enPantalla = sesionEnPantalla(otraCalculada, editada);
    expect(textoDeLaSesion(enPantalla)).toBe("1000 suave + 8x50 PUÑOS\n8x100Z2");
    expect(leerLaSesion(enPantalla, otraCalculada, { guardarElMarco: true }).marco?.antes).toEqual(["1000 suave + 8x50 PUÑOS"]);
  });
});
