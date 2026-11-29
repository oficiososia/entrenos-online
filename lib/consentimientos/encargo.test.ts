import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CASILLA_ENCARGO, CLAUSULAS_ENCARGO, encargoVigente, textoDelEncargo, VERSION_ENCARGO } from "./encargo";

/** EL ENCARGO DEL ART. 28: el texto del código es el del documento y la versión, la de la base. */
const RAIZ = path.resolve(__dirname, "../..");
const DOC = readFileSync(path.join(RAIZ, "docs/legal/preparar-carrera/CONTRATO-ENCARGADO.md"), "utf8");
const SQL = readFileSync(path.join(RAIZ, "supabase/migrations/20261129150000_d7_revisar.sql"), "utf8");

describe("encargo del tratamiento", () => {
  it("la entrada y las 12 cláusulas, letra a letra, están en CONTRATO-ENCARGADO.md, con la casilla y la versión", () => {
    expect(CLAUSULAS_ENCARGO).toHaveLength(13);
    for (const c of CLAUSULAS_ENCARGO) expect(DOC, c.slice(0, 40)).toContain(c);
    expect(DOC).toContain(CASILLA_ENCARGO);
    expect(DOC).toContain(VERSION_ENCARGO);
  });

  it("la versión es la de la base (`private.encargo_version_vigente`) y el texto cabe en su CHECK", () => {
    expect(SQL).toContain(`select '${VERSION_ENCARGO}'::text`);
    const t = textoDelEncargo();
    expect(t.length).toBeGreaterThanOrEqual(200);
    expect(t.length).toBeLessThanOrEqual(12000);
    expect(t.startsWith(`Encargo del tratamiento (${VERSION_ENCARGO})`)).toBe(true);
    expect(VERSION_ENCARGO).toMatch(/^[a-z0-9.-]{1,40}$/);
  });

  it("vigente solo con la versión de hoy (falla cerrado)", () => {
    expect(encargoVigente(null)).toBe(false);
    expect(encargoVigente([{ version: "encargo-2026-01-01.1", aceptado_at: "x" }])).toBe(false);
    expect(encargoVigente([{ version: VERSION_ENCARGO, aceptado_at: "x" }])).toBe(true);
  });
});
