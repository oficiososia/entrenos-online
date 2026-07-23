import { describe, expect, it } from "vitest";

import { effectiveSegments } from "./effective-segments";

/** Segmento de prueba: lo mínimo (segment_kind + position) más un `id` marcador. */
interface Seg {
  id: string;
  segment_kind: string;
  position: number;
}

/** Sesión base típica: calentamiento → principal → vuelta a la calma. */
function baseSegments(): Seg[] {
  return [
    { id: "wu", segment_kind: "warmup", position: 0 },
    { id: "main", segment_kind: "main", position: 1 },
    { id: "cd", segment_kind: "cooldown", position: 2 },
  ];
}

const kinds = (segs: readonly Seg[]) => segs.map((s) => s.segment_kind);
const ids = (segs: readonly Seg[]) => segs.map((s) => s.id);
const countKind = (segs: readonly Seg[], kind: string) =>
  segs.filter((s) => s.segment_kind === kind).length;

describe("effectiveSegments — (a) sin override: regresión", () => {
  it("devuelve los mismos segmentos, ordenados por position", () => {
    const base = baseSegments();
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
    });
    expect(ids(eff)).toEqual(["wu", "main", "cd"]);
    expect(kinds(eff)).toEqual(["warmup", "main", "cooldown"]);
    // Objetos intactos (camino rápido): mismas referencias, sin renumerar.
    expect(eff).toEqual(base);
  });

  it("ordena por position aunque el base venga desordenado", () => {
    const base: Seg[] = [
      { id: "cd", segment_kind: "cooldown", position: 2 },
      { id: "wu", segment_kind: "warmup", position: 0 },
      { id: "main", segment_kind: "main", position: 1 },
    ];
    const eff = effectiveSegments({
      base,
      overrideWarmup: null,
      overrideCooldown: null,
    });
    expect(ids(eff)).toEqual(["wu", "main", "cd"]);
  });

  it("no muta el array de entrada", () => {
    const base = baseSegments();
    const snapshot = JSON.parse(JSON.stringify(base));
    effectiveSegments({
      base,
      overrideWarmup: [{ id: "ow", segment_kind: "warmup", position: 9 }],
      overrideCooldown: null,
    });
    expect(base).toEqual(snapshot);
  });
});

describe("effectiveSegments — (b) override de calentamiento", () => {
  it("sustituye el warmup por el del override y deja EXACTAMENTE uno", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [{ id: "ow", segment_kind: "warmup", position: 7 }],
      overrideCooldown: null,
    });
    // Un único calentamiento — el del override, NO el del base ("wu").
    expect(countKind(eff, "warmup")).toBe(1);
    const warmups = eff.filter((s) => s.segment_kind === "warmup");
    expect(warmups[0].id).toBe("ow");
    expect(ids(eff)).not.toContain("wu");
    // Principal y vuelta a la calma intactos, en orden global correcto.
    expect(ids(eff)).toEqual(["ow", "main", "cd"]);
  });

  it("re-etiqueta a 'warmup' aunque el segmento del override tenga otro kind", () => {
    // Robustez: da igual cómo esté guardado el segmento interno de la pieza.
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [{ id: "ow", segment_kind: "main", position: 0 }],
      overrideCooldown: null,
    });
    const warmups = eff.filter((s) => s.segment_kind === "warmup");
    expect(warmups.map((s) => s.id)).toEqual(["ow"]);
    expect(countKind(eff, "warmup")).toBe(1);
  });

  it("un override con varios segmentos los coloca todos como calentamiento, primero", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [
        { id: "ow1", segment_kind: "warmup", position: 0 },
        { id: "ow2", segment_kind: "warmup", position: 1 },
      ],
      overrideCooldown: null,
    });
    expect(ids(eff)).toEqual(["ow1", "ow2", "main", "cd"]);
    expect(countKind(eff, "warmup")).toBe(2);
  });

  it("override de calentamiento vacío (array []) elimina el calentamiento", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [],
      overrideCooldown: null,
    });
    expect(countKind(eff, "warmup")).toBe(0);
    expect(ids(eff)).toEqual(["main", "cd"]);
  });
});

describe("effectiveSegments — (c) override de vuelta a la calma", () => {
  it("sustituye el cooldown por el del override y deja EXACTAMENTE uno", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: null,
      overrideCooldown: [{ id: "oc", segment_kind: "cooldown", position: 3 }],
    });
    expect(countKind(eff, "cooldown")).toBe(1);
    const cds = eff.filter((s) => s.segment_kind === "cooldown");
    expect(cds[0].id).toBe("oc");
    expect(ids(eff)).not.toContain("cd");
    // El cooldown efectivo va SIEMPRE al final.
    expect(ids(eff)).toEqual(["wu", "main", "oc"]);
  });

  it("aplica ambos overrides a la vez, warmup primero y cooldown al final", () => {
    const eff = effectiveSegments({
      base: baseSegments(),
      overrideWarmup: [{ id: "ow", segment_kind: "warmup", position: 5 }],
      overrideCooldown: [{ id: "oc", segment_kind: "cooldown", position: 9 }],
    });
    expect(ids(eff)).toEqual(["ow", "main", "oc"]);
    expect(countKind(eff, "warmup")).toBe(1);
    expect(countKind(eff, "cooldown")).toBe(1);
  });
});

describe("effectiveSegments — natación: nunca dos calentamientos", () => {
  it("el generador mete su warmup como segmento interno; el override lo sustituye", () => {
    // Sesión de natación con calentamiento interno (kind warmup) + principal.
    const swim: Seg[] = [
      { id: "swim-wu", segment_kind: "warmup", position: 0 },
      { id: "swim-main", segment_kind: "main", position: 1 },
    ];
    const eff = effectiveSegments({
      base: swim,
      overrideWarmup: [{ id: "coach-wu", segment_kind: "warmup", position: 0 }],
      overrideCooldown: null,
    });
    // Exactamente UN calentamiento y es el del coach, no el del generador.
    expect(countKind(eff, "warmup")).toBe(1);
    expect(eff.filter((s) => s.segment_kind === "warmup")[0].id).toBe("coach-wu");
    expect(ids(eff)).toEqual(["coach-wu", "swim-main"]);
  });
});
