import { describe, it, expect } from "vitest";
import {
  computeEventWindow,
  taperWeeksForEvent,
  validateEventLabeling,
  type EventDistance,
} from "@/lib/planning/event-windows";

describe("computeEventWindow — prioridad A por distancia", () => {
  it("A + sprint → taper=7, recovery=7", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "sprint",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(7);
  });

  it("A + olympic → taper=7, recovery=14", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "olympic",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(14);
  });

  it("A + 70.3 → taper=10, recovery=21", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "70.3",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(10);
    expect(w.recovery_days).toBe(21);
  });

  it("A + ironman → taper=14, recovery=42", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(14);
    expect(w.recovery_days).toBe(42);
  });

  it("A + half_marathon (21K running puro) → taper=10, recovery=14", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "half_marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(10);
    expect(w.recovery_days).toBe(14);
  });

  it("A + marathon (42K running puro) → taper=14, recovery=21", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(14);
    expect(w.recovery_days).toBe(21);
  });

  it("A + custom → taper=7, recovery=14 (defaults razonables tipo olympic)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "custom",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(14);
  });

  it("A: volume_reduction siempre 0.50 y target_tsb {15,25}", () => {
    const distances: EventDistance[] = [
      "sprint",
      "olympic",
      "70.3",
      "ironman",
      "half_marathon",
      "marathon",
      "custom",
    ];
    for (const distance of distances) {
      const w = computeEventWindow({
        priority: "A",
        distance,
        athlete_age: null,
      });
      expect(w.volume_reduction).toBe(0.5);
      expect(w.target_tsb).toEqual({ min: 15, max: 25 });
    }
  });
});

describe("computeEventWindow — ajuste edad (A only)", () => {
  it("A + ironman + age=55 → recovery=55 (42*1.3=54.6 → 55)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: 55,
    });
    expect(w.recovery_days).toBe(55);
  });

  it("A + olympic + age=60 → recovery=18 (14*1.3=18.2 → 18)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "olympic",
      athlete_age: 60,
    });
    expect(w.recovery_days).toBe(18);
  });

  it("A + sprint + age=49 → recovery=7 (sin ajuste si <50)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "sprint",
      athlete_age: 49,
    });
    expect(w.recovery_days).toBe(7);
  });
});

describe("computeEventWindow — prioridad B (distancias cortas)", () => {
  it("B + olympic → taper=3, vol=0.30, rec=3, tsb {5,15}", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: null,
    });
    expect(w).toEqual({
      taper_days: 3,
      volume_reduction: 0.3,
      recovery_days: 3,
      target_tsb: { min: 5, max: 15 },
    });
  });

  it("Edad no afecta a B cuando recovery base <5 días (olympic)", () => {
    const young = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: 25,
    });
    const old = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: 65,
    });
    expect(young.recovery_days).toBe(3);
    expect(old.recovery_days).toBe(3);
  });
});

describe("computeEventWindow — prioridad C (distancias cortas)", () => {
  it("C + sprint → taper=0, vol=0, rec=0, target=null", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "sprint",
      athlete_age: null,
    });
    expect(w).toEqual({
      taper_days: 0,
      volume_reduction: 0,
      recovery_days: 0,
      target_tsb: null,
    });
  });

  it("C + olympic + age=60 → still taper=0, rec=0 (edad no aplica con recovery <5)", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "olympic",
      athlete_age: 60,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(0);
    expect(w.target_tsb).toBeNull();
  });
});

describe("computeEventWindow — edge cases y boundary", () => {
  it("athlete_age=null → no ajuste edad", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
    });
    expect(w.recovery_days).toBe(42);
  });

  it("custom + priority A → defaults equivalentes a olympic (taper 7, rec 14)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "custom",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(14);
  });

  it("A+ironman boundary edad: age=null vs 49 vs 50", () => {
    const wNull = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
    });
    const w49 = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: 49,
    });
    const w50 = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: 50,
    });
    expect(wNull.recovery_days).toBe(42);
    expect(w49.recovery_days).toBe(42);
    // 42 * 1.3 = 54.6 → 55
    expect(w50.recovery_days).toBe(55);
  });
});

describe("computeEventWindow — distancias running puro", () => {
  it("A + 5k → taper=5, recovery=3, vol=0.50, tsb={15,25}", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "5k",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(5);
    expect(w.recovery_days).toBe(3);
    expect(w.volume_reduction).toBe(0.5);
    expect(w.target_tsb).toEqual({ min: 15, max: 25 });
  });

  it("A + 10k → taper=7, recovery=5", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "10k",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(5);
  });

  it("A + half_marathon (running puro) → taper=10, recovery=14", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "half_marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(10);
    expect(w.recovery_days).toBe(14);
  });

  it("A + marathon (running puro) → taper=14, recovery=21", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(14);
    expect(w.recovery_days).toBe(21);
  });

  it("A + ultra → taper=14, recovery=42 (puro running, igual ironman)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ultra",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(14);
    expect(w.recovery_days).toBe(42);
  });

  it("A + half_marathon + age=55 → recovery=18 (14*1.3=18.2→18)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "half_marathon",
      athlete_age: 55,
    });
    expect(w.recovery_days).toBe(18);
  });

  it("A + 10k + age=60 → recovery=7 (5*1.3=6.5→7)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "10k",
      athlete_age: 60,
    });
    expect(w.recovery_days).toBe(7);
  });

  it("B + half_marathon → taper=3, recovery=5 (running puro 21K como B)", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "half_marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(3);
    expect(w.recovery_days).toBe(5);
  });

  it("C + ultra → taper=0, recovery=7 (cuerpo necesita recovery inevitable)", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "ultra",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(7);
    expect(w.target_tsb).toBeNull();
  });

  it("A: todas las nuevas distancias running tienen vol=0.50 y tsb={15,25}", () => {
    const distances: EventDistance[] = ["5k", "10k", "ultra"];
    for (const distance of distances) {
      const w = computeEventWindow({
        priority: "A",
        distance,
        athlete_age: null,
      });
      expect(w.volume_reduction).toBe(0.5);
      expect(w.target_tsb).toEqual({ min: 15, max: 25 });
    }
  });
});

describe("computeEventWindow — B scaling según distancia", () => {
  it("B + sprint → taper=3, recovery=3", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "sprint",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(3);
    expect(w.recovery_days).toBe(3);
  });

  it("B + 5k → taper=3, recovery=3", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "5k",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(3);
    expect(w.recovery_days).toBe(3);
  });

  it("B + 10k → taper=3, recovery=3", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "10k",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(3);
    expect(w.recovery_days).toBe(3);
  });

  it("B + 70.3 → taper=5, recovery=7", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "70.3",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(5);
    expect(w.recovery_days).toBe(7);
  });

  it("B + marathon → taper=5, recovery=7", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(5);
    expect(w.recovery_days).toBe(7);
  });

  it("B + ironman → taper=7, recovery=14", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "ironman",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(14);
  });

  it("B + ultra → taper=7, recovery=14", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "ultra",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(7);
    expect(w.recovery_days).toBe(14);
  });

  it("B + ironman + age=55 → recovery=18 (14*1.3=18.2→18)", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "ironman",
      athlete_age: 55,
    });
    expect(w.recovery_days).toBe(18);
  });

  it("B + olympic + age=60 → recovery=3 (sin ajuste edad porque base <5)", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: 60,
    });
    expect(w.recovery_days).toBe(3);
  });

  it("B + half_marathon + age=55 → recovery=7 (5*1.3=6.5→7, base=5 sí aplica)", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "half_marathon",
      athlete_age: 55,
    });
    expect(w.recovery_days).toBe(7);
  });

  it("B: volume_reduction=0.30 y tsb={5,15} en todas las distancias", () => {
    const distances: EventDistance[] = [
      "sprint",
      "olympic",
      "70.3",
      "ironman",
      "half_marathon",
      "marathon",
      "5k",
      "10k",
      "ultra",
      "custom",
    ];
    for (const distance of distances) {
      const w = computeEventWindow({
        priority: "B",
        distance,
        athlete_age: null,
      });
      expect(w.volume_reduction).toBe(0.3);
      expect(w.target_tsb).toEqual({ min: 5, max: 15 });
    }
  });
});

describe("computeEventWindow — C scaling según distancia", () => {
  it("C + sprint → taper=0, recovery=0", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "sprint",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(0);
  });

  it("C + olympic → taper=0, recovery=0", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "olympic",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(0);
  });

  it("C + 10k → taper=0, recovery=0", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "10k",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(0);
  });

  it("C + half_marathon → taper=0, recovery=2 (desgaste físico inevitable)", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "half_marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(2);
  });

  it("C + marathon → taper=0, recovery=5", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "marathon",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(5);
  });

  it("C + 70.3 → taper=0, recovery=5", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "70.3",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(5);
  });

  it("C + ironman → taper=0, recovery=7", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "ironman",
      athlete_age: null,
    });
    expect(w.taper_days).toBe(0);
    expect(w.recovery_days).toBe(7);
  });

  it("C + ironman + age=55 → recovery=9 (7*1.3=9.1→9)", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "ironman",
      athlete_age: 55,
    });
    expect(w.recovery_days).toBe(9);
  });

  it("C + 10k + age=60 → recovery=0 (sin ajuste, base <5)", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "10k",
      athlete_age: 60,
    });
    expect(w.recovery_days).toBe(0);
  });

  it("C: volume_reduction=0 y target_tsb=null en todas las distancias", () => {
    const distances: EventDistance[] = [
      "sprint",
      "olympic",
      "70.3",
      "ironman",
      "half_marathon",
      "marathon",
      "5k",
      "10k",
      "ultra",
      "custom",
    ];
    for (const distance of distances) {
      const w = computeEventWindow({
        priority: "C",
        distance,
        athlete_age: null,
      });
      expect(w.volume_reduction).toBe(0);
      expect(w.target_tsb).toBeNull();
    }
  });
});

describe("validateEventLabeling — warnings", () => {
  it("A + cualquier distancia → [] (sin warnings)", () => {
    const distances: EventDistance[] = [
      "sprint",
      "olympic",
      "70.3",
      "ironman",
      "half_marathon",
      "marathon",
      "5k",
      "10k",
      "ultra",
      "custom",
    ];
    for (const distance of distances) {
      const result = validateEventLabeling({ priority: "A", distance });
      expect(result).toEqual([]);
    }
  });

  it("B + sprint → [] (OK)", () => {
    expect(validateEventLabeling({ priority: "B", distance: "sprint" })).toEqual(
      [],
    );
  });

  it("B + olympic → [] (OK)", () => {
    expect(
      validateEventLabeling({ priority: "B", distance: "olympic" }),
    ).toEqual([]);
  });

  it("B + 10k → [] (OK)", () => {
    expect(validateEventLabeling({ priority: "B", distance: "10k" })).toEqual(
      [],
    );
  });

  it("B + half_marathon → [] (OK, dentro de rango B normal)", () => {
    expect(
      validateEventLabeling({ priority: "B", distance: "half_marathon" }),
    ).toEqual([]);
  });

  it("B + 70.3 → [info]", () => {
    const result = validateEventLabeling({ priority: "B", distance: "70.3" });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("info");
    expect(result[0].rule).toBe("B+70.3");
    expect(result[0].message_es).toContain("70.3");
  });

  it("B + marathon → [info]", () => {
    const result = validateEventLabeling({
      priority: "B",
      distance: "marathon",
    });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("info");
    expect(result[0].rule).toBe("B+marathon");
  });

  it("B + ironman → [warning] con mensaje específico", () => {
    const result = validateEventLabeling({
      priority: "B",
      distance: "ironman",
    });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("warning");
    expect(result[0].rule).toBe("B+ironman");
    expect(result[0].message_es).toContain("Ironman");
    expect(result[0].message_es).toContain("A");
  });

  it("B + ultra → [warning]", () => {
    const result = validateEventLabeling({ priority: "B", distance: "ultra" });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("warning");
    expect(result[0].rule).toBe("B+ultra");
  });

  it("C + 5k → [] (OK)", () => {
    expect(validateEventLabeling({ priority: "C", distance: "5k" })).toEqual(
      [],
    );
  });

  it("C + 10k → [] (OK)", () => {
    expect(validateEventLabeling({ priority: "C", distance: "10k" })).toEqual(
      [],
    );
  });

  it("C + olympic → [] (OK)", () => {
    expect(
      validateEventLabeling({ priority: "C", distance: "olympic" }),
    ).toEqual([]);
  });

  it("C + half_marathon → [warning]", () => {
    const result = validateEventLabeling({
      priority: "C",
      distance: "half_marathon",
    });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("warning");
    expect(result[0].rule).toBe("C+half_marathon");
    expect(result[0].message_es).toContain("medio maratón");
  });

  it("C + marathon → [warning]", () => {
    const result = validateEventLabeling({
      priority: "C",
      distance: "marathon",
    });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("warning");
    expect(result[0].rule).toBe("C+marathon");
  });

  it("C + 70.3 → [warning]", () => {
    const result = validateEventLabeling({ priority: "C", distance: "70.3" });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("warning");
    expect(result[0].rule).toBe("C+70.3");
  });

  it("C + ironman → [error] con mensaje específico", () => {
    const result = validateEventLabeling({
      priority: "C",
      distance: "ironman",
    });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("error");
    expect(result[0].rule).toBe("C+ironman");
    expect(result[0].message_es).toContain("Ironman");
    expect(result[0].message_es).toContain("B");
  });

  it("C + ultra → [error]", () => {
    const result = validateEventLabeling({ priority: "C", distance: "ultra" });
    expect(result).toHaveLength(1);
    expect(result[0].severity).toBe("error");
    expect(result[0].rule).toBe("C+ultra");
  });

  it("Warnings tienen estructura correcta (severity, rule, message_es)", () => {
    const result = validateEventLabeling({
      priority: "C",
      distance: "ironman",
    });
    // Si este input dejara de producir avisos, las 8 aserciones de abajo no se
    // ejecutarían y el test quedaría verde sin comprobar la estructura.
    expect(result.length).toBeGreaterThan(0);
    for (const w of result) {
      expect(w).toHaveProperty("severity");
      expect(["error", "warning", "info"]).toContain(w.severity);
      expect(w).toHaveProperty("rule");
      expect(typeof w.rule).toBe("string");
      expect(w.rule.length).toBeGreaterThan(0);
      expect(w).toHaveProperty("message_es");
      expect(typeof w.message_es).toBe("string");
      expect(w.message_es.length).toBeGreaterThan(0);
    }
  });

  it("Mensajes están en español (palabras castellanas)", () => {
    const cases: Array<{ priority: "B" | "C"; distance: EventDistance }> = [
      { priority: "B", distance: "ironman" },
      { priority: "B", distance: "70.3" },
      { priority: "C", distance: "half_marathon" },
      { priority: "C", distance: "ironman" },
    ];
    for (const c of cases) {
      const result = validateEventLabeling(c);
      expect(result.length).toBeGreaterThan(0);
      // Comprobamos que aparezca al menos una palabra/raíz típica española
      const text = result.map((r) => r.message_es).join(" ");
      const hasSpanish =
        /\b(un|una|como|días|recuperar|recuperación|considera|mejor|sin|cuerpo|necesita|asegúrate|debería|reducir|desgaste|físico|inevitable)\b/i.test(
          text,
        );
      expect(hasSpanish).toBe(true);
    }
  });
});

describe("computeEventWindow — taper que DIVERGE por metodología", () => {
  // (a) Sin methodology_taper → idéntico a hoy (valores planos por prioridad).
  it("A sin methodology_taper → volume_reduction=0.5 (comportamiento previo)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
    });
    expect(w.volume_reduction).toBe(0.5);
  });

  it("B sin methodology_taper → volume_reduction=0.3 (comportamiento previo)", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: null,
    });
    expect(w.volume_reduction).toBe(0.3);
  });

  it("methodology_taper presente pero volume_reduction=null → fallback plano", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
      methodology_taper: { volume_reduction: null, strategy: "volume_down_intensity_hold" },
    });
    expect(w.volume_reduction).toBe(0.5);
  });

  // (b) Con deload_volume_reduction_pct distinto por metodología → divergencia.
  it("A con metodología 'descarga' 40% (0.40) → volume_reduction=0.40 (≠ 0.5 plano)", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.4 },
    });
    expect(w.volume_reduction).toBe(0.4);
  });

  it("B con metodología 'descarga' 40% (0.40) → volume_reduction=0.40 (≠ 0.3 plano)", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.4 },
    });
    expect(w.volume_reduction).toBe(0.4);
  });

  it("dos metodologías con pct distinto → volume_reduction distinto (divergencia real)", () => {
    const friel = computeEventWindow({
      priority: "A",
      distance: "70.3",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.4 }, // deload 40%
    });
    const otra = computeEventWindow({
      priority: "A",
      distance: "70.3",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.6 }, // deload 60%
    });
    expect(friel.volume_reduction).toBe(0.4);
    expect(otra.volume_reduction).toBe(0.6);
    expect(friel.volume_reduction).not.toBe(otra.volume_reduction);
  });

  it("el taper de la metodología NO cambia taper_days, recovery_days ni target_tsb", () => {
    const base = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: 55,
    });
    const conTaper = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: 55,
      methodology_taper: { volume_reduction: 0.4 },
    });
    expect(conTaper.taper_days).toBe(base.taper_days);
    expect(conTaper.recovery_days).toBe(base.recovery_days);
    expect(conTaper.target_tsb).toEqual(base.target_tsb);
  });

  // (c) Clamp defensivo a [0.2, 0.8].
  it("clamp inferior: volume_reduction=0.05 → 0.2", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.05 },
    });
    expect(w.volume_reduction).toBe(0.2);
  });

  it("clamp superior: volume_reduction=0.95 → 0.8", () => {
    const w = computeEventWindow({
      priority: "B",
      distance: "olympic",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.95 },
    });
    expect(w.volume_reduction).toBe(0.8);
  });

  it("valor no finito (NaN) → fallback plano", () => {
    const w = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
      methodology_taper: { volume_reduction: Number.NaN },
    });
    expect(w.volume_reduction).toBe(0.5);
  });

  it("prioridad C ignora methodology_taper (sin taper) → volume_reduction=0", () => {
    const w = computeEventWindow({
      priority: "C",
      distance: "ironman",
      athlete_age: null,
      methodology_taper: { volume_reduction: 0.4 },
    });
    expect(w.volume_reduction).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// taperWeeksForEvent — FUENTE ÚNICA de las semanas del mesociclo de descarga
// ---------------------------------------------------------------------------

describe("taperWeeksForEvent — la prioridad manda", () => {
  it("C = train-through: 0 semanas en cualquier distancia y ventana", () => {
    for (const d of ["ironman", "marathon", "olympic", "5k"] as EventDistance[]) {
      expect(taperWeeksForEvent({ priority: "C", distance: d, plan_weeks: 40 })).toBe(0);
    }
  });

  it("B = afilamiento corto (1 sem): una carrera B no merece perder forma", () => {
    for (const d of ["ironman", "ultra", "marathon", "70.3", "sprint"] as EventDistance[]) {
      expect(taperWeeksForEvent({ priority: "B", distance: d, plan_weeks: 40 })).toBe(1);
    }
  });

  it("un Ironman B NO afina como un Ironman A", () => {
    const a = taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: 32 });
    const b = taperWeeksForEvent({ priority: "B", distance: "ironman", plan_weeks: 32 });
    expect(a).toBeGreaterThan(b);
  });
});

describe("taperWeeksForEvent — la distancia manda (un IM no afina como un 10k)", () => {
  it("prioridad A escala con la distancia en ventana normal (<28 sem)", () => {
    const w = (d: EventDistance) =>
      taperWeeksForEvent({ priority: "A", distance: d, plan_weeks: 20 });
    expect(w("5k")).toBe(1);
    expect(w("10k")).toBe(1);
    expect(w("sprint")).toBe(1);
    expect(w("olympic")).toBe(1);
    expect(w("half_marathon")).toBe(2);
    expect(w("70.3")).toBe(2);
    expect(w("marathon")).toBe(2);
    expect(w("ironman")).toBe(2);
    expect(w("ultra")).toBe(2);
  });

  it("es monótona: a más distancia, nunca menos taper", () => {
    const orden: EventDistance[] = ["5k", "10k", "olympic", "70.3", "ironman"];
    const vals = orden.map((d) =>
      taperWeeksForEvent({ priority: "A", distance: d, plan_weeks: 32 }),
    );
    for (let i = 1; i < vals.length; i++) {
      expect(vals[i]!).toBeGreaterThanOrEqual(vals[i - 1]!);
    }
  });

  it("distancia nula/desconocida → genérico (1 sem), no revienta", () => {
    expect(taperWeeksForEvent({ priority: "A", distance: null, plan_weeks: 32 })).toBe(1);
    expect(taperWeeksForEvent({ priority: "A", distance: undefined, plan_weeks: 32 })).toBe(1);
    expect(taperWeeksForEvent({ priority: "A", distance: "olimpico", plan_weeks: 32 })).toBe(1);
    expect(taperWeeksForEvent({ priority: "A", distance: "custom", plan_weeks: 32 })).toBe(1);
  });
});

describe("taperWeeksForEvent — la 3ª semana es de fondo, no solo de ventana larga", () => {
  it("A + fondo (14 días de taper) + ventana ≥28 sem → 3 semanas", () => {
    for (const d of ["ironman", "marathon", "ultra"] as EventDistance[]) {
      expect(taperWeeksForEvent({ priority: "A", distance: d, plan_weeks: 28 })).toBe(3);
      expect(taperWeeksForEvent({ priority: "A", distance: d, plan_weeks: 39 })).toBe(3);
      // Justo por debajo del umbral: sigue en 2.
      expect(taperWeeksForEvent({ priority: "A", distance: d, plan_weeks: 27 })).toBe(2);
    }
  });

  it("70.3 y media maratón NO afinan 3 semanas por muy largo que sea el plan", () => {
    // Doctrina: 10 días (docs/CREAR-METODOLOGIA-cuestionario-entrenador §6),
    // no 14 → nunca 3 semanas. La versión anterior de `taperWeeksFor` metía a
    // toda la banda "long" (incluida media maratón) en el mismo saco y les
    // daba 3 semanas de afinamiento en planes largos.
    for (const d of ["70.3", "half_marathon"] as EventDistance[]) {
      expect(taperWeeksForEvent({ priority: "A", distance: d, plan_weeks: 40 })).toBe(2);
    }
  });

  it("una B nunca se gana la 3ª semana, ni con ventana enorme", () => {
    expect(taperWeeksForEvent({ priority: "B", distance: "ironman", plan_weeks: 52 })).toBe(1);
  });

  it("sin plan_weeks no se aplica la 3ª semana (el llamante no tiene ventana)", () => {
    expect(taperWeeksForEvent({ priority: "A", distance: "ironman" })).toBe(2);
    expect(taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: null })).toBe(2);
  });
});

describe("taperWeeksForEvent — el taper nunca se come la carga", () => {
  it("recorta para dejar ≥4 semanas de carga", () => {
    expect(taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: 6 })).toBe(2);
    expect(taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: 5 })).toBe(1);
    expect(taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: 4 })).toBe(0);
  });

  it("con la 3ª semana en juego el suelo se sigue respetando", () => {
    // 30 sem: 3 de taper dejan 27 de carga → cabe.
    expect(taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: 30 })).toBe(3);
  });

  it("plan_weeks no finito se ignora sin romper", () => {
    expect(
      taperWeeksForEvent({ priority: "A", distance: "ironman", plan_weeks: Number.NaN }),
    ).toBe(2);
  });
});

describe("taperWeeksForEvent vs taper_days — DOS PREGUNTAS DISTINTAS", () => {
  it("las semanas del mesociclo NO son taper_days/7, y no deben serlo", () => {
    // El mesociclo baja en rampa (0.60 → 0.55 → 0.50); el recorte profundo del
    // 41-60% son los últimos 10-14 días. Las dos cifras son correctas y miden
    // cosas distintas — ver la cabecera de event-windows.ts.
    const win = computeEventWindow({
      priority: "A",
      distance: "ironman",
      athlete_age: null,
    });
    const weeks = taperWeeksForEvent({
      priority: "A",
      distance: "ironman",
      plan_weeks: 39,
    });
    expect(win.taper_days).toBe(14);
    expect(weeks).toBe(3);
    expect(weeks).not.toBe(Math.ceil(win.taper_days / 7));
  });

  it("taper_days sigue siendo la ventana en DÍAS (la convergencia no la toca)", () => {
    const w = (d: EventDistance) =>
      computeEventWindow({ priority: "A", distance: d, athlete_age: null }).taper_days;
    expect(w("ironman")).toBe(14);
    expect(w("70.3")).toBe(10);
    expect(w("10k")).toBe(7);
    expect(w("5k")).toBe(5);
  });
});
