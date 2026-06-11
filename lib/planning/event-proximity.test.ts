import { describe, it, expect } from "vitest";
import {
  validateEventProximity,
  type EventInput,
} from "@/lib/planning/event-proximity";

const e = (
  id: number,
  date: string,
  priority: EventInput["priority"],
  distance: EventInput["distance"] = "olympic",
): EventInput => ({ id, date, priority, distance });

describe("validateEventProximity — casos OK", () => {
  it("lista vacía → []", () => {
    expect(validateEventProximity([])).toEqual([]);
  });

  it("1 solo evento → []", () => {
    expect(validateEventProximity([e(1, "2026-05-01", "A")])).toEqual([]);
  });

  it("2 As separadas 60 días → []", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-06-30", "A"),
    ]);
    expect(result).toEqual([]);
  });

  it("B 30 días antes de A (suficiente espacio) → []", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "B"),
      e(2, "2026-05-31", "A"),
    ]);
    expect(result).toEqual([]);
  });
});

describe("validateEventProximity — 2 As muy cerca (error)", () => {
  it("2 As a 30 días → 1 error", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-05-31", "A"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.level).toBe("error");
    expect(result[0]!.rule).toBe("two_a_races_too_close");
    expect(result[0]!.days_between).toBe(30);
    expect(result[0]!.min_required_days).toBe(42);
    expect(result[0]!.events).toEqual([1, 2]);
  });

  it("2 As a 41 días → 1 error", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-06-11", "A"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.rule).toBe("two_a_races_too_close");
    expect(result[0]!.days_between).toBe(41);
  });

  it("2 As a 42 días → [] (exacto boundary)", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-06-12", "A"),
    ]);
    expect(result).toEqual([]);
  });
});

describe("validateEventProximity — B cerca de A (warning)", () => {
  it("B a 10 días de A → warning b_too_close_to_a_taper", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "B"),
      e(2, "2026-05-11", "A"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.level).toBe("warning");
    expect(result[0]!.rule).toBe("b_too_close_to_a_taper");
    expect(result[0]!.days_between).toBe(10);
  });

  it("B a 13 días → warning", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "B"),
      e(2, "2026-05-14", "A"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.level).toBe("warning");
    expect(result[0]!.days_between).toBe(13);
  });

  it("B a 14 días → [] (boundary)", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "B"),
      e(2, "2026-05-15", "A"),
    ]);
    expect(result).toEqual([]);
  });
});

describe("validateEventProximity — edge cases", () => {
  it("Mismo día 2 eventos (A + A) → error same_day_events", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-05-01", "A"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.level).toBe("error");
    expect(result[0]!.rule).toBe("same_day_events");
    expect(result[0]!.days_between).toBe(0);
  });

  it("1 A + múltiples Cs cualquier día (días distintos) → []", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-05-05", "C"),
      e(3, "2026-05-10", "C"),
      e(4, "2026-05-20", "C"),
    ]);
    expect(result).toEqual([]);
  });

  it("C el mismo día que A → info c_same_day_as_major", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-05-01", "C"),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.level).toBe("info");
    expect(result[0]!.rule).toBe("c_same_day_as_major");
  });
});

describe("validateEventProximity — combinatorias complejas", () => {
  it("A + A muy cerca + B muy cerca de la A → múltiples conflictos", () => {
    // A1 (May 1) → A2 (Jun 5) = 35 días → error
    // B (May 25) → A2 (Jun 5) = 11 días → warning
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-05-25", "B"),
      e(3, "2026-06-05", "A"),
    ]);
    // 1 error (A-A) y 1 warning (B-A); A1→B no genera nada.
    expect(result).toHaveLength(2);
    expect(result[0]!.level).toBe("error");
    expect(result[1]!.level).toBe("warning");
  });

  it("Ordenamiento: errores primero, warnings después, info al final", () => {
    // Construimos: 1 info (C mismo día), 1 warning (B cerca A), 1 error (A-A cerca)
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-05-01", "C"), // info: C mismo día A
      e(3, "2026-05-20", "B"),
      e(4, "2026-05-30", "A"), // warning B→A (10d) + error A→A (29d)
    ]);
    // Niveles esperados ordenados: error, error, warning, info
    // (A1-A4 error, error same_day no, solo info... contamos)
    // Conflictos efectivos:
    //   A1 vs C2 → info (mismo día)
    //   A1 vs B3 → ninguno (A→B no es B→A)
    //   A1 vs A4 → error (29d <42)
    //   C2 vs B3 → ninguno (C no compite)
    //   C2 vs A4 → ninguno (C distinto día)
    //   B3 vs A4 → warning (10d <14)
    expect(result.map((w) => w.level)).toEqual([
      "error",
      "warning",
      "info",
    ]);
  });

  it("Mensajes en español con días concretos", () => {
    const result = validateEventProximity([
      e(1, "2026-05-01", "A"),
      e(2, "2026-06-04", "A"), // 34 días
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]!.message_es).toContain("34");
    expect(result[0]!.message_es).toContain("42");
    // Mensaje debe ser español: contiene palabras clave.
    expect(result[0]!.message_es.toLowerCase()).toMatch(/días|carreras|cerca/);
  });
});
