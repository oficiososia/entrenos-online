import { describe, expect, it } from "vitest";

import {
  leerCoordenadaDelTitulo,
  normalizarSufijo,
  SUFIJO_OBJETIVO_CONFIRMADO,
} from "@/lib/workouts/tp-title-coordinate";

/** Todos los títulos de este fichero son SUYOS, verbatim de sus exports. */

describe("leerCoordenadaDelTitulo — la gramática del título", () => {
  it("lee la coordenada entera de un título suyo", () => {
    const c = leerCoordenadaDelTitulo("10N.TOP-Z6.D.A");
    expect(c).not.toBeNull();
    expect(c!.level).toBe(10);
    expect(c!.peldano).toBe(10); // TOP es el DÉCIMO, no el undécimo
    expect(c!.zoneCode).toBe("Z6");
    expect(c!.objectiveCode).toBe("desarrollo_activar");
    expect(c!.falta).toEqual([]);
  });

  it("TOP es el peldaño 10 y no otro: si fallara, fallarían diez casillas por celda", () => {
    for (const n of [1, 5, 10]) {
      expect(leerCoordenadaDelTitulo(`${n}N.TOP-Z6.D.A`)!.peldano).toBe(10);
      expect(leerCoordenadaDelTitulo(`${n}N.TOP-Z6.D.A`)!.level).toBe(n);
    }
  });

  it("lee los peldaños 1..9 tal cual", () => {
    for (const p of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(leerCoordenadaDelTitulo(`4N.${p}-Z6.D.A`)!.peldano).toBe(p);
    }
  });

  it("la ortografía de la carpeta (`D-AR`) cae en el mismo objetivo que `D.A`", () => {
    expect(leerCoordenadaDelTitulo("3N.2-Z6.D-AR")!.objectiveCode).toBe("desarrollo_activar");
    expect(leerCoordenadaDelTitulo("3N.2-Z6.D.A")!.objectiveCode).toBe("desarrollo_activar");
  });

  it("`D.MA` sí se conoce: lo confirmó él el 2026-08-24", () => {
    expect(leerCoordenadaDelTitulo("6N.1-Z6.D.MA")!.objectiveCode).toBe("desarrollo_habilidad");
  });

  it("NO ADIVINA un sufijo que no conoce: lo devuelve tal cual y lo declara pendiente", () => {
    // `-M.` se ve en los nombres de sus carpetas y NADIE ha dicho aún qué
    // objetivo es. Mapearlo a ojo metería cien entrenos en la celda equivocada.
    const c = leerCoordenadaDelTitulo("6N.1-Z6.M")!;
    expect(c.objectiveSuffix).toBe("M");
    expect(c.objectiveCode).toBeNull();
    expect(c.falta).toContain("no sabemos qué objetivo es «M»");
    // Y lo demás sí se ha leído: solo falta el objetivo.
    expect(c.level).toBe(6);
    expect(c.peldano).toBe(1);
    expect(c.zoneCode).toBe("Z6");
  });

  it("un título sin sufijo (21 de sus 96) dice que falta el objetivo, no se lo inventa", () => {
    const c = leerCoordenadaDelTitulo("5N.1-Z8")!;
    expect(c.level).toBe(5);
    expect(c.peldano).toBe(1);
    expect(c.zoneCode).toBe("Z8");
    expect(c.objectiveSuffix).toBe("");
    expect(c.objectiveCode).toBeNull();
    expect(c.falta).toContain("el título no dice el objetivo");
  });

  it("un título que no lo intenta devuelve null, que no es lo mismo que roto", () => {
    for (const t of ["Rodaje suave", "Z1", "Running", "transicion", "Criterium #3", ""]) {
      expect(leerCoordenadaDelTitulo(t)).toBeNull();
    }
  });

  it("un peldaño fuera de 1..10 se declara, no se recorta", () => {
    // `workouts_variation_index_check` ata el peldaño a 1..10: colar un 12
    // reventaría la escritura con un error de base de datos ilegible.
    const c = leerCoordenadaDelTitulo("4N.12-Z6.D.A")!;
    expect(c.peldano).toBeNull();
    expect(c.falta.join(" ")).toContain("se sale de 1–10");
  });

  it("un nivel fuera de N1..N10 se declara", () => {
    const c = leerCoordenadaDelTitulo("14N.1-Z6.D.A")!;
    expect(c.level).toBeNull();
    expect(c.falta.join(" ")).toContain("se sale de N1–N10");
  });

  it("una zona que no existe se declara", () => {
    const c = leerCoordenadaDelTitulo("4N.1-Z9.D.A")!;
    expect(c.zoneCode).toBeNull();
    expect(c.falta.join(" ")).toContain("no existe");
  });
});

describe("el objetivo en PREFIJO — sus exports del 2026-08-24", () => {
  it("lee la coordenada de un título con prefijo y sin sufijo", () => {
    const c = leerCoordenadaDelTitulo("M.1N.1-Z6.")!;
    expect(c.level).toBe(1);
    expect(c.peldano).toBe(1);
    expect(c.zoneCode).toBe("Z6");
    expect(c.objectivePrefix).toBe("M");
    expect(c.objectiveSuffix).toBe("");
    expect(c.objectiveToken).toBe("M");
    // El punto final de `Z6.` no es un sufijo vacío mal leído: no hay sufijo.
    expect(c.falta).toContain("no sabemos qué objetivo es «M»");
  });

  it("EL PREFIJO MANDA sobre el sufijo, y se dice cuál se ha usado", () => {
    const c = leerCoordenadaDelTitulo("M.1N.3-Z6.D.A")!;
    expect(c.objectivePrefix).toBe("M");
    expect(c.objectiveSuffix).toBe("D.A");
    expect(c.objectiveToken).toBe("M");
    // Y NO cae en `desarrollo_activar`, que es donde lo mandaría el sufijo:
    // esa es la celda equivocada, y 96 de esos 98 pisarían contenido bueno.
    expect(c.objectiveCode).toBeNull();
    expect(c.avisoObjetivo).toBe(
      "el título trae «M.» delante y «D.A» detrás: se usa «M.», el de delante",
    );
  });

  it("`M` NO está confirmado: se pregunta, no se adivina", () => {
    // 96 de sus 98 son byte a byte lo que hay en `ciclismo · Z6 · mantenimiento`.
    // Evidencia fuerte no es lo mismo que dicho por él.
    expect(leerCoordenadaDelTitulo("M.6N.1-Z6.")!.objectiveCode).toBeNull();
    expect(leerCoordenadaDelTitulo("M.10N.TOP-Z6.D.A")!.objectiveCode).toBeNull();
  });

  it("el prefijo no se come el nivel ni el peldaño", () => {
    const c = leerCoordenadaDelTitulo("M.10N.TOP-Z6.D.A")!;
    expect(c.level).toBe(10);
    expect(c.peldano).toBe(10);
    expect(c.zoneCode).toBe("Z6");
  });

  it("sin prefijo NO hay aviso, y el sufijo sigue mandando como siempre", () => {
    const c = leerCoordenadaDelTitulo("10N.TOP-Z6.D.A")!;
    expect(c.objectivePrefix).toBe("");
    expect(c.objectiveToken).toBe("D.A");
    expect(c.objectiveCode).toBe("desarrollo_activar");
    expect(c.avisoObjetivo).toBeNull();
  });

  it("si prefijo y sufijo dicen lo MISMO no se avisa de nada", () => {
    expect(leerCoordenadaDelTitulo("DA.4N.2-Z6.D.A")!.avisoObjetivo).toBeNull();
  });

  it("el prefijo es corto y con punto: una palabra suelta no se convierte en objetivo", () => {
    // Con un prefijo ancho («letras hasta el primer separador»), «Bici. 3N…»
    // se leería como objetivo «BICI» y habría que preguntárselo. No entra.
    for (const t of ["Bici. 3N.1-Z6", "Rodaje suave", "Serie larga 4N.1-Z6"]) {
      expect(leerCoordenadaDelTitulo(t)).toBeNull();
    }
  });
});

describe("normalizarSufijo", () => {
  it("quita separadores y sube a mayúsculas", () => {
    expect(normalizarSufijo("D.A")).toBe("DA");
    expect(normalizarSufijo("d-ar")).toBe("DAR");
    expect(normalizarSufijo("D.MA")).toBe("DMA");
    expect(normalizarSufijo("")).toBe("");
  });
});

describe("SUFIJO_OBJETIVO_CONFIRMADO — la tabla corta a propósito", () => {
  it("solo lleva lo confirmado con evidencia", () => {
    // Si esta lista crece, que sea porque ÉL lo ha dicho — no porque un sufijo
    // se pareciera a un objetivo.
    expect(Object.keys(SUFIJO_OBJETIVO_CONFIRMADO).sort()).toEqual(["DA", "DAR", "DMA"]);
  });

  it("no contiene `M` ni los `-D-…` de sus carpetas, que nadie ha confirmado", () => {
    expect(SUFIJO_OBJETIVO_CONFIRMADO["M"]).toBeUndefined();
    expect(SUFIJO_OBJETIVO_CONFIRMADO["DPR"]).toBeUndefined();
  });
});
