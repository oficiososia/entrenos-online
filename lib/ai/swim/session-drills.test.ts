import { describe, it, expect } from "vitest";

import {
  conElNombreDelante,
  drillIdsInSegments,
  enforceRepertoireDrills,
  isTechniqueSegment,
  keepTechniqueOutOfMain,
  techniqueMenuFor,
  techniqueMenuPromptSection,
} from "@/lib/ai/swim/session-drills";
import { drillById, matchDrillsInText, type SwimDrill } from "@/lib/ai/swim/technique-drills";

type Seg = {
  role: string;
  text: string;
  note?: string | null;
  mode?: string | null;
  equipment?: ("palas" | "pull_buoy" | "aletas" | "tabla" | "banda" | "snorkel" | "paracaidas")[] | null;
  stroke?: "crol" | "espalda" | "braza" | "mariposa" | "estilos" | null;
};

const menu = (...ids: string[]): SwimDrill[] => ids.map((id) => drillById(id)!);

describe("isTechniqueSegment", () => {
  it("es técnica el role drill y cualquier segmento en mode tecnica (también dentro del calentamiento)", () => {
    expect(isTechniqueSegment({ role: "drill", text: "4x50Z2" })).toBe(true);
    expect(isTechniqueSegment({ role: "warmup", text: "4x50Z1", mode: "tecnica" })).toBe(true);
    expect(isTechniqueSegment({ role: "main", text: "8x100Z4", mode: "nado" })).toBe(false);
  });
});

describe("enforceRepertoireDrills — cierre de ejercicios inventados", () => {
  const offered = menu("catch_up", "puno_cerrado", "cremallera");

  it("un ejercicio INVENTADO se sustituye por uno del repertorio, con aviso", () => {
    const segs: Seg[] = [
      { role: "warmup", text: "400Z1", mode: "nado" },
      { role: "drill", text: '6x50Z2 r=20"', mode: "tecnica", note: "hipopresivos acuáticos con tensor dorsal" },
      { role: "main", text: '8x100Z4 r=15"', mode: "nado" },
    ];
    const r = enforceRepertoireDrills(segs, { offered, carencias: [] });
    expect(r.replaced).toBe(1);
    const drill = r.segments[1];
    expect(matchDrillsInText(drill.note)).toHaveLength(1);
    expect(drill.note).toMatch(/catch-up/);
    expect(drill.text).toBe('6x50Z2 r=20"'); // la notación no se toca
    expect(r.warnings.some((w) => /hipopresivos/.test(w) && /catch-up/.test(w))).toBe(true);
    // Lo que no es técnica sale intacto.
    expect(r.segments[0]).toBe(segs[0]);
    expect(r.segments[2]).toBe(segs[2]);
    expect(r.drillIds).toEqual(["catch_up"]);
  });

  it("«técnica» a secas (o nota vacía) tampoco vale: se sustituye", () => {
    const r = enforceRepertoireDrills(
      [
        { role: "drill", text: "4x50Z2", mode: "tecnica", note: "técnica variada" },
        { role: "drill", text: "4x25Z1", mode: "tecnica", note: null },
      ],
      { offered, carencias: [] },
    );
    expect(r.replaced).toBe(2);
    // Dos sustitutos DISTINTOS: no repite ejercicio dentro de la misma sesión.
    expect(new Set(r.drillIds).size).toBe(2);
  });

  it("un ejercicio del repertorio se respeta tal cual (nota incluida)", () => {
    const seg: Seg = { role: "drill", text: "4x50Z2", mode: "tecnica", note: "puntos muertos, foco en terminar el empuje" };
    const r = enforceRepertoireDrills([seg], { offered, carencias: [] });
    expect(r.replaced).toBe(0);
    expect(r.segments[0]).toBe(seg);
    expect(r.drillIds).toEqual(["catch_up"]);
  });

  it("el sustituto no repite un ejercicio que la sesión ya trae", () => {
    const r = enforceRepertoireDrills(
      [
        { role: "warmup", text: "4x50Z1", mode: "tecnica", note: "catch-up" },
        { role: "drill", text: "4x50Z2", mode: "tecnica", note: "ejercicio de la gaviota" },
      ],
      { offered, carencias: [] },
    );
    expect(r.segments[1].note).not.toMatch(/catch-up/);
    expect(r.drillIds).toContain("catch_up");
  });

  it("si el ejercicio necesita material que el coach NO tiene, se sustituye", () => {
    const r = enforceRepertoireDrills(
      [{ role: "drill", text: "4x50Z2", mode: "tecnica", note: "patada con tabla" }],
      { offered: menu("patada_lado", "patada_vertical"), carencias: ["patada"], equipmentAvailable: ["palas"] },
    );
    expect(r.replaced).toBe(1);
    expect(r.segments[0].note).toMatch(/patada de lado/);
    expect(r.segments[0].mode).toBe("patada");
    expect(r.warnings[0]).toMatch(/material/);
  });

  it("el sustituto trae su modo y su material (si está disponible)", () => {
    const r = enforceRepertoireDrills<Seg>([{ role: "drill", text: "4x50Z2", mode: "tecnica", note: "inventado" }], {
      offered: menu("patada_tabla"),
      carencias: ["patada"],
    });
    expect(r.segments[0].mode).toBe("patada");
    expect(r.segments[0].equipment).toEqual(["tabla"]);
  });
});

describe("enforceRepertoireDrills — carencias guardadas → técnica dirigida", () => {
  it("un ejercicio real que NO ataca la carencia se cambia por uno que sí", () => {
    const offered = techniqueMenuFor({ carencias: ["respiracion"], seed: 1 });
    const r = enforceRepertoireDrills(
      [{ role: "drill", text: "4x50Z2", mode: "tecnica", note: "patada de lado" }],
      { offered, carencias: ["respiracion"] },
    );
    expect(r.replaced).toBe(1);
    const used = matchDrillsInText(r.segments[0].note);
    expect(used[0].carencias).toContain("respiracion");
    expect(r.warnings[0]).toMatch(/no ataca respiración/);
  });

  it("el menú con carencias va dirigido a ellas", () => {
    const m = techniqueMenuFor({ carencias: ["agarre_codo_caido", "patada"], seed: 7 });
    for (const d of m) expect(d.carencias.some((c) => c === "agarre_codo_caido" || c === "patada")).toBe(true);
    const cubiertas = new Set(m.flatMap((d) => d.carencias));
    expect(cubiertas.has("agarre_codo_caido") && cubiertas.has("patada")).toBe(true);
  });

  it("el prompt nombra las carencias y los ejercicios del menú", () => {
    const m = techniqueMenuFor({ carencias: ["respiracion"], seed: 3 });
    const sec = techniqueMenuPromptSection(m, ["respiracion"], "guardadas de Ana");
    expect(sec).toMatch(/Respiración/);
    expect(sec).toMatch(/guardadas de Ana/);
    for (const d of m) expect(sec).toContain(d.name);
  });
});

describe("techniqueMenuFor — variedad determinista y memoria", () => {
  it("sin carencias: menú variado de varias carencias, determinista con semilla", () => {
    const a = techniqueMenuFor({ carencias: [], seed: "x" }).map((d) => d.id);
    const b = techniqueMenuFor({ carencias: [], seed: "x" }).map((d) => d.id);
    expect(a).toEqual(b);
    expect(a.length).toBe(4);
    const distintos = new Set(Array.from({ length: 12 }, (_, i) => techniqueMenuFor({ carencias: [], seed: i }).map((d) => d.id).join()));
    expect(distintos.size).toBeGreaterThan(3);
  });

  it("evita los ejercicios usados hace poco", () => {
    const primera = techniqueMenuFor({ carencias: ["patada"], seed: 5 }).map((d) => d.id);
    const segunda = techniqueMenuFor({ carencias: ["patada"], seed: 5, avoidIds: primera }).map((d) => d.id);
    for (const id of segunda) expect(primera).not.toContain(id);
  });
});

describe("drillIdsInSegments", () => {
  it("lista los ejercicios del repertorio de los segmentos de técnica, sin repetir", () => {
    expect(
      drillIdsInSegments([
        { role: "warmup", text: "400Z1", note: "catch-up" }, // no es técnica (mode nado/ausente, role warmup)
        { role: "drill", text: "4x50Z2", note: "6-1-6 alternando" },
        { role: "drill", text: "4x50Z2", note: "6-1-6 otra vez" },
      ]),
    ).toEqual(["seis_uno_seis"]);
  });
});

describe("keepTechniqueOutOfMain — la técnica no va en el principal", () => {
  it("main en mode tecnica → nado; ejercicio en su nota → fuera; técnica detrás del main → delante", () => {
    const r = keepTechniqueOutOfMain<Seg>([
      { role: "warmup", text: "400Z1", mode: "nado" },
      { role: "main", text: "8x100Z4", mode: "tecnica", note: "catch-up a ritmo" },
      { role: "drill", text: "4x50Z2", mode: "tecnica", note: "puño cerrado" },
      { role: "cooldown", text: "200Z1", mode: "nado" },
    ]);
    expect(r.segments.map((s) => s.role)).toEqual(["warmup", "drill", "main", "cooldown"]);
    const main = r.segments[2];
    expect(main.mode).toBe("nado");
    expect(main.note).toBeNull();
    expect(r.warnings).toHaveLength(3);
  });

  it("el material en la nota del principal se respeta (no es técnica)", () => {
    const seg: Seg = { role: "main", text: "5x200Z4", mode: "brazada", note: "brazos con palas", equipment: ["palas"] };
    const r = keepTechniqueOutOfMain([seg]);
    expect(r.segments[0]).toBe(seg);
    expect(r.warnings).toEqual([]);
  });

  it("el main nunca cuenta como segmento de técnica (el cierre no le mete ejercicios)", () => {
    expect(isTechniqueSegment({ role: "main", text: "8x100Z4", mode: "tecnica" })).toBe(false);
  });
});

describe("conElNombreDelante (vuelta 4 del bucle, S06: «el TEC genérico no nombra el ejercicio»)", () => {
  it("la nota del segmento válido lleva delante el nombre del repertorio; si ya lo lleva, intacta", () => {
    const drills = matchDrillsInText("catch-up")
    expect(drills.length).toBeGreaterThan(0)
    const nombre = drills[0]!.name
    const seg = { role: "drill", text: '4x50Z2 r=15"', note: "con respiración bilateral y catch-up, foco en la entrada", mode: "tecnica" }
    const r = conElNombreDelante(seg, drills)
    expect(r.note!.startsWith(nombre)).toBe(true)
    expect(r.note).toContain(seg.note)
    const ya = { ...seg, note: `${nombre} — foco en la entrada` }
    expect(conElNombreDelante(ya, drills)).toBe(ya)
    expect(conElNombreDelante({ ...seg, note: null }, drills).note).toBe(nombre)
  })
})
