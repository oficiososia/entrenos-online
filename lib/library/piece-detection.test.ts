import { describe, it, expect } from "vitest";
import { inferPieceTags, type WorkoutStructure, type PieceKind } from "./piece-detection";

// Helper: create a simple structure.
function s(blocks: WorkoutStructure["blocks"], description = ""): WorkoutStructure {
  return { blocks, description };
}

function block(
  reps: number,
  zone: string,
  duration_s: number | null = null,
  volume_m: number | null = null,
) {
  return { reps, zone, duration_s, volume_m };
}

describe("inferPieceTags", () => {
  /* ---------------------------------------------------------------------- */
  /* Warmup                                                                  */
  /* ---------------------------------------------------------------------- */
  describe("kind=warmup", () => {
    it("always includes aerobico_bajo", () => {
      const tags = inferPieceTags(s([block(1, "Z1", 600)]), "warmup");
      expect(tags).toContain("aerobico_bajo");
    });

    it("does NOT include recuperacion (that is for cooldown)", () => {
      const tags = inferPieceTags(s([block(1, "Z1", 600)]), "warmup");
      expect(tags).not.toContain("recuperacion");
    });

    it("adds progresivo when zones rise across blocks", () => {
      const tags = inferPieceTags(
        s([block(1, "Z1", 300), block(1, "Z2", 300)]),
        "warmup",
      );
      expect(tags).toContain("progresivo");
    });

    it("does NOT add progresivo for single block", () => {
      const tags = inferPieceTags(s([block(1, "Z1", 600)]), "warmup");
      expect(tags).not.toContain("progresivo");
    });

    it("adds drill_tecnica when description contains 'drill'", () => {
      const tags = inferPieceTags(
        s([], "10min suave + 4x25 drill técnica"),
        "warmup",
      );
      expect(tags).toContain("drill_tecnica");
    });

    it("adds drill_tecnica when description contains 'tecnica'", () => {
      const tags = inferPieceTags(s([], "ejercicios de tecnica"), "warmup");
      expect(tags).toContain("drill_tecnica");
    });

    it("empty structure still returns aerobico_bajo", () => {
      const tags = inferPieceTags(s([]), "warmup");
      expect(tags).toContain("aerobico_bajo");
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Cooldown                                                                */
  /* ---------------------------------------------------------------------- */
  describe("kind=cooldown", () => {
    it("always includes aerobico_bajo and recuperacion", () => {
      const tags = inferPieceTags(s([block(1, "Z1", 600)]), "cooldown");
      expect(tags).toContain("aerobico_bajo");
      expect(tags).toContain("recuperacion");
    });

    it("adds progresivo only if zones are genuinely ascending", () => {
      const tagsAsc = inferPieceTags(
        s([block(1, "Z1", 300), block(1, "Z2", 300)]),
        "cooldown",
      );
      expect(tagsAsc).toContain("progresivo");

      const tagsDesc = inferPieceTags(
        s([block(1, "Z2", 300), block(1, "Z1", 300)]),
        "cooldown",
      );
      expect(tagsDesc).not.toContain("progresivo");
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Main block — physiological                                              */
  /* ---------------------------------------------------------------------- */
  describe("kind=main_block — physiological tags", () => {
    it("Z1 → aerobico_bajo", () => {
      expect(inferPieceTags(s([block(1, "Z1", 1800)]), "main_block")).toContain("aerobico_bajo");
    });

    it("Z2 → aerobico_bajo", () => {
      expect(inferPieceTags(s([block(1, "Z2", 1800)]), "main_block")).toContain("aerobico_bajo");
    });

    it("Z3 → tempo", () => {
      expect(inferPieceTags(s([block(1, "Z3", 1200)]), "main_block")).toContain("tempo");
    });

    it("Z4 → umbral", () => {
      expect(inferPieceTags(s([block(4, "Z4", 480)]), "main_block")).toContain("umbral");
    });

    it("Z5 → vo2max", () => {
      expect(inferPieceTags(s([block(6, "Z5", 180)]), "main_block")).toContain("vo2max");
    });

    it("Z6 → alta_intensidad", () => {
      expect(inferPieceTags(s([block(8, "Z6", 60)]), "main_block")).toContain("alta_intensidad");
    });

    it("Z8 → alta_intensidad", () => {
      expect(inferPieceTags(s([block(10, "Z8", 20)]), "main_block")).toContain("alta_intensidad");
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Main block — structure tags                                             */
  /* ---------------------------------------------------------------------- */
  describe("kind=main_block — structure tags", () => {
    it("single block, 1 rep → continuo", () => {
      const tags = inferPieceTags(s([block(1, "Z3", 1200)]), "main_block");
      expect(tags).toContain("continuo");
      expect(tags).not.toContain("intervalos_series");
    });

    it("single block, 4 reps → intervalos_series, NOT continuo", () => {
      const tags = inferPieceTags(s([block(4, "Z4", 480)]), "main_block");
      expect(tags).toContain("intervalos_series");
      expect(tags).not.toContain("continuo");
    });

    it("multiple blocks with rising zones → progresivo", () => {
      const tags = inferPieceTags(
        s([block(1, "Z3", 600), block(1, "Z4", 600), block(1, "Z5", 300)]),
        "main_block",
      );
      expect(tags).toContain("progresivo");
    });

    it("pyramidal pattern (Z3→Z4→Z5→Z4→Z3) → piramidal", () => {
      const tags = inferPieceTags(
        s([
          block(1, "Z3", 300),
          block(1, "Z4", 300),
          block(1, "Z5", 300),
          block(1, "Z4", 300),
          block(1, "Z3", 300),
        ]),
        "main_block",
      );
      expect(tags).toContain("piramidal");
    });

    it("long session (>3600s total) adds long tag", () => {
      const tags = inferPieceTags(
        s([block(1, "Z2", 4000)]),
        "main_block",
      );
      expect(tags).toContain("long");
    });

    it("long session by volume (>3000m) adds long tag", () => {
      const tags = inferPieceTags(
        s([block(1, "Z2", null, 4000)]),
        "main_block",
      );
      expect(tags).toContain("long");
    });

    it("short session does NOT add long tag", () => {
      const tags = inferPieceTags(
        s([block(4, "Z4", 480)]),
        "main_block",
      );
      expect(tags).not.toContain("long");
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Main block — text hints                                                 */
  /* ---------------------------------------------------------------------- */
  describe("kind=main_block — description hints", () => {
    it("'fuerza' in description → fuerza_resistencia", () => {
      const tags = inferPieceTags(s([], "series fuerza en cuesta"), "main_block");
      expect(tags).toContain("fuerza_resistencia");
    });

    it("'sprint' in description → velocidad_maxima", () => {
      const tags = inferPieceTags(s([], "6x10seg sprint"), "main_block");
      expect(tags).toContain("velocidad_maxima");
    });

    it("'rodillo' in description → rodillo", () => {
      const tags = inferPieceTags(s([], "sesion en rodillo"), "main_block");
      expect(tags).toContain("rodillo");
    });

    it("'piscina' in description → piscina", () => {
      const tags = inferPieceTags(s([], "entrenamiento en piscina"), "main_block");
      expect(tags).toContain("piscina");
    });

    it("'cuesta' in description → cuesta", () => {
      const tags = inferPieceTags(s([], "repeticiones en cuesta"), "main_block");
      expect(tags).toContain("cuesta");
    });
  });

  /* ---------------------------------------------------------------------- */
  /* Edge cases                                                              */
  /* ---------------------------------------------------------------------- */
  describe("edge cases", () => {
    it("returns an array (not Set)", () => {
      const tags = inferPieceTags(s([]), "warmup");
      expect(Array.isArray(tags)).toBe(true);
    });

    it("no duplicate tags", () => {
      const tags = inferPieceTags(
        s([block(4, "Z4", 480)], "umbral series"),
        "main_block",
      );
      const unique = new Set(tags);
      expect(unique.size).toBe(tags.length);
    });

    it("empty blocks + empty description → only kind-based tags for warmup", () => {
      const tags = inferPieceTags({ blocks: [] }, "warmup");
      expect(tags).toEqual(["aerobico_bajo"]);
    });

    it("empty blocks + empty description → only kind-based tags for cooldown", () => {
      const tags = inferPieceTags({ blocks: [] }, "cooldown");
      expect(tags).toEqual(expect.arrayContaining(["aerobico_bajo", "recuperacion"]));
      expect(tags.length).toBe(2);
    });

    it("transition → aerobico_bajo", () => {
      const tags = inferPieceTags(s([block(1, "Z1", 300)]), "transition");
      expect(tags).toContain("aerobico_bajo");
    });

    it("full_session Z4 → umbral", () => {
      const tags = inferPieceTags(s([block(1, "Z4", 2400)]), "full_session");
      expect(tags).toContain("umbral");
    });

    it("full_session multiple reps → intervalos_series", () => {
      const tags = inferPieceTags(s([block(5, "Z5", 300)]), "full_session");
      expect(tags).toContain("intervalos_series");
    });

    it("zones without Z prefix are ignored gracefully", () => {
      const tags = inferPieceTags(s([block(1, "recovery", 600)]), "main_block");
      expect(Array.isArray(tags)).toBe(true);
    });
  });
});
