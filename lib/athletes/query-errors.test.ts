import { describe, it, expect, vi } from "vitest";

import { describeQueryError, throwOnQueryError } from "@/lib/athletes/query-errors";

/**
 * El defecto que originó este fichero, tal cual salió en el servidor:
 *
 *     [countTestAthletes] { message: '' }
 *     [RosterSection] Error: [countTestAthletes]:  (código ?)
 *
 * Ni mensaje, ni código, ni tabla, ni estado. La consulta era CORRECTA (con
 * permisos plenos devuelve 13 filas): lo que fallaba era la sesión. Estas
 * pruebas fijan que el mensaje nuevo diga las tres cosas que a ese le faltaban
 * —contra qué tabla iba, qué respondió el servidor, y que no hay más detalle—
 * y que el caso normal no pierda nada de lo que ya decía.
 */

/* ------------------------------------------------------------------ */
/* 1. El caso que reventaba: cuerpo vacío por `head: true`             */
/* ------------------------------------------------------------------ */

describe("error SIN mensaje (PostgREST no devuelve cuerpo con head: true)", () => {
  it("un 401 se nombra como SESIÓN RECHAZADA, no como fallo de lectura", () => {
    const msg = describeQueryError(
      "countTestAthletes",
      { message: "", code: undefined as unknown as string },
      { tabla: "athletes", status: 401 },
    );

    // Lo que el mensaje viejo no decía y ahora sí:
    expect(msg).toContain("athletes"); // contra qué tabla
    expect(msg).toContain("401"); // qué respondió el servidor
    expect(msg).toMatch(/RECHAZÓ la sesión/); // y de quién es la culpa

    // Y lo que NO debe volver a aparecer: el "(código ?)" mudo.
    expect(msg).not.toMatch(/\(código \?\)/);
  });

  it("un 403 se trata igual que el 401 (las dos son sesión rechazada)", () => {
    const msg = describeQueryError(
      "countTestAthletes",
      { message: "", code: undefined as unknown as string },
      { tabla: "athletes", status: 403 },
    );
    expect(msg).toMatch(/RECHAZÓ la sesión/);
    expect(msg).toContain("403");
  });

  it("un status que NO es de auth no se disfraza de sesión rechazada, pero sigue diciendo tabla y estado", () => {
    const msg = describeQueryError(
      "countCoachPeriodizations",
      { message: "", code: undefined as unknown as string },
      { tabla: "periodizations", status: 500 },
    );

    expect(msg).toContain("periodizations");
    expect(msg).toContain("500");
    expect(msg).toMatch(/SIN DETALLE/);
    // Mutación que quiero cazar: tratar CUALQUIER vacío como 401.
    expect(msg).not.toMatch(/RECHAZÓ la sesión/);
  });

  it("sin mensaje Y sin status: lo admite en voz alta en vez de fingir un código", () => {
    const msg = describeQueryError(
      "countTestAthletes",
      { message: "", code: undefined as unknown as string },
      { tabla: "athletes", status: undefined },
    );

    expect(msg).toContain("athletes");
    expect(msg).toMatch(/sin status HTTP/);
    expect(msg).not.toMatch(/\(código \?\)/);
  });

  it("un mensaje de solo espacios cuenta como vacío (no produce un texto en blanco)", () => {
    const msg = describeQueryError(
      "countTestAthletes",
      { message: "   ", code: undefined as unknown as string },
      { tabla: "athletes", status: 401 },
    );
    expect(msg).toMatch(/RECHAZÓ la sesión/);
  });
});

/* ------------------------------------------------------------------ */
/* 2. El caso normal NO puede perder nada                              */
/* ------------------------------------------------------------------ */

describe("error CON mensaje: se conserva entero", () => {
  it("mantiene mensaje y código grepeables (57014, statement timeout)", () => {
    const msg = describeQueryError(
      "fetchAthletesRaw",
      { message: "canceling statement due to statement timeout", code: "57014" },
      { tabla: "athletes", status: 500 },
    );

    expect(msg).toContain("57014");
    expect(msg).toContain("canceling statement due to statement timeout");
    expect(msg).toContain("athletes");
  });

  it("un fallo de conexión sin código Postgres conserva el texto y marca el código como desconocido", () => {
    const msg = describeQueryError(
      "fetchAthleteById",
      { message: "fetch failed", code: undefined as unknown as string },
      { tabla: "athletes", status: undefined },
    );

    expect(msg).toContain("fetch failed");
    expect(msg).toContain("(código ?)");
  });

  it("con mensaje real NO se cuela el texto de 'sin detalle' aunque el status sea 401", () => {
    // Mutación que quiero cazar: mirar el status ANTES que el mensaje.
    const msg = describeQueryError(
      "fetchAthletesList",
      { message: "No suitable key or wrong key type", code: "PGRST301" },
      { tabla: "athletes", status: 401 },
    );

    expect(msg).toContain("PGRST301");
    expect(msg).toContain("No suitable key or wrong key type");
    expect(msg).not.toMatch(/SIN DETALLE/);
  });
});

/* ------------------------------------------------------------------ */
/* 3. throwOnQueryError: cuándo lanza y cuándo no                      */
/* ------------------------------------------------------------------ */

describe("throwOnQueryError", () => {
  it("sin error no hace NADA (ni lanza ni ensucia el log)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() =>
      throwOnQueryError("countTestAthletes", null, { tabla: "athletes", status: 200 }),
    ).not.toThrow();
    expect(() =>
      throwOnQueryError("countTestAthletes", undefined, {
        tabla: "athletes",
        status: 200,
      }),
    ).not.toThrow();
    expect(spy).not.toHaveBeenCalled();

    spy.mockRestore();
  });

  it("lanza con el MISMO texto que describe, y registra el objeto crudo con su status", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = { message: "", code: undefined as unknown as string };
    const origen = { tabla: "athletes", status: 401 };

    expect(() => throwOnQueryError("countTestAthletes", error, origen)).toThrow(
      describeQueryError("countTestAthletes", error, origen),
    );

    // El crudo va al log además del texto: `details`/`hint`, cuando existen,
    // no caben en el mensaje pero siguen haciendo falta para depurar.
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("athletes"), {
      error,
      status: 401,
    });

    spy.mockRestore();
  });
});
