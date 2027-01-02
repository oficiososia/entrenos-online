import { describe, expect, it } from "vitest";

import { formatHoras } from "./resumen-semana-prevista";

describe("Formato de las horas", () => {
  it("formatHoras redondea a minutos y rellena", () => {
    expect(formatHoras(18000)).toBe("5:00");
    expect(formatHoras(5400)).toBe("1:30");
    expect(formatHoras(300)).toBe("0:05");
    expect(formatHoras(0)).toBe("0:00");
  });
});
