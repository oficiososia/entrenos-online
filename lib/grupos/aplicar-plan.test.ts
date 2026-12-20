import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import {
  claveDeConflicto,
  planificarAplicacion,
  planificarAtleta,
  resumirAplicacion,
  type AtletaParaAplicar,
  type EntradaAplicar,
  type FilaDelAtleta,
} from "./aplicar-plan";
import type { HuecoDelGrupo } from "./hueco";

/**
 * «Aplicar» el plan del grupo: qué pasa en cada atleta, hueco a hueco. Es la
 * vista previa Y el guion de la escritura (D3, D4, D6, D7, D8).
 */

const levelIdByN = new Map<number, number>(Array.from({ length: 10 }, (_, i) => [i + 1, 100 + i + 1]));
const nByLevelId = new Map<number, number>([...levelIdByN.entries()].map(([n, id]) => [id, n]));
const FAM_SERIES = "aaaaaaaa-0000-4000-8000-00000000000a";
const FAM_RODAJE = "bbbbbbbb-0000-4000-8000-00000000000b";

function rung(workoutId: number, n: number, vi: number, familyId: string, zone: string): CatalogBlockRow {
  return {
    workoutId,
    disciplineId: 3,
    zoneId: 50,
    zoneCode: zone,
    objectiveId: 1,
    levelId: levelIdByN.get(n)!,
    estimatedTss: 50,
    variationIndex: vi,
    familyId,
  };
}

const INDEX: CatalogBlockRow[] = [
  ...[1, 2, 3, 4].map((vi) => rung(500 + vi, 5, vi, FAM_SERIES, "Z5")),
  ...[1, 2, 3, 4].map((vi) => rung(700 + vi, 7, vi, FAM_SERIES, "Z5")),
  ...[1, 2].map((vi) => rung(200 + vi, 5, vi, FAM_RODAJE, "Z2")),
  ...[1, 2].map((vi) => rung(260 + vi, 7, vi, FAM_RODAJE, "Z2")),
];

const HOY = "2026-10-14"; // miércoles
const S1 = "2026-10-12"; // semana en curso
const S2 = "2026-10-19"; // semana que viene

function hueco(over: Partial<HuecoDelGrupo> & { id: string }): HuecoDelGrupo {
  return {
    microcycleId: over.weekStart === S1 ? "g-s1" : "g-s2",
    weekStart: S2,
    dia: 2,
    orden: 0,
    hora: null,
    disciplina: "carrera",
    zona: "Z5",
    familyId: FAM_SERIES,
    peldano: 2,
    workoutId: 502,
    nivelRef: 5,
    titulo: null,
    fijado: false,
    notas: null,
    revision: 1,
    borrado: false,
    ...over,
  };
}

const SERIES_MARTES = hueco({ id: "h-series", dia: 2 });
const RODAJE_JUEVES = hueco({ id: "h-rodaje", dia: 4, zona: "Z2", familyId: FAM_RODAJE, peldano: 1, workoutId: 201 });
const LUNES_PASADO = hueco({ id: "h-pasado", weekStart: S1, dia: 1 });

function atleta(over: Partial<AtletaParaAplicar> = {}): AtletaParaAplicar {
  return {
    athleteId: "luis",
    nombre: "Luis",
    semanas: [
      { id: "l-s1", weekStart: S1, descarga: false },
      { id: "l-s2", weekStart: S2, descarga: false },
    ],
    niveles: { carrera: 7 },
    nivelPorDefecto: 6,
    diasDisponibles: null,
    filas: [],
    overrides: [],
    carreras: [],
    ...over,
  };
}

function fila(over: Partial<FilaDelAtleta> & { id: string; fecha: string }): FilaDelAtleta {
  return {
    microcycleId: "l-s2",
    disciplina: "carrera",
    zona: "Z5",
    workoutId: 702,
    titulo: null,
    status: "planned",
    groupSlotId: "h-series",
    groupSlotRevision: 1,
    ...over,
  };
}

function entrada(over: Partial<EntradaAplicar> = {}): EntradaAplicar {
  return {
    huecos: [SERIES_MARTES, RODAJE_JUEVES, LUNES_PASADO],
    semanasDelGrupo: [
      { id: "g-s1", weekStart: S1, descarga: false },
      { id: "g-s2", weekStart: S2, descarga: false },
    ],
    atletas: [atleta()],
    index: INDEX,
    niveles: { levelIdByN, nByLevelId },
    hoy: HOY,
    ...over,
  };
}

const porHueco = (p: ReturnType<typeof planificarAtleta>, id: string) => p.acciones.filter((a) => a.huecoId === id);

describe("planificarAtleta — atleta que aún no tiene nada del grupo", () => {
  it("crea los huecos futuros a SU nivel, en su día; lo pasado no se crea hacia atrás", () => {
    const p = planificarAtleta(entrada(), atleta());
    expect(porHueco(p, "h-series")[0]).toMatchObject({ tipo: "crear", fecha: "2026-10-20", entreno: { workoutId: 702 } });
    expect(porHueco(p, "h-rodaje")[0]).toMatchObject({ tipo: "crear", fecha: "2026-10-22", entreno: { workoutId: 261 } });
    expect(porHueco(p, "h-pasado")[0]).toMatchObject({ tipo: "pasado" });
    expect(p.resumen).toMatchObject({ entran: 2, pasados: 1 });
    expect(p.escribe).toBe(true);
  });

  it("semana que no existe en su plan: «fuera de su plan», no se inventa", () => {
    const p = planificarAtleta(entrada(), atleta({ semanas: [{ id: "l-s1", weekStart: S1, descarga: false }] }));
    expect(porHueco(p, "h-series")[0]).toMatchObject({ tipo: "fuera_de_su_plan" });
  });
});

describe("semanas suyas (la guarda de semanas, ampliada al grupo)", () => {
  it("alta con plan propio en marcha: la semana con entrenos suyos no recibe nada encima", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({ filas: [fila({ id: "suyo", fecha: "2026-10-21", groupSlotId: null, groupSlotRevision: null })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "semana_suya", entrenosSuyos: 1 });
    expect(p.escribe).toBe(false);
  });

  it("si el grupo ya llegó a esa semana, añadir uno suyo no bloquea al resto del grupo", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES, RODAJE_JUEVES] }),
      atleta({
        filas: [
          fila({ id: "a1", fecha: "2026-10-20" }),
          fila({ id: "suyo", fecha: "2026-10-21", groupSlotId: null, groupSlotRevision: null }),
        ],
      }),
    );
    expect(porHueco(p, "h-rodaje")[0]).toMatchObject({ tipo: "crear" });
  });
});

describe("vínculo vivo", () => {
  it("vinculada, sin tocar y al día → nada", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20" })] }),
    );
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "sin_cambio", assignmentId: "a1" })]);
    expect(p.escribe).toBe(false);
  });

  it("el grupo cambió el hueco (revisión 2) → se reemplaza la MISMA fila", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, revision: 2, peldano: 3, workoutId: 503 }] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20" })] }),
    );
    expect(p.acciones[0]).toMatchObject({
      tipo: "reemplazar",
      assignmentId: "a1",
      antes: { workoutId: 702 },
      entreno: { workoutId: 703 },
      revision: 2,
    });
  });

  it("le cambió el nivel (N7 → N5): se re-resuelve SOLO lo suyo, sin tocar el grupo", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({ niveles: { carrera: 5 }, filas: [fila({ id: "a1", fecha: "2026-10-20" })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "reemplazar", entreno: { workoutId: 502 } });
  });

  it("lo hecho nunca se toca", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, revision: 2 }] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", status: "completed" })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "pasado" });
  });

  it("el grupo BORRÓ el hueco → se quita su fila vinculada sin tocar", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, borrado: true }] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20" })] }),
    );
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "quitar", assignmentId: "a1", motivo: "hueco_borrado" })]);
  });
});

describe("lo cambiado a mano en un atleta (D3)", () => {
  const cambiado = { slotId: "h-series", tipo: "cambiado" as const, assignmentId: "a1", revisionVista: 1 };

  it("cambiado por ti y el grupo no ha vuelto a tocarlo → se respeta", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({ overrides: [cambiado], filas: [fila({ id: "a1", fecha: "2026-10-20", workoutId: 261 })] }),
    );
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "respetado" })]);
    expect(p.escribe).toBe(false);
  });

  it("lápida (quitado para él): no se vuelve a poner", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({ overrides: [{ slotId: "h-series", tipo: "quitado", assignmentId: null, revisionVista: 1 }] }),
    );
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "respetado" })]);
  });

  it("el grupo lo cambió DESPUÉS → conflicto: no se toca y se pregunta", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, revision: 2 }] }),
      atleta({ overrides: [cambiado], filas: [fila({ id: "a1", fecha: "2026-10-20", workoutId: 261 })] }),
    );
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "conflicto", revisionDelGrupo: 2 })]);
    expect(p.resumen.conflictos).toBe(1);
  });

  it("D6 · decidió ADOPTAR el del grupo → se reemplaza (y el override se borra al escribir)", () => {
    const decisiones = new Map([[claveDeConflicto("luis", "h-series"), "adoptar" as const]]);
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, revision: 2 }], decisiones }),
      atleta({ overrides: [cambiado], filas: [fila({ id: "a1", fecha: "2026-10-20", workoutId: 261 })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "reemplazar", adoptado: true, entreno: { workoutId: 702 } });
  });

  it("D6 · decidió MANTENER el suyo → se cierra el conflicto sin tocar la fila", () => {
    const decisiones = new Map([[claveDeConflicto("luis", "h-series"), "mantener" as const]]);
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, revision: 2 }], decisiones }),
      atleta({ overrides: [cambiado], filas: [fila({ id: "a1", fecha: "2026-10-20", workoutId: 261 })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "mantener" });
    expect(p.escribe).toBe(true);
  });

  it("un hueco BORRADO por el grupo pero tocado en el atleta: su fila es suya y se queda", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, borrado: true }] }),
      atleta({ overrides: [cambiado], filas: [fila({ id: "a1", fecha: "2026-10-20", workoutId: 261 })] }),
    );
    expect(p.acciones).toEqual([]);
  });
});

describe("su semana y sus días (D7, D8)", () => {
  it("D7 · ciclo propio: su semana es de descarga y la del grupo no → un peldaño menos, avisado", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({
        semanas: [
          { id: "l-s1", weekStart: S1, descarga: false },
          { id: "l-s2", weekStart: S2, descarga: true },
        ],
      }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "crear", entreno: { workoutId: 701 } });
    expect((p.acciones[0] as { aviso: string | null }).aviso).toMatch(/descarga/);
  });

  it("D8 · no entrena el martes: va al día que encaja con las reglas y queda para revisar con su porqué", () => {
    const p = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES, RODAJE_JUEVES] }),
      atleta({ diasDisponibles: [1, 3, 4, 6] }),
    );
    const series = porHueco(p, "h-series")[0]!;
    expect(series).toMatchObject({ tipo: "crear" });
    // El lunes es el 19: cercano y libre (el miércoles quedaría pegado al
    // jueves, que no es duro: también valdría; manda la carga y luego la cercanía).
    expect((series as { movidoA: number | null }).movidoA).not.toBeNull();
    expect((series as { aviso: string | null }).aviso).toMatch(/martes/);
    expect(p.resumen.movidos).toBe(1);
  });

  it("D8 · su carrera ese día: no se pone nada en él", () => {
    const p = planificarAtleta(entrada({ huecos: [SERIES_MARTES] }), atleta({ carreras: ["2026-10-20"] }));
    const a = p.acciones[0] as { tipo: string; fecha?: string };
    expect(a.tipo).toBe("crear");
    expect(a.fecha).not.toBe("2026-10-20");
  });
});

describe("planificarAplicacion + resumirAplicacion", () => {
  it("la frase de la vista previa cuenta lo que pasará", () => {
    const planes = planificarAplicacion(
      entrada({
        huecos: [{ ...SERIES_MARTES, revision: 2 }, RODAJE_JUEVES],
        atletas: [
          atleta(),
          atleta({
            athleteId: "ana",
            nombre: "Ana",
            overrides: [{ slotId: "h-series", tipo: "cambiado", assignmentId: "x", revisionVista: 1 }],
            filas: [fila({ id: "x", fecha: "2026-10-20", workoutId: 261 })],
          }),
        ],
      }),
    );
    expect(planes.map((p) => p.nombre)).toEqual(["Ana", "Luis"]);
    const r = resumirAplicacion(planes);
    expect(r).toMatchObject({ atletas: 2, atletasAfectados: 2, entran: 3, conflictos: 1 });
    expect(r.frase).toMatch(/Afecta a 2 atletas de 2/);
    expect(r.frase).toMatch(/1 conflicto por decidir/);
  });
});

describe("huecos del SUBGRUPO de una carrera («solo para los que van a X»)", () => {
  const AVILES = "c-aviles";
  const ESPECIFICO = hueco({ id: "h-especifico", dia: 2, carreraId: AVILES });

  it("al que va a la carrera le llega el mismo entreno, a su nivel", () => {
    const p = planificarAtleta(entrada({ huecos: [ESPECIFICO] }), atleta({ carrerasIds: [AVILES] }));
    expect(p.acciones.map((a) => a.tipo)).toEqual(["crear"]);
  });

  it("al que no va no se le crea nada, y se dice", () => {
    const p = planificarAtleta(entrada({ huecos: [ESPECIFICO] }), atleta({ carrerasIds: [] }));
    expect(p.acciones.map((a) => a.tipo)).toEqual(["no_va"]);
    expect(p.resumen.noVa).toBe(1);
    expect(p.escribe).toBe(false);
  });

  it("si ya lo tenía (le dieron de baja después), se le quita lo que no está hecho", () => {
    const tenia = fila({ id: "f1", fecha: "2026-10-20", groupSlotId: "h-especifico" });
    const p = planificarAtleta(entrada({ huecos: [ESPECIFICO] }), atleta({ carrerasIds: [], filas: [tenia] }));
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "quitar", assignmentId: "f1", motivo: "no_va" })]);
  });

  it("lo tocado a mano en él no se quita aunque ya no vaya", () => {
    const tenia = fila({ id: "f1", fecha: "2026-10-20", groupSlotId: "h-especifico" });
    const p = planificarAtleta(
      entrada({ huecos: [ESPECIFICO] }),
      atleta({
        carrerasIds: [],
        filas: [tenia],
        overrides: [{ slotId: "h-especifico", tipo: "cambiado", assignmentId: "f1", revisionVista: 1 }],
      }),
    );
    expect(p.acciones.map((a) => a.tipo)).toEqual(["no_va"]);
  });

  it("la cabecera de la vista previa lo cuenta", () => {
    const planes = planificarAplicacion(
      entrada({
        huecos: [ESPECIFICO],
        atletas: [atleta({ athleteId: "javi", nombre: "Javi", carrerasIds: [AVILES] }), atleta({ carrerasIds: [] })],
      }),
    );
    expect(resumirAplicacion(planes).frase).toMatch(/1 hueco de un subgrupo no le toca a quien no va/);
  });
});

describe("la HORA del hueco llega a cada atleta (group_plan_slots.scheduled_time)", () => {
  // La base sirve `time` con segundos.
  const A_LAS_7 = { ...SERIES_MARTES, hora: "07:30:00" };

  it("al crear, la fila lleva la hora del hueco", () => {
    const p = planificarAtleta(entrada({ huecos: [A_LAS_7] }), atleta());
    expect(p.acciones[0]).toMatchObject({ tipo: "crear", hora: "07:30" });
  });

  it("sin hora en el hueco, la acción no lleva ninguna", () => {
    const p = planificarAtleta(entrada({ huecos: [SERIES_MARTES] }), atleta());
    expect(p.acciones[0]).toMatchObject({ tipo: "crear", hora: null });
  });

  it("el grupo cambió la hora (revisión 2): se reemplaza con la nueva", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...A_LAS_7, revision: 2, hora: "18:00:00" }] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", hora: "07:30:00" })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "reemplazar", assignmentId: "a1", hora: "18:00" });
  });

  it("una fila que se aplicó sin la hora del hueco no está al día: se reemplaza para llevarla", () => {
    const p = planificarAtleta(
      entrada({ huecos: [A_LAS_7] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", hora: null })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "reemplazar", hora: "07:30" });
  });

  it("con la misma hora, nada; y un hueco sin hora no le quita la suya", () => {
    const igual = planificarAtleta(
      entrada({ huecos: [A_LAS_7] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", hora: "07:30:00" })] }),
    );
    expect(igual.acciones[0]).toMatchObject({ tipo: "sin_cambio" });
    const suya = planificarAtleta(
      entrada({ huecos: [SERIES_MARTES] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", hora: "06:00:00" })] }),
    );
    expect(suya.acciones[0]).toMatchObject({ tipo: "sin_cambio" });
  });
});


describe("un hueco de TEXTO sin cabecera llega con la de su deporte (`entrenoConCabecera`)", () => {
  const RODAJE_TEXTO = hueco({ id: "h-texto", dia: 4, zona: "Z2", familyId: null, peldano: null, workoutId: null, titulo: "Rodaje 45' Z2 + 6 rectas" });

  it("crear: «Carrera» en la primera línea y el texto tal cual debajo", () => {
    const p = planificarAtleta(entrada({ huecos: [RODAJE_TEXTO] }), atleta());
    expect(porHueco(p, "h-texto")[0]).toMatchObject({
      tipo: "crear",
      entreno: { workoutId: null, titulo: "Carrera\nRodaje 45' Z2 + 6 rectas" },
    });
  });

  it("lo ya aplicado sin cabecera se reemplaza; lo que ya la lleva es igual", () => {
    const sin = fila({ id: "a-texto", fecha: "2026-10-22", groupSlotId: "h-texto", workoutId: null, titulo: "Rodaje 45' Z2 + 6 rectas" });
    const p = planificarAtleta(entrada({ huecos: [RODAJE_TEXTO] }), atleta({ filas: [sin] }));
    expect(porHueco(p, "h-texto")[0]).toMatchObject({ tipo: "reemplazar", entreno: { titulo: "Carrera\nRodaje 45' Z2 + 6 rectas" } });
    const con = { ...sin, titulo: "Carrera\nRodaje 45' Z2 + 6 rectas" };
    expect(porHueco(planificarAtleta(entrada({ huecos: [RODAJE_TEXTO] }), atleta({ filas: [con] })), "h-texto")[0]).toMatchObject({
      tipo: "sin_cambio",
    });
  });

  it("un texto que ya trae su cabecera no se toca", () => {
    const conSuya = { ...RODAJE_TEXTO, titulo: "Carrera · Rodaje\n45' Z2" };
    const p = planificarAtleta(entrada({ huecos: [conSuya] }), atleta());
    expect(porHueco(p, "h-texto")[0]).toMatchObject({ entreno: { titulo: "Carrera · Rodaje\n45' Z2" } });
  });
});

describe("su técnica en un nado del grupo (26-oct: «adaptar la técnica por persona»)", () => {
  const NADO = `8x50/10" 25 PMD-25 Z1\n6x100/15" 50Z1-50 Z1\n200 Z1`;
  const NADO_MARTES = hueco({ id: "h-nado", dia: 2, disciplina: "natacion", zona: "Z1", familyId: null, peldano: null, workoutId: null, nivelRef: null, titulo: NADO });
  const conCodo = atleta({ niveles: { natacion: 6 }, tecnica: { carencias: ["agarre_codo_caido"], nota: null } });

  it("a quien tiene el codo caído le llega el mismo nado con SU ejercicio, y la vista previa lo dice", () => {
    const [p] = planificarAplicacion(entrada({ huecos: [NADO_MARTES], atletas: [conCodo] }));
    const a = p!.acciones.find((x) => x.huecoId === "h-nado")!;
    expect(a.tipo).toBe("crear");
    if (a.tipo !== "crear") return;
    expect(a.entreno.titulo).toMatch(/8x50\/10" 25 (PUÑOS|REM|N1BZ)-25 Z1/);
    expect(a.tecnica?.[0]).toMatchObject({ de: "PMD", carencia: "agarre_codo_caido" });
  });
  it("sin carencia suya, la del grupo; y a quien el entrenador se lo dejó como el grupo, el nado tal cual", () => {
    const sinNada = atleta({ athleteId: "ana", niveles: { natacion: 6 } });
    const [p] = planificarAplicacion(entrada({ huecos: [NADO_MARTES], atletas: [sinNada], tecnicaDelGrupoEn: () => ({ carencias: ["patada"], nota: null }) }));
    const a = p!.acciones.find((x) => x.huecoId === "h-nado")!;
    expect(a.tipo === "crear" && a.tecnica?.[0]?.carencia).toBe("patada");
    const [q] = planificarAplicacion(entrada({ huecos: [{ ...NADO_MARTES, tecnicaComoElGrupo: ["luis"] }], atletas: [conCodo] }));
    const b = q!.acciones.find((x) => x.huecoId === "h-nado")!;
    expect(b.tipo === "crear" && b.tecnica).toBeUndefined();
    expect(b.tipo === "crear" && b.entreno.titulo).toContain("25 PMD-25 Z1");
  });
});

describe("sesión opcional del grupo (decisión 15)", () => {
  it("un hueco opcional llega opcional al crear; sin la columna (ausente), «crear» no la lleva", () => {
    const p = planificarAtleta(entrada({ huecos: [{ ...SERIES_MARTES, opcional: true }, RODAJE_JUEVES] }), atleta());
    expect(porHueco(p, "h-series")[0]).toMatchObject({ tipo: "crear", opcional: true });
    expect(porHueco(p, "h-rodaje")[0]).not.toHaveProperty("opcional");
  });

  it("marcarla en el grupo sube la revisión → se reemplaza su fila con la marca", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, revision: 2, opcional: true }] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", opcional: false })] }),
    );
    expect(p.acciones[0]).toMatchObject({ tipo: "reemplazar", assignmentId: "a1", opcional: true, revision: 2 });
  });

  it("marcada a mano en el atleta y el grupo sin cambios → se respeta (no se compara)", () => {
    const p = planificarAtleta(
      entrada({ huecos: [{ ...SERIES_MARTES, opcional: false }] }),
      atleta({ filas: [fila({ id: "a1", fecha: "2026-10-20", opcional: true })] }),
    );
    expect(p.acciones).toEqual([expect.objectContaining({ tipo: "sin_cambio", assignmentId: "a1" })]);
  });
});
