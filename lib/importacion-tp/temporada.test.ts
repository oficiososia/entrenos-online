import { describe, expect, it } from "vitest";

import { temporadaDe } from "./temporada";

describe("temporadaDe — el corte del 1 de julio", () => {
  it("el 1-jul abre la temporada nueva y el 30-jun cierra la anterior", () => {
    expect(temporadaDe("2025-06-30")).toEqual({ inicio: "2024-07-01", fin: "2025-06-30", etiqueta: "24/25" });
    expect(temporadaDe("2025-07-01")).toEqual({ inicio: "2025-07-01", fin: "2026-06-30", etiqueta: "25/26" });
  });

  it("de agosto a diciembre es la temporada que empieza ese año; de enero a junio, la que empezó el anterior", () => {
    expect(temporadaDe("2025-10-14").etiqueta).toBe("25/26");
    expect(temporadaDe("2026-01-02").etiqueta).toBe("25/26");
    expect(temporadaDe("2026-06-15").etiqueta).toBe("25/26");
  });

  it("el cambio de siglo no rompe la etiqueta", () => {
    expect(temporadaDe("2099-09-01").etiqueta).toBe("99/00");
  });
});
