import { describe, expect, it } from "vitest";

import { mensajeDeErrorIcu } from "@/lib/athletes/alta";

describe("mensajeDeErrorIcu", () => {
  it("traduce el id de intervals.icu repetido", () => {
    expect(
      mensajeDeErrorIcu({ code: "23505", message: 'duplicate key value violates unique constraint "athletes_icu_id_unico"' }),
    ).toMatch(/ya está en otra ficha/);
  });

  it("traduce el rechazo a una cuenta de prueba", () => {
    expect(
      mensajeDeErrorIcu({ code: "42501", message: "Solo una cuenta de entrenador puede enlazar una ficha con intervals.icu" }),
    ).toMatch(/cuenta de prueba/);
  });

  it("deja pasar los demás errores", () => {
    expect(mensajeDeErrorIcu({ code: "23505", message: "athletes_email_unico" })).toBeNull();
    expect(mensajeDeErrorIcu({ code: "42501", message: "La cuenta enlazada a una ficha" })).toBeNull();
    expect(mensajeDeErrorIcu(null)).toBeNull();
  });
});
