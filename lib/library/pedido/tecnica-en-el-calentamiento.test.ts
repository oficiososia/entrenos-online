/**
 * La técnica va en el CALENTAMIENTO (decisión del entrenador, 18-oct-2026; y
 * las cuatro del 19-oct: ORDEN suave → técnica → activación, FORMA embebida y
 * suelta, VOLUMEN según fase, VARIACIÓN con foco fijo que rota o cada sesión):
 * ejercicios del repertorio dirigidos a sus carencias, en su escritura, que el
 * lector lee entera; los metros del calentamiento no cambian (se reparten), en
 * piscina de 25 y de 50; sin técnica, como siempre; lo que él editó manda.
 * Puro y determinista: ni BD, ni IA, ni `Math.random`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { SWIM_CARENCIA_CODES, SWIM_DRILL_REPERTOIRE, drillById, type SwimCarenciaCode } from "@/lib/ai/swim/technique-drills";
import { WARMUP_VOLUME_FLOOR_M } from "@/lib/ai/swim/session-validity";
import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { remedirPropuesta } from "./editar-propuesta";
import { leerPedido, type Pedido } from "./leer-pedido";
import { calentamientoDeDoctrina, marcoDeLaSesion, partesDeLaSesion } from "./marco";
import { editarLaSesion, leerLaSesion, sesionEnPantalla, textoDeLaSesion, type SesionPartida } from "./sesion-editable";
import {
  ACTIVACION_FINAL,
  BANDA_DE_EJERCICIOS,
  BANDA_DE_METROS_POR_FASE,
  EJERCICIOS_DEL_FOCO,
  FASE_SIN_DATO,
  FORMAS_EMBEBIDAS,
  MODO_DE_VARIACION_POR_DEFECTO,
  PASO_DE_METROS_DE_TECNICA,
  REPETICIONES_MAXIMAS_POR_EJERCICIO,
  SEMANAS_CON_EL_MISMO_FOCO,
  calentamientoConTecnica,
  escrituraDelEjercicio,
  faseDeLaTecnica,
  seLeeIgualEmbebido,
  tecnicaParaElPedido,
  ventanaDelFoco,
  type CalentamientoConTecnica,
  type FaseDeLaTecnica,
  type ModoDeVariacion,
  type TecnicaEnElPedido,
} from "./tecnica-en-el-calentamiento";
import { medirPrincipal, verificarPrincipal } from "./verificar";

const PATADA: TecnicaEnElPedido = { carencias: ["patada"], semilla: "2026-11-10" };
const AGARRE_Y_RESP: TecnicaEnElPedido = { carencias: ["agarre_codo_caido", "respiracion"], semilla: "2026-11-10" };
const ACTIVACION_TEXTO = `${ACTIVACION_FINAL.repeticiones}x${ACTIVACION_FINAL.largoM} ${ACTIVACION_FINAL.marca}`;
const FASES: FaseDeLaTecnica[] = ["base", "especifico", "puesta_a_punto"];

/** Los metros que el lector lee en una línea (natación). */
function metrosLeidos(texto: string): number | null {
  return medirPrincipal(texto, "natacion", null).total;
}

/** Días seguidos desde el 2-nov-2026 (lunes). */
function dia(n: number): string {
  return new Date(Date.UTC(2026, 10, 2) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Lo que el lector reconoce de un paso: todo menos la distancia. */
function sinDistancia(p: unknown): string {
  const resto: Record<string, unknown> = { ...(p as Record<string, unknown>) };
  delete resto.distance_m;
  return JSON.stringify(resto);
}

function pasos(texto: string) {
  const r = parseWorkoutDescription(texto, "natacion");
  expect(r.status, texto).toBe("parsed");
  return r.status === "parsed" ? r.structure!.steps : [];
}

/** Las invariantes de cualquier calentamiento con técnica. */
function cumple(c: CalentamientoConTecnica, cal: number, piscina: 25 | 50) {
  expect(c.suave + c.metros + c.activacion, c.texto).toBe(cal);
  expect(c.suave + c.activacion).toBeGreaterThanOrEqual(WARMUP_VOLUME_FLOOR_M);
  expect(c.suave % piscina).toBe(0);
  expect(c.metros % PASO_DE_METROS_DE_TECNICA[piscina]).toBe(0);
  expect(c.ejercicios.reduce((a, e) => a + e.metros, 0)).toBe(c.metros);
  for (const e of c.ejercicios) {
    expect(e.repeticiones).toBeGreaterThanOrEqual(1);
    expect(e.repeticiones).toBeLessThanOrEqual(REPETICIONES_MAXIMAS_POR_EJERCICIO);
    expect(e.repeticiones * e.largoM).toBe(e.metros);
    expect(metrosLeidos(e.texto), e.texto).toBe(e.metros);
  }
  // Ninguna repetición, ni ninguna parte, parte la piscina.
  for (const m of c.texto.matchAll(/(\d+)x(\d+)/g)) expect(Number(m[2]) % piscina, c.texto).toBe(0);
  for (const m of c.texto.matchAll(/(?:^|[\s-])(\d+) (?:TEC|PIES|BR|VML|Z1)/g)) expect(Number(m[1]) % piscina, c.texto).toBe(0);
  expect(parseWorkoutDescription(c.texto, "natacion").status, c.texto).toBe("parsed");
  expect(metrosLeidos(c.texto), c.texto).toBe(cal);
  const l = leerEntreno(c.texto, "natacion");
  expect(l.estado === "uno" && l.ambar, c.texto).toBe(false);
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

  it("con el bloque del hueco: la fase (su banda) y la ventana del foco viajan en el pedido", () => {
    const t = { grupo: { nombre: "Máster", tecnica: { carencias: ["patada" as const], nota: null }, delMesociclo: false }, atleta: null };
    expect(tecnicaParaElPedido(t, "2026-11-10", { fase: "build", bloqueId: "m1", semana: 2 }, "2026-11-10")).toEqual({
      carencias: ["patada"],
      semilla: "2026-11-10",
      fase: "especifico",
      ventana: "m1:0",
    });
    // Sin bloque, con fecha: sin fase (la banda media) y la ventana por semanas del año.
    const sinBloque = tecnicaParaElPedido(t, "2026-11-10", null, "2026-11-10")!;
    expect(sinBloque.fase).toBeUndefined();
    expect(sinBloque.ventana).toMatch(/^s\d+$/);
  });
});

describe("la fase del bloque da la banda (19-oct: «según fase»)", () => {
  it("base, mantenimiento y transición → base; específico → específico; pico y descarga → puesta a punto; sin fase, nada", () => {
    expect(faseDeLaTecnica("base")).toBe("base");
    expect(faseDeLaTecnica("maintenance")).toBe("base");
    expect(faseDeLaTecnica("transition")).toBe("base");
    expect(faseDeLaTecnica("build")).toBe("especifico");
    expect(faseDeLaTecnica("peak")).toBe("puesta_a_punto");
    expect(faseDeLaTecnica("taper")).toBe("puesta_a_punto");
    expect(faseDeLaTecnica(null)).toBeNull();
  });

  it("las bandas: más en base (hasta 600), menos en específico, mínimo en puesta a punto; sin fase, la media", () => {
    expect(BANDA_DE_METROS_POR_FASE.base.max).toBe(600);
    expect(BANDA_DE_METROS_POR_FASE.base.min).toBeGreaterThan(BANDA_DE_METROS_POR_FASE.especifico.min);
    expect(BANDA_DE_METROS_POR_FASE.especifico.max).toBeGreaterThan(BANDA_DE_METROS_POR_FASE.puesta_a_punto.max);
    expect(FASE_SIN_DATO).toBe("especifico");
  });

  it("cada calentamiento cae en la banda de su fase, y la media de base > específico > puesta a punto (25 y 50)", () => {
    for (const piscina of [25, 50] as const) {
      const media: Record<string, number> = {};
      for (const fase of [...FASES, null]) {
        const ms: number[] = [];
        for (let i = 0; i < 40; i++) {
          const c = calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...AGARRE_Y_RESP, semilla: dia(i), fase }, piscina, zona: "Z4" })!;
          const banda = BANDA_DE_METROS_POR_FASE[fase ?? FASE_SIN_DATO];
          expect(c.metros, `${fase} ${c.texto}`).toBeGreaterThanOrEqual(banda.min);
          expect(c.metros, `${fase} ${c.texto}`).toBeLessThanOrEqual(banda.max);
          expect(c.fase).toBe(fase);
          cumple(c, 1800, piscina);
          ms.push(c.metros);
        }
        media[String(fase)] = ms.reduce((a, b) => a + b, 0) / ms.length;
      }
      expect(media.base).toBeGreaterThan(media.especifico!);
      expect(media.especifico).toBeGreaterThan(media.puesta_a_punto!);
      expect(media.null).toBeGreaterThan(media.puesta_a_punto!);
      expect(media.null).toBeLessThan(media.base!);
    }
  }, 30_000); // ~1-2 s solo; bajo la carga de la suite entera pasaba de los 5 s por defecto (20-dic).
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
    // `REM` = remada / sculling (dictado 22-oct-2026): el sculling frontal ya
    // lleva su sigla.
    expect(de("sculling_frontal")).toBe("TEC REM TUBO");
    expect(de("patada_tabla")).toBe("PIES TABLA");
    expect(de("bilateral_3x3")).toBe("TEC RESP C3");
    expect(de("un_brazo")).toBe("TEC N1BZ");
    expect(de("catch_up")).toBe("TEC PM");
    // `BR`/`PULL` es el pull (dictado 2026-10-25); se escribe con la sigla que ES la palabra, como `PALAS`.
    expect(de("palas_longitud")).toBe("PULL PALAS");
    expect(de("patada_espalda_streamline")).toBe("PIES ESPALDA");
  });

  it("filtrado por material: lo que su escritura no nombra (paracaídas, banda) no entra", () => {
    expect(escrituraDelEjercicio(drillById("agarre_paracaidas")!)).toBeNull();
    expect(escrituraDelEjercicio(drillById("banda_tobillos")!)).toBeNull();
    // El pull-buoy SÍ lo nombra desde el 2026-10-25: es su `BR`.
    expect(escrituraDelEjercicio(drillById("pull_buoy_alineacion")!)).toBe("PULL");
  });

  it("escritura: PMD no se escribe como PM (el más largo gana) y VML se nada, sin TEC", () => {
    expect(escrituraDelEjercicio(drillById("punto_muerto_doble")!)).toBe("TEC PMD");
    expect(escrituraDelEjercicio(drillById("catch_up")!)).toBe("TEC PM");
    expect(escrituraDelEjercicio(drillById("gambrill")!)).toBe("TEC GAMBRILL");
    expect(escrituraDelEjercicio(drillById("virajes_muy_largos")!)).toBe("VML");
  });

  it("DESC (descompensado, 20-oct-2026) se escribe «DESC», sin TEC, y el lector lo lee entero, suelto y embebido", () => {
    expect(escrituraDelEjercicio(drillById("descompensado")!)).toBe("DESC");
    for (const texto of ["4x50 DESC", "4x100 25 DESC-75 Z1", '4x100/10" 75Z1-25DESC']) {
      expect(parseWorkoutDescription(texto, "natacion").status, texto).toBe("parsed");
    }
  });
});

describe("la FORMA: embebida con nado completo detrás, o suelta (19-oct: «mezcla de las dos»)", () => {
  it("el lector lee el ejercicio embebido IGUAL que suelto (mismo modo, ejercicio y material), y el nado en Z1", () => {
    const escrituras = [...new Set(SWIM_DRILL_REPERTOIRE.map(escrituraDelEjercicio).filter((e): e is string => e != null))];
    for (const piscina of [25, 50] as const) {
      let iguales = 0;
      for (const e of escrituras) {
        for (const f of FORMAS_EMBEBIDAS[piscina]) {
          if (!seLeeIgualEmbebido(e, f)) continue;
          iguales++;
          const [rep] = pasos(`4x${f.ejercicio + f.nado} ${f.ejercicio} ${e}-${f.nado} Z1`);
          const [suelto] = pasos(`4x50 ${e}`);
          expect(rep!.type).toBe("repeat");
          if (rep!.type !== "repeat" || suelto!.type !== "repeat") continue;
          expect(sinDistancia(rep.children?.[0]), e).toBe(sinDistancia(suelto.children?.[0]));
          expect(rep.children?.[1]).toMatchObject({ distance_m: f.nado, target: { zone: "Z1" } });
        }
      }
      // Casi todo su repertorio escrito se lee embebido.
      expect(iguales, `piscina ${piscina}`).toBeGreaterThan(escrituras.length * FORMAS_EMBEBIDAS[piscina].length * 0.7);
    }
  });

  it("el ejercicio va DELANTE del nado; detrás («75 Z1-25 TEC PUÑOS») el lector también lo lee en su 25 (desde el 28-oct)", () => {
    const [detras] = pasos("4x100 75 Z1-25 TEC PUÑOS");
    expect(detras!.type === "repeat" && detras!.children?.[1]).toMatchObject({ distance_m: 25, mode: "tecnica", note: "PUÑOS" });
    const [delante] = pasos("4x100 25 TEC PUÑOS-75 Z1");
    expect(delante!.type === "repeat" && delante!.children?.[0]).toMatchObject({ distance_m: 25, mode: "tecnica", note: "PUÑOS" });
  });

  it("salen las dos formas, la embebida más que la suelta, y cada serie se lee con sus metros y su ejercicio", () => {
    for (const piscina of [25, 50] as const) {
      const cuenta = { embebida: 0, suelta: 0 };
      for (const code of SWIM_CARENCIA_CODES) {
        for (let i = 0; i < 40; i++) {
          const c = calentamientoConTecnica({ calentamiento: 1800, tecnica: { carencias: [code], semilla: dia(i), ventana: `v${i}` }, piscina, zona: "Z4" });
          if (!c) continue;
          for (const e of c.ejercicios) {
            cuenta[e.forma]++;
            const [paso] = pasos(e.texto);
            const [suelto] = pasos(`4x50 ${e.escritura}`);
            expect(paso!.type).toBe("repeat");
            if (paso!.type !== "repeat" || suelto!.type !== "repeat") continue;
            expect(paso.reps).toBe(e.repeticiones);
            // El ejercicio se reconoce igual que escrito suelto.
            expect(sinDistancia(paso.children?.[0]), e.texto).toBe(sinDistancia(suelto.children?.[0]));
            expect(paso.children?.[0]).toMatchObject({ distance_m: e.ejercicioM });
            if (e.forma === "embebida") {
              expect(e.repeticiones).toBeGreaterThanOrEqual(2);
              expect(paso.children ?? []).toHaveLength(2);
              expect(e.ejercicioM).toBe(piscina);
              expect(e.texto).toMatch(new RegExp(`^\\d+x${e.largoM} ${e.ejercicioM} .+-${e.largoM - e.ejercicioM} Z1$`));
            } else {
              expect(paso.children ?? []).toHaveLength(1);
              expect(e.texto).toBe(`${e.repeticiones}x${e.largoM} ${e.escritura}`);
            }
          }
        }
      }
      expect(cuenta.embebida, `piscina ${piscina}`).toBeGreaterThan(0);
      expect(cuenta.suelta, `piscina ${piscina}`).toBeGreaterThan(0);
      expect(cuenta.embebida, `piscina ${piscina}`).toBeGreaterThan(cuenta.suelta);
    }
  });
});

describe("calentamientoConTecnica", () => {
  it("sin técnica (o sin carencias), el calentamiento de siempre", () => {
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: null })).toBeNull();
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: { carencias: [], semilla: "x" } })).toBeNull();
  });

  it("el ORDEN: suave → técnica → activación corta, que cierra justo antes de la serie", () => {
    for (const piscina of [25, 50] as const) {
      for (let i = 0; i < 20; i++) {
        const c = calentamientoConTecnica({ calentamiento: 1600, tecnica: { ...AGARRE_Y_RESP, semilla: dia(i) }, piscina, zona: "Z5" })!;
        expect(c.texto.startsWith(`${c.suave} Z1 + `), c.texto).toBe(true);
        expect(c.texto.endsWith(` + ${ACTIVACION_TEXTO}`), c.texto).toBe(true);
        expect(c.texto).toBe([`${c.suave} Z1`, ...c.ejercicios.map((e) => e.texto), ACTIVACION_TEXTO].join(" + "));
        const p = pasos(c.texto);
        expect(p[0]).toMatchObject({ type: "interval", distance_m: c.suave, target: { zone: "Z1" } });
        expect(p.at(-1)).toMatchObject({ type: "repeat", reps: ACTIVACION_FINAL.repeticiones, progression: { kind: "autorregulada" } });
        expect(p).toHaveLength(c.ejercicios.length + 2);
        expect(c.texto).not.toMatch(/progresivo/);
      }
    }
  });

  it("ejercicios del repertorio dirigidos a sus carencias, en una línea que el lector lee entera", () => {
    const c = calentamientoConTecnica({ calentamiento: 1800, tecnica: AGARRE_Y_RESP, zona: "Z4" })!;
    expect(c.ejercicios.length).toBeGreaterThanOrEqual(2);
    for (const e of c.ejercicios) {
      const d = drillById(e.id)!;
      expect(d, e.id).toBeTruthy();
      expect(d.carencias.some((x) => AGARRE_Y_RESP.carencias.includes(x)), e.id).toBe(true);
      expect(c.texto).toContain(e.texto);
    }
    // Cada carencia tiene su ejercicio.
    expect(c.ejercicios.some((e) => drillById(e.id)!.carencias.includes("agarre_codo_caido"))).toBe(true);
    expect(c.ejercicios.some((e) => drillById(e.id)!.carencias.includes("respiracion"))).toBe(true);
    cumple(c, 1800, 25);
  });

  it("determinista: misma semilla, mismo calentamiento; nunca Math.random", () => {
    const azar = vi.spyOn(Math, "random");
    for (const modo of ["foco_fijo", "cada_sesion"] as const) {
      const a = calentamientoConTecnica({ calentamiento: 1800, tecnica: PATADA, zona: "Z4", modo });
      expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...PATADA }, zona: "Z4", modo })).toEqual(a);
    }
    expect(azar).not.toHaveBeenCalled();
  });

  it("los metros: el calentamiento no crece, se reparte (suave + técnica + activación = el de su doctrina)", () => {
    for (const nivel of [1, 4, 7, 10]) {
      for (const fase of [...FASES, null]) {
        const cal = calentamientoDeDoctrina("natacion", "Z4", nivel);
        const c = calentamientoConTecnica({ calentamiento: cal, tecnica: { ...PATADA, fase }, zona: "Z4" })!;
        cumple(c, cal, 25);
      }
    }
  });

  it("piscina de 25 y de 50: todo múltiplo del largo, para cada carencia, nivel, fase, modo y semilla", () => {
    for (const piscina of [25, 50] as const) {
      for (const code of SWIM_CARENCIA_CODES) {
        for (const nivel of [1, 10]) {
          for (const fase of [...FASES, null]) {
            for (const modo of ["foco_fijo", "cada_sesion"] as const) {
              for (const semilla of ["2026-11-10", "2026-11-11", "2026-12-01"]) {
                const cal = calentamientoDeDoctrina("natacion", "Z2", nivel);
                const c = calentamientoConTecnica({ calentamiento: cal, tecnica: { carencias: [code], semilla, fase }, piscina, zona: "Z2", modo });
                expect(c, `${code} ${piscina}`).not.toBeNull();
                cumple(c!, cal, piscina);
                if (piscina === 50) for (const e of c!.ejercicios) expect(e.ejercicioM).toBe(50);
              }
            }
          }
        }
      }
    }
    // Exhaustivo: 1-4 s en solitario y por encima de los 5 s por defecto con la
    // batería entera en paralelo (falló así dos veces el 26-oct-2026).
  }, 30_000);

  it("si lo que no es técnica bajaría del piso, la técnica encoge; si no cabe nada, el de siempre", () => {
    const corto = calentamientoConTecnica({ calentamiento: 600, tecnica: PATADA })!;
    expect(corto.suave + corto.activacion).toBe(WARMUP_VOLUME_FLOOR_M);
    expect(corto.metros).toBe(200);
    expect(calentamientoConTecnica({ calentamiento: WARMUP_VOLUME_FLOOR_M, tecnica: PATADA })).toBeNull();
  });

  it("uno por carencia hasta el tope, y nunca más de 3 ejercicios", () => {
    const tres: TecnicaEnElPedido = { carencias: ["patada", "respiracion", "rolido_cadera"], semilla: "" };
    for (let i = 0; i < 30; i++) {
      for (const t of [PATADA, AGARRE_Y_RESP, tres]) {
        const c = calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...t, semilla: dia(i) }, zona: "Z4" })!;
        expect(c.ejercicios.length).toBeGreaterThanOrEqual(Math.min(t.carencias.length, BANDA_DE_EJERCICIOS.max));
        expect(c.ejercicios.length).toBeLessThanOrEqual(BANDA_DE_EJERCICIOS.max);
      }
    }
  });
});

describe("la VARIACIÓN (19-oct: «las dos»): foco fijo que rota, o cada sesión", () => {
  const mismoFoco = (modo: ModoDeVariacion, carencias: SwimCarenciaCode[], ventana: string | null, zona = "Z4", semanas = SEMANAS_CON_EL_MISMO_FOCO) =>
    // Dos sesiones por semana del mismo tipo (martes y jueves) durante la ventana.
    Array.from({ length: semanas * 2 }, (_, i) => dia(Math.floor(i / 2) * 7 + (i % 2 === 0 ? 1 : 3))).map(
      (semilla) => calentamientoConTecnica({ calentamiento: 1800, tecnica: { carencias, semilla, ventana, fase: "especifico" }, zona, modo })!,
    );

  it("el modo por defecto es el foco fijo", () => {
    expect(MODO_DE_VARIACION_POR_DEFECTO).toBe("foco_fijo");
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: PATADA })!.modo).toBe("foco_fijo");
  });

  it("foco fijo: durante la ventana, los ejercicios salen siempre del mismo foco (como mucho EJERCICIOS_DEL_FOCO) y ROTAN entre sesiones", () => {
    let rotaAlguna = false;
    for (const code of SWIM_CARENCIA_CODES) {
      const bs = mismoFoco("foco_fijo", [code], "m1:0");
      const usados = new Set(bs.flatMap((b) => b.ejercicios.map((e) => e.id)));
      expect(usados.size, code).toBeLessThanOrEqual(EJERCICIOS_DEL_FOCO);
      const combinaciones = new Set(bs.map((b) => b.ejercicios.map((e) => e.id).sort().join(",")));
      if (combinaciones.size > 1) rotaAlguna = true;
    }
    expect(rotaAlguna).toBe(true);
  });

  it("foco fijo: sesiones consecutivas del mismo tipo no repiten siempre lo mismo (rotación con el día)", () => {
    const bs = mismoFoco("foco_fijo", ["agarre_codo_caido"], "m1:0");
    expect(new Set(bs.map((b) => b.texto)).size).toBeGreaterThan(1);
  });

  it("foco fijo: otra ventana (o otro tipo de sesión), otro foco; la misma ventana, el mismo", () => {
    const focoDe = (ventana: string, zona = "Z4") =>
      [...new Set(mismoFoco("foco_fijo", ["agarre_codo_caido"], ventana, zona).flatMap((b) => b.ejercicios.map((e) => e.id)))].sort().join(",");
    expect(focoDe("m1:0")).toBe(focoDe("m1:0"));
    const ventanas = new Set(Array.from({ length: 12 }, (_, i) => focoDe(`m${i}:0`)));
    expect(ventanas.size).toBeGreaterThan(1);
    const tipos = new Set(["Z2", "Z3", "Z4", "Z5", "Z6", "Z8"].map((z) => focoDe("m1:0", z)));
    expect(tipos.size).toBeGreaterThan(1);
  });

  it("la ventana: las semanas 1-4 del bloque comparten foco y la 5 empieza otro; sin bloque, por semanas del año", () => {
    const v = (semana: number) => ventanaDelFoco({ fase: "base", bloqueId: "m1", semana }, null);
    expect(new Set([1, 2, 3, 4].map(v)).size).toBe(1);
    expect(v(5)).not.toBe(v(4));
    expect(ventanaDelFoco({ fase: "base", bloqueId: "m2", semana: 1 }, null)).not.toBe(v(1));
    expect(ventanaDelFoco(null, "2026-11-10")).toBe(ventanaDelFoco(null, "2026-11-12"));
    expect(ventanaDelFoco(null, "2026-11-10")).not.toBe(ventanaDelFoco(null, "2027-03-10"));
    expect(ventanaDelFoco(null, null)).toBeNull();
    expect(ventanaDelFoco(null, "natación 3000 m Z2")).toBeNull();
  });

  it("cada sesión (el modo alternativo): más variedad que el foco fijo en la misma ventana", () => {
    for (const code of ["patada", "agarre_codo_caido"] as const) {
      const fijo = new Set(mismoFoco("foco_fijo", [code], "m1:0").flatMap((b) => b.ejercicios.map((e) => e.id)));
      const cada = new Set(mismoFoco("cada_sesion", [code], "m1:0", "Z4", 8).flatMap((b) => b.ejercicios.map((e) => e.id)));
      expect(cada.size, code).toBeGreaterThan(fijo.size);
    }
    expect(calentamientoConTecnica({ calentamiento: 1800, tecnica: { ...PATADA, modo: "cada_sesion" } })!.modo).toBe("cada_sesion");
  });

  it("cada sesión: PMD, GAMBRILL, VML y DESC entran en el bloque con SU abreviatura y el lector los lee", () => {
    const vistos = new Set<string>();
    for (const code of SWIM_CARENCIA_CODES) {
      for (let i = 0; i < 60; i++) {
        const b = calentamientoConTecnica({ calentamiento: 1800, tecnica: { carencias: [code], semilla: dia(i) }, piscina: 25, zona: "Z4", modo: "cada_sesion" })!;
        for (const e of b.ejercicios) if (["punto_muerto_doble", "gambrill", "virajes_muy_largos", "descompensado"].includes(e.id)) vistos.add(`${e.id}=${e.escritura}`);
        expect(parseWorkoutDescription(b.texto, "natacion").status, b.texto).toBe("parsed");
      }
    }
    expect([...vistos].sort()).toEqual(["descompensado=DESC", "gambrill=TEC GAMBRILL", "punto_muerto_doble=TEC PMD", "virajes_muy_largos=VML"]);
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
      // El tipo de sesión es la zona de la principal.
      expect(con.tecnica).toEqual(calentamientoConTecnica({ calentamiento: sin.calentamiento, tecnica: PATADA, piscina, zona: "Z2" }));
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
      expect(con.marco?.tecnica?.texto).toMatch(/^\d+ Z1 \+ \d+x(25|50|100) \S+.* \+ 4x50 PROG 1-4$/);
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
    expect(r.partes.antes.at(-1)).toMatch(/^\d+ Z1 \+ .* \+ 4x50 PROG 1-4$/);
    expect(r.total).toBe(r.marco!.total);
    expect(r.ok).toBe(true);
  });

  it("«Poner» guarda el marco con la técnica aunque no lo toque; sin técnica, como siempre (el calculado)", () => {
    const calculada: SesionPartida = { antes: ["1000 Z1 + 4x100 25 PIES TABLA-75 Z1 + 4x50 PROG 1-4"], principal: "8x100Z2", despues: ["600 Z1-Z2"] };
    expect(leerLaSesion(calculada, calculada).marco).toBeNull();
    expect(leerLaSesion(calculada, calculada, { guardarElMarco: true }).marco).toEqual({ antes: calculada.antes, despues: calculada.despues });
  });

  it("el marco que él editó manda: aunque el calculado cambie (otra técnica, otra principal), lo suyo se queda", () => {
    const calculada: SesionPartida = { antes: ["1000 Z1 + 4x100 25 PIES TABLA-75 Z1 + 4x50 PROG 1-4"], principal: "8x100Z2", despues: [] };
    const editada = editarLaSesion(calculada, null, ["1000 suave + 8x50 PUÑOS", "8x100Z2"].join("\n"));
    expect(editada.antesTocado).toBe(true);
    const otraCalculada: SesionPartida = { antes: ["1000 Z1 + 3x50 TEC TUBO + 4x50 TEC PM + 4x50 PROG 1-4"], principal: "8x100Z2", despues: [] };
    const enPantalla = sesionEnPantalla(otraCalculada, editada);
    expect(textoDeLaSesion(enPantalla)).toBe("1000 suave + 8x50 PUÑOS\n8x100Z2");
    expect(leerLaSesion(enPantalla, otraCalculada, { guardarElMarco: true }).marco?.antes).toEqual(["1000 suave + 8x50 PUÑOS"]);
  });
});
