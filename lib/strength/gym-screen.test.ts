import { describe, expect, it } from "vitest";

import { STRENGTH_CATALOG } from "./catalog";
import {
  calcularCobertura,
  codigosSoloEnElCodigo,
  componerVistaGimnasio,
  divergenciasConElCodigo,
  quienElige,
  resumirCatalogo,
  textoDeDosis,
  type GymExerciseRowLike,
} from "./gym-screen";

/**
 * Filas «como si vinieran de la base». Se generan desde el catálogo del código
 * a propósito: el 2026-08-26 se midió que la base y `catalog.ts` son
 * IDÉNTICOS en los 39 (paginado, service-role), así que esto reproduce la
 * población real sin pedir red. Los tests que necesitan divergencia la
 * introducen a mano.
 */
function filasComoLaBase(over?: Partial<GymExerciseRowLike>[]): GymExerciseRowLike[] {
  const base = STRENGTH_CATALOG.map((e, i) => ({
    id: i + 1,
    code: e.code,
    name: e.name,
    pattern: e.pattern as string,
    priority: e.priority as number,
    equipment: e.equipment as string,
    regimen: e.regimen,
    phases: [...e.phases] as string[],
    note: e.note ?? null,
    // Los 3 huecos deliberados del seed van sin media; el resto con.
    media_url: ["skipping_alto", "bird_dog", "tiron_gomas_nado"].includes(e.code)
      ? null
      : `https://ejemplo/${e.code}.jpg`,
  }));
  for (const patch of over ?? []) {
    const idx = base.findIndex((r) => r.code === patch.code);
    if (idx >= 0) base[idx] = { ...base[idx]!, ...patch } as GymExerciseRowLike;
  }
  return base;
}

describe("componerVistaGimnasio — las tres poblaciones no son la misma", () => {
  it("fuerza máxima: llevan la fase > elegibles > los que coloca", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    expect(v.poblaciones.total).toBe(39);
    // Medido contra la base el 2026-08-26 y contra el motor ejecutado.
    expect(v.poblaciones.llevanLaFase).toBe(22);
    expect(v.poblaciones.elegibles).toBe(16);
    expect(v.poblaciones.coloca).toBe(4);
    expect(v.poblaciones.llevanLaFase).toBeGreaterThan(v.poblaciones.elegibles);
    expect(v.poblaciones.elegibles).toBeGreaterThan(v.poblaciones.coloca);
  });
});

describe("componerVistaGimnasio — el papel sale del motor, no de la prioridad", () => {
  it("en fuerza máxima el principal es la sentadilla y el peso muerto es accesorio", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const todas = v.grupos.flatMap((g) => g.filas);
    const sentadilla = todas.find((f) => f.ex.code === "sentadilla_trasera")!;
    const pesoMuerto = todas.find((f) => f.ex.code === "peso_muerto")!;
    expect(sentadilla.papel.kind).toBe("principal");
    expect(pesoMuerto.papel.kind).toBe("accesorio");
  });

  it("la dominada declara fuerza máxima pero esa fase no llena tracción: no entra", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const dominada = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "dominada")!;
    expect(dominada.ex.phases).toContain("mxs");
    expect(dominada.papel).toEqual({ kind: "no-entra", motivo: "patron-fuera-de-la-fase" });
  });

  it("un P3 que declara la fase y cuyo patrón sí entra queda como «solo a mano»", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const nordico = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "curl_femoral_nordico")!;
    expect(nordico.ex.priority).toBe(3);
    expect(nordico.papel).toEqual({ kind: "no-entra", motivo: "no-auto" });
  });

  it("los suplentes van numerados desde el 2.º, en el orden en que el motor los miraría", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const rodilla = v.grupos.find((g) => g.pattern === "rodilla_dominante")!;
    const suplentes = rodilla.filas
      .filter((f) => f.papel.kind === "suplente")
      .map((f) => (f.papel as { puesto: number }).puesto);
    expect(suplentes).toEqual([...suplentes].sort((a, b) => a - b));
    expect(suplentes[0]).toBe(2);
    expect(rodilla.coloca).toBe(1);
    expect(rodilla.elegibles).toBe(4);
  });
});

describe("componerVistaGimnasio — la dosis NO se inventa", () => {
  it("el principal trae la dosis del motor y está marcada como suya", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const sentadilla = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "sentadilla_trasera")!;
    expect(sentadilla.dosis).toEqual({ texto: "4 × 5 · 80 % 1RM · R 2m30", pct1rm: 80, esLaSuya: true });
  });

  it("un suplente con el mismo régimen copia la casilla; nunca se marca como suya", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const prensa = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "prensa_piernas")!;
    expect(prensa.papel.kind).toBe("suplente");
    expect(prensa.dosis?.esLaSuya).toBe(false);
    expect(prensa.dosis?.texto).toBe("4 × 5 · 80 % 1RM · R 2m30");
  });

  it("un ejercicio que no entra no lleva dosis ninguna", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 2 });
    const noEntran = v.grupos.flatMap((g) => g.filas).filter((f) => f.papel.kind === "no-entra");
    expect(noEntran.length).toBeGreaterThan(0);
    expect(noEntran.every((f) => f.dosis === null)).toBe(true);
  });

  it("un régimen sin carga no lleva %: «sin %» y «0 %» no son lo mismo", () => {
    expect(textoDeDosis({ sets: 3, reps: null, durationS: 45, pct1rm: null, restS: 60 })).toBe(
      "3 × 45 s · R 1m",
    );
    expect(textoDeDosis({ sets: 4, reps: 6, durationS: null, pct1rm: null, restS: 90 })).toBe(
      "4 × 6 · R 1m30",
    );
  });
});

describe("componerVistaGimnasio — el accesorio más pesado que el principal", () => {
  it("se marca en las TRES semanas de la escalera, que es lo que produce el motor hoy", () => {
    for (const stepIndex of [0, 1, 2]) {
      const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex });
      const pesoMuerto = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "peso_muerto")!;
      expect(pesoMuerto.masPesadoQueElPrincipal).toBe(true);
    }
  });

  it("el principal nunca se marca a sí mismo", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "mxs", stepIndex: 0 });
    const sentadilla = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "sentadilla_trasera")!;
    expect(sentadilla.masPesadoQueElPrincipal).toBe(false);
  });
});

describe("componerVistaGimnasio — el hueco de conversión", () => {
  it("conversión pide 4 patrones y solo llena 3: core se queda sin nadie", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), { phase: "conversion", stepIndex: 0 });
    expect(v.patronesDeLaFase).toHaveLength(4);
    expect(v.sesion).toHaveLength(3);
    expect(v.patronesSinLlenar).toEqual(["core"]);
  });

  it("las otras tres fases llenan todo lo que piden", () => {
    for (const phase of ["aa", "mxs", "mantenimiento"] as const) {
      const v = componerVistaGimnasio(filasComoLaBase(), { phase, stepIndex: 0 });
      expect(v.patronesSinLlenar).toEqual([]);
    }
  });
});

describe("componerVistaGimnasio — el material del atleta", () => {
  it("con solo mancuernas la sesión sale más corta, y se puede contar cuánto", () => {
    const completo = componerVistaGimnasio(filasComoLaBase(), { phase: "aa", stepIndex: 0 });
    const mancuernas = componerVistaGimnasio(filasComoLaBase(), {
      phase: "aa",
      stepIndex: 0,
      availableEquipment: ["mancuernas"],
    });
    expect(completo.sesion.length).toBe(7);
    expect(mancuernas.sesion.length).toBeLessThan(completo.sesion.length);
    expect(mancuernas.patronesSinLlenar.length).toBeGreaterThan(0);
  });

  it("«ninguno» (peso corporal) está disponible siempre", () => {
    const v = componerVistaGimnasio(filasComoLaBase(), {
      phase: "aa",
      stepIndex: 0,
      availableEquipment: [],
    });
    const plancha = v.grupos.flatMap((g) => g.filas).find((f) => f.ex.code === "plancha_frontal")!;
    expect(plancha.papel.kind).not.toBe("no-entra");
  });
});

describe("calcularCobertura", () => {
  it("marca hueco solo donde la fase lo PIDE y no hay nadie", () => {
    const c = calcularCobertura(filasComoLaBase());
    const coreConversion = c.casillas.find((x) => x.pattern === "core" && x.phase === "conversion")!;
    expect(coreConversion.laFaseLoPide).toBe(true);
    expect(coreConversion.elegibles).toBe(0);
    expect(coreConversion.hueco).toBe(true);

    // Pliometría en fuerza máxima tiene 0 elegibles pero la fase NO la pide:
    // no es un hueco, es que ahí no va.
    const plioMxs = c.casillas.find((x) => x.pattern === "pliometria" && x.phase === "mxs")!;
    expect(plioMxs.laFaseLoPide).toBe(false);
    expect(plioMxs.hueco).toBe(false);
  });

  it("los tres de natación en seco no los coloca ninguna fase", () => {
    const c = calcularCobertura(filasComoLaBase());
    expect(c.patronesQueNadieColoca).toContain("natacion_seco");
  });

  it("por fase: conversión llena 3 de 4 y el resto lo llena todo", () => {
    const c = calcularCobertura(filasComoLaBase());
    expect(c.porFase.conversion).toEqual({ pide: 4, llena: 3, sinLlenar: ["core"] });
    expect(c.porFase.aa.llena).toBe(c.porFase.aa.pide);
    expect(c.porFase.mxs.llena).toBe(c.porFase.mxs.pide);
    expect(c.porFase.mantenimiento.llena).toBe(c.porFase.mantenimiento.pide);
  });
});

describe("divergenciasConElCodigo", () => {
  it("sin cambios no hay ninguna", () => {
    expect(divergenciasConElCodigo(filasComoLaBase())).toEqual([]);
    expect(codigosSoloEnElCodigo(filasComoLaBase())).toEqual([]);
  });

  it("caza un nombre sin tilde en la base contra el corregido en el código", () => {
    const filas = filasComoLaBase([{ code: "sentadilla_bulgara", name: "Sentadilla bulgara" }]);
    const d = divergenciasConElCodigo(filas);
    expect(d).toEqual([
      {
        code: "sentadilla_bulgara",
        campo: "name",
        enLaBase: "Sentadilla bulgara",
        enElCodigo: "Sentadilla búlgara",
      },
    ]);
  });

  it("caza también las fases y no se despista por el orden", () => {
    const filas = filasComoLaBase([{ code: "sentadilla_trasera", phases: ["mxs", "aa", "conversion", "mantenimiento"] }]);
    expect(divergenciasConElCodigo(filas)).toEqual([]);
    const otras = filasComoLaBase([{ code: "sentadilla_trasera", phases: ["aa"] }]);
    expect(divergenciasConElCodigo(otras)[0]?.campo).toBe("phases");
  });
});

describe("resumirCatalogo", () => {
  it("cuenta lo que la cabecera afirma, sin literales", () => {
    const r = resumirCatalogo(filasComoLaBase());
    expect(r.total).toBe(39);
    expect(r.conMedia).toBe(36);
    expect(r.porConfirmar).toBe(6);
    expect(r.sinFotoExplicada).toBe(3);
    expect(r.sinFotoSinExplicar).toBe(0);
    expect(r.autoPrescribibles + r.soloAMano).toBe(39);
  });

  it("una foto nueva que aparezca sin explicación se cuenta aparte, no se esconde", () => {
    const r = resumirCatalogo(filasComoLaBase([{ code: "sentadilla_trasera", media_url: null }]));
    expect(r.sinFotoSinExplicar).toBe(1);
  });
});

describe("quienElige", () => {
  it("traduce P1/P2/P3 a quién decide, no al número", () => {
    expect(quienElige(1).autoPrescribible).toBe(true);
    expect(quienElige(2).autoPrescribible).toBe(true);
    expect(quienElige(3).autoPrescribible).toBe(false);
    expect(quienElige(3).corto).toBe("Solo si lo pones tú");
  });

  it("una prioridad fuera del vocabulario no se disfraza de P3", () => {
    expect(quienElige(9).corto).toBe("Sin clasificar");
  });
});
