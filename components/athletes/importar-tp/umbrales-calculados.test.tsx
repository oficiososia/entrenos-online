import { describe, expect, it } from "vitest";

import { lineaDeUmbrales } from "./umbrales-calculados";

describe("lineaDeUmbrales — una línea por atleta, nada tragado", () => {
  it("lo normal: temporadas y sesiones recalculadas", () => {
    const l = lineaDeUmbrales({ ok: true, temporadas: 1, tss: { estado: "recalculado", actualizadas: 1, sinBase: 0, bloqueadas: 0 } });
    expect(l).toEqual({ texto: "Umbrales de 1 temporada calculados de su histórico · TSS recalculado en 1 sesión", aviso: false });
  });

  it("sesiones sin base: se dicen", () => {
    const l = lineaDeUmbrales({ ok: true, temporadas: 2, tss: { estado: "recalculado", actualizadas: 10, sinBase: 4, bloqueadas: 0 } });
    expect(l.texto).toMatch(/4 sesiones sin base para calcularlo/);
    expect(l.aviso).toBe(false);
  });

  it("permisos: aviso", () => {
    const l = lineaDeUmbrales({ ok: true, temporadas: 2, tss: { estado: "recalculado", actualizadas: 10, sinBase: 0, bloqueadas: 2 } });
    expect(l.aviso).toBe(true);
    expect(l.texto).toMatch(/2 no se dejaron recalcular \(permisos\)/);
  });

  it("umbrales guardados pero TSS fallido: aviso con el camino", () => {
    const l = lineaDeUmbrales({ ok: true, temporadas: 2, tss: { estado: "fallido", motivo: "timeout" } });
    expect(l.aviso).toBe(true);
    expect(l.texto).toMatch(/TSS no se pudo recalcular \(timeout\).*«Recalcular TSS»/);
  });

  it("el cálculo falla: aviso, las sesiones están guardadas y el botón de la ficha es el camino", () => {
    const l = lineaDeUmbrales({ ok: false, error: "Falta aplicar la migración." });
    expect(l.aviso).toBe(true);
    expect(l.texto).toBe(
      "No he podido calcular sus umbrales (Falta aplicar la migración). Las sesiones están guardadas; calcúlalos con «Calcular» en su ficha, pestaña Zonas.",
    );
  });
});
