/**
 * Los nombres del roster, tapados: la ÚNICA regla, la que usan el prompt del
 * resumen y los precedentes de `leer.ts`. Reúne los casos que antes probaba
 * cada rama por su lado (`resumen-temporada-historica.test.ts` y `leer.test.ts`).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { MARCA_ATLETA, leerPalabrasDelRoster, palabrasDelRoster, taparNombres } from "./nombres-del-roster";

// Nombres INVENTADOS.
const COACH = "c0ac0000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("palabrasDelRoster", () => {
  it("toma nombres y apellidos sin tildes ni partículas, y deja fuera los de menos de 3 letras", () => {
    const palabras = palabrasDelRoster([
      { nombre: "Lucía", apellidos: "Fernández de la Rosa" },
      { nombre: "Al", apellidos: "Ruiz" },
      { nombre: null, apellidos: null },
    ]);
    expect([...palabras].sort()).toEqual(["fernandez", "lucia", "rosa", "ruiz"]);
  });
});

describe("taparNombres", () => {
  const palabras = palabrasDelRoster([
    { nombre: "Lucía", apellidos: "Fernández de la Rosa" },
    { nombre: "María José", apellidos: "Núñez del Río" },
    { nombre: "Luis", apellidos: "García-Vela" },
    { nombre: "Al", apellidos: "Ruiz" },
  ]);

  it("con o sin tildes, en mayúsculas o minúsculas, y una racha (también con guion) en UN «[atleta]»", () => {
    expect(taparNombres("Rodaje con Lucía", palabras)).toBe(`Rodaje con ${MARCA_ATLETA}`);
    expect(taparNombres("LUCIA FERNANDEZ al 100%", palabras)).toBe(`${MARCA_ATLETA} al 100%`);
    expect(taparNombres("Series con lucia y ruiz", palabras)).toBe(`Series con ${MARCA_ATLETA} y ${MARCA_ATLETA}`);
    expect(taparNombres("Con maria jose NUÑEZ y luis garcia-vela", palabras)).toBe(
      `Con ${MARCA_ATLETA} y ${MARCA_ATLETA}`,
    );
  });

  it("palabra entera: no toca trozos de palabra, partículas ni lo que no es nombre", () => {
    expect(taparNombres("Rosales 4x500 Z4 al umbral", palabras)).toBe("Rosales 4x500 Z4 al umbral");
    // «luisa» o «riojano» no son «luis» ni «rio»; «del» es partícula.
    expect(taparNombres("luisa, riojano", palabras)).toBe("luisa, riojano");
    expect(taparNombres("bloque del mes", palabras)).toBe("bloque del mes");
    expect(taparNombres("", palabras)).toBe("");
    expect(taparNombres("Lucía", new Set())).toBe("Lucía");
  });
});

describe("leerPalabrasDelRoster", () => {
  it("lee SOLO el roster del entrenador", async () => {
    const bd = new BdFalsa({
      athletes: [
        { id: "a1", coach_id: COACH, first_name: "Lucía", last_name: "Fernández" },
        { id: "a2", coach_id: "otro-coach", first_name: "Rigoberto", last_name: "Nadie" },
      ],
    });
    const r = await leerPalabrasDelRoster(bd.cliente(), COACH);
    expect(r.ok && [...r.palabras].sort()).toEqual(["fernandez", "lucia"]);
  });

  it("pagina: con más de 1.000 atletas no se pierde ninguno (PostgREST corta en 1.000 sin avisar)", async () => {
    const atletas = Array.from({ length: 1_050 }, (_, i) => ({
      id: `a-${String(i).padStart(4, "0")}`,
      coach_id: COACH,
      first_name: `Nombre${i}`,
      last_name: "",
    }));
    const r = await leerPalabrasDelRoster(new BdFalsa({ athletes: atletas }).cliente(), COACH);
    expect(r.ok && r.palabras.has("nombre1049")).toBe(true);
  });

  it("un fallo de lectura es un error, no un roster vacío (sin la lista no hay garantía de tapar)", async () => {
    const bd = new BdFalsa({ athletes: [] });
    bd.fallar("athletes", "select", { code: "57014", message: "statement timeout" });
    expect(await leerPalabrasDelRoster(bd.cliente(), COACH)).toMatchObject({ ok: false, error: { code: "57014" } });
  });
});
