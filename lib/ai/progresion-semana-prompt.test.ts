/**
 * El prompt de la progresión de la semana: el MISMO del banco (los
 * `prompt-K.md` de scripts/eval/_bucle/progresion salen de aquí) y el de
 * «Revisar con IA». Se mira su forma, no se llama a ningún modelo.
 */
import { describe, expect, it } from "vitest";

import type { SesionDelBanco } from "@/lib/periodization/evaluar-progresion-semana";
import { PARAMETROS_DE_TENDENCIA, TECHO_MEDIDO } from "@/lib/periodization/progresar-por-tendencia";
import { DOCTRINA, ESQUEMA, hm, objetivoDeLaSemana, promptDeLaProgresion, type EntradaDelPrompt, type SemanaDelPrompt } from "./progresion-semana-prompt";

const semana = (lunes: string, tipo: string, textos: string[]): SemanaDelPrompt => ({
  lunes,
  tipo,
  horasResistencia: textos.length,
  sesiones: textos.map((texto, i) => ({ dia: i + 1, disciplina: "carrera", texto, duracion_s: 3600, distancia_m: null })),
});

const ENTRADA: EntradaDelPrompt = {
  historia: [semana("2026-10-05", "CARGA", ["50'Z1"]), semana("2026-10-12", "CARGA", ["55'Z1"])],
  n: semana("2026-10-19", "CARGA", ["60'Z1", "15'Z1 6x4'Z4/2'Z1 10'Z1"]),
  siguiente: {
    lunes: "2026-10-26",
    tipo: "IMPACTO",
    mismoBloque: true,
    objetivo: { total: 2.2, porDisciplina: { carrera: 2.2 }, explicacion: "el mapa de temporada del grupo pide ×1,100 sobre lo que puso él en la semana N" },
  },
};

describe("promptDeLaProgresion", () => {
  it("lleva, en su orden: el encargo, la doctrina, la historia de la más antigua a la N, la N+1 y el esquema estricto", () => {
    const p = promptDeLaProgresion(ENTRADA);
    const orden = [
      "# Propón la semana siguiente del plan del grupo\n",
      "## La doctrina del entrenador",
      "## Su notación (TrainingPeaks)",
      "### Semana N−2 — lunes 2026-10-05 · CARGA",
      "### Semana N−1 — lunes 2026-10-12 · CARGA",
      "### Semana N (la que se progresa) — lunes 2026-10-19",
      "## La semana N+1 que tienes que proponer",
      "## Formato de la respuesta (estricto)",
    ].map((t) => p.indexOf(t));
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(p).toContain(DOCTRINA);
    expect(p.endsWith(ESQUEMA + "\n")).toBe(true);
    expect(p).toContain("- Lunes **2026-10-26**, tipo **IMPACTO** (el pico del bloque: la calidad sube un paso).");
    expect(p).toContain("**Mismo bloque** que la N");
    expect(p).toContain("**Objetivo de horas de resistencia (nado + bici + carrera): 2h12** (carrera 2h12); la N tuvo 2h00.");
    // Sin la propuesta del código, no hay sección del motor; en el banco, el título lleva el caso.
    expect(p).not.toContain("## La propuesta del motor");
    expect(promptDeLaProgresion({ ...ENTRADA, caso: 7 })).toContain("# Propón la semana siguiente del plan del grupo (caso 7)\n");
  });

  it("los techos de la doctrina salen de las constantes medidas, no copiados a mano", () => {
    expect(DOCTRINA).toContain(`bici **+${TECHO_MEDIDO.ciclismo.corta * 100} %** las cortas`);
    expect(DOCTRINA).toContain(`natación **+${TECHO_MEDIDO.natacion.corta * 100} %** (en metros)`);
  });

  it("la tendencia y el punto medio del bloque nuevo (7-nov-2026) salen de sus parámetros", () => {
    expect(DOCTRINA).toContain(`si subió el mismo número ${PARAMETROS_DE_TENDENCIA.rachaParaSubir} semanas seguidas`);
    expect(DOCTRINA).toContain("repite el paso MENOR");
    expect(DOCTRINA).toContain(`va al **punto medio** (el ${PARAMETROS_DE_TENDENCIA.fraccionDelBloqueNuevo * 100} % del camino de la base al impacto)`);
    expect(DOCTRINA).not.toContain("se arranca desde la base");
    const p = promptDeLaProgresion({ ...ENTRADA, siguiente: { ...ENTRADA.siguiente, tipo: "CARGA", mismoBloque: false } });
    expect(p).toContain("**Bloque nuevo**: tras una descarga, al punto medio entre la base del bloque anterior y su impacto");
    expect(DOCTRINA).toContain("10. **Bloque nuevo tras una descarga**");
  });

  it("con la propuesta del código (la variante híbrida), la pide revisar y la enseña con su `cambio`", () => {
    const p = promptDeLaProgresion(ENTRADA, [{ dia: 1, disciplina: "carrera", texto: "65'Z1", duracion_s: 3900, distancia_m: null, cambio: "racha" }]);
    const i = p.indexOf("## La propuesta del motor (código)");
    expect(i).toBeGreaterThan(p.indexOf("## La semana N+1 que tienes que proponer"));
    expect(i).toBeLessThan(p.indexOf("## Formato de la respuesta"));
    expect(p).toContain("**Revísala: quédate con lo que esté bien y corrige lo que no siga su doctrina.**");
    expect(p).toContain("- **dia 1 (lunes) · carrera** · duracion_s 3900 (65') · distancia_m null · cambio: racha\n\n  ```\n  65'Z1\n  ```");
  });

  it("las sesiones que se quedan por cambios individuales van como FIJAS: suman horas y no se proponen (Adarraga 9-nov, 3-nov)", () => {
    const codigo: SesionDelBanco[] = [{ dia: 1, disciplina: "carrera", texto: "65'Z1", duracion_s: 3900, distancia_m: null, cambio: "racha" }];
    const fijas: SesionDelBanco[] = [{ dia: 3, disciplina: "carrera", texto: `12' Z1\n4x30" Progresivos`, duracion_s: 1800, distancia_m: null }];
    const p = promptDeLaProgresion(ENTRADA, codigo, fijas);
    const i = p.indexOf("## Sesiones de la N+1 que ya están fijadas");
    expect(i).toBeGreaterThan(p.indexOf("## La propuesta del motor (código)"));
    expect(i).toBeLessThan(p.indexOf("## Formato de la respuesta"));
    expect(p).toContain("Suman 0h30 al objetivo de horas. **No las incluyas en tu respuesta**");
    expect(p).toContain("- **dia 3 (miércoles) · carrera** · duracion_s 1800 (30')");
    // Sin fijas, el prompt es el de siempre (el del banco).
    expect(promptDeLaProgresion(ENTRADA, codigo, [])).toBe(promptDeLaProgresion(ENTRADA, codigo));
  });
});

describe("objetivoDeLaSemana", () => {
  const n = [
    { dia: 1, disciplina: "carrera" as const, texto: "60'Z1", duracion_s: 3600, distancia_m: null },
    { dia: 2, disciplina: "ciclismo" as const, texto: "120'Z1", duracion_s: 7200, distancia_m: null },
    { dia: 3, disciplina: "natacion" as const, texto: "10x100", duracion_s: null, distancia_m: 2000 },
  ];

  it("con el mapa de las dos semanas: lo suyo de la N por la razón del mapa, disciplina a disciplina", () => {
    const o = objetivoDeLaSemana({
      sesionesDeN: n,
      mapaN: { natacion: 1, ciclismo: 4, carrera: 2 },
      mapaS: { natacion: 1, ciclismo: 4.4, carrera: 2.2 },
      tipoN: "CARGA",
      tipoS: "CARGA",
      mismoBloque: true,
    });
    expect(o).toMatchObject({ fuente: "mapa", porDisciplina: { natacion: 0.5, ciclismo: 2.2, carrera: 1.1 }, total: 3.8 });
    expect(o.explicacion).toBe("el mapa de temporada del grupo pide ×1,086 sobre lo que puso él en la semana N");
  });

  it("sin mapa: estimado con la rampa (+4 % en el mismo bloque)", () => {
    const o = objetivoDeLaSemana({ sesionesDeN: n, tipoN: "CARGA", tipoS: "CARGA", mismoBloque: true });
    expect(o.fuente).toBe("estimado");
    expect(o.total).toBeCloseTo(3.5 * 1.04, 1);
    expect(o.explicacion).toContain("+4 % de rampa en el mismo bloque");
  });

  it("bloque nuevo con su bloque anterior conocido (caso 11): el total es el punto medio de su base y su impacto, repartido como el mapa", () => {
    const o = objetivoDeLaSemana({
      sesionesDeN: n,
      mapaN: { natacion: 1, ciclismo: 4, carrera: 2 },
      mapaS: { natacion: 1, ciclismo: 4.4, carrera: 2.2 },
      tipoN: "IMPACTO",
      tipoS: "CARGA",
      mismoBloque: false,
      puntoMedio: { baseS: 32097, impactoS: 40513 },
    });
    expect(o).toMatchObject({ fuente: "punto_medio", total: 10.08 });
    expect(o.porDisciplina.ciclismo! / o.porDisciplina.carrera!).toBeCloseTo(2, 1);
    expect(o.explicacion).toBe("bloque nuevo: el punto medio entre la base del bloque anterior (8h55) y su impacto (11h15)");
  });

  it("hm escribe las horas como él", () => {
    expect(hm(12.2)).toBe("12h12");
    expect(hm(2)).toBe("2h00");
  });
});
