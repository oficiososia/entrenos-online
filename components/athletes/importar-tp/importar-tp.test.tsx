import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import type { ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";
import type { ImportacionAnterior, LecturaDeAnteriores } from "@/lib/importacion-tp/anteriores";
import { CONSENTIMIENTO_TEXTO, CONSENTIMIENTO_VERSION } from "@/lib/importacion-tp/consentimiento";

/**
 * LA PANTALLA DE IMPORTACIÓN, de punta a punta en jsdom: el cuadro de texto y el
 * estado de cada línea, la lectura de los ZIP (los fixtures SINTÉTICOS de
 * `tests/fixtures/`), el emparejado, la pasada en seco, el consentimiento, el
 * resultado de crear con su «Deshacer» y «Importaciones anteriores».
 *
 * Las server actions están simuladas: aquí se prueba lo que la pantalla LE
 * MANDA y lo que enseña de lo que vuelve. Aplicar y deshacer de verdad se
 * prueban contra la base falsa en `aplicar-core.test.ts` y `deshacer-core.test.ts`.
 */

const aplicarAction = vi.fn();
const deshacerAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/(app)/athletes/importar/importar-actions", () => ({
  aplicarImportacionAction: (...a: unknown[]) => aplicarAction(...a),
  deshacerImportacionAction: (...a: unknown[]) => deshacerAction(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { ImportarTp } = await import("@/components/athletes/importar-tp/importar-tp");

const FIXTURES = path.resolve(__dirname, "../../../tests/fixtures");
const ZIP_1 = "WorkoutExport-Muestra-Ana-2025-07-01-2026-07-01.zip";
const ZIP_2 = "WorkoutExport-Muestra-Ana-2026-07-01-2026-10-01.zip";

function archivo(nombre: string, comoNombre = nombre): File {
  const b = fs.readFileSync(path.join(FIXTURES, nombre));
  const f = new File([new Uint8Array(b)], comoNombre);
  // jsdom no trae `Blob.arrayBuffer()`: el navegador sí.
  if (typeof f.arrayBuffer !== "function") {
    Object.defineProperty(f, "arrayBuffer", {
      value: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    });
  }
  return f;
}

// Nombres y emails INVENTADOS.
const roster = [
  { id: "r1", nombre: "Lucía", apellidos: "Garrido Sanz", email: "lucia@ejemplo.test" },
  { id: "r2", nombre: "Mario", apellidos: "Ortiz", email: null },
];
const grupos = [{ id: "g1", nombre: "Élite" }];
const anterioresVacias: LecturaDeAnteriores = { estado: "ok", importaciones: [] };

function pantalla(extra: Partial<React.ComponentProps<typeof ImportarTp>> = {}) {
  return (
    <ImportarTp
      roster={roster}
      grupos={grupos}
      grupoInicialId={null}
      avisoDelEnlace={null}
      anteriores={anterioresVacias}
      nombreDeLaMigracion="20261014130100_importaciones_tp.sql"
      {...extra}
    />
  );
}

function pintar(extra: Partial<React.ComponentProps<typeof ImportarTp>> = {}) {
  return render(pantalla(extra));
}

const cuadro = () => screen.getByLabelText(/Nombre · Apellidos · Email · Grupo/) as HTMLTextAreaElement;
const escribir = (t: string) => fireEvent.change(cuadro(), { target: { value: t } });
const pasoAtletas = () => screen.getByRole("region", { name: /Atletas/ });
const pasoFicheros = () => screen.getByRole("region", { name: /Ficheros/ });
const pasoPasada = () => screen.getByRole("region", { name: /Pasada en seco/ });

async function elegirFicheros(...fs: File[]) {
  fireEvent.change(screen.getByTestId("entrada-de-ficheros"), { target: { files: fs } });
  await waitFor(() => expect(within(pasoFicheros()).getAllByTestId("fichero").length).toBeGreaterThan(0));
}

const creadoOk = (extra: Partial<Extract<ResultadoAplicar, { ok: true }>> = {}): ResultadoAplicar => ({
  ok: true,
  importacionId: "11111111-1111-4111-8111-111111111111",
  atletas: [{ id: "n1", nombre: "Ana Muestra", linea: 1, grupo: null }],
  gruposCreados: [],
  yaExistian: [],
  planesDeGrupo: [],
  ...extra,
});

beforeEach(() => {
  aplicarAction.mockReset();
  deshacerAction.mockReset();
  refresh.mockReset();
});
afterEach(() => cleanup());

describe("paso 1 · el estado de cada línea, en vivo", () => {
  it("nueva · ya existe · error con su motivo, y el recuento", () => {
    pintar();
    escribir(
      [
        "Ana;Muestra;ana@ejemplo.test",
        "Mario;Ortiz",
        "Pedro;Gil;lucia@ejemplo.test",
        "Bea;Soto;esto-no-es-un-email",
      ].join("\n"),
    );
    const filas = within(pasoAtletas()).getAllByTestId("linea-alta");
    expect(filas.map((f) => f.getAttribute("data-estado"))).toEqual(["nueva", "ya_existe", "error", "error"]);
    expect(within(filas[2]).getByText(/Este email ya lo usa otra ficha/)).toBeTruthy();
    expect(within(filas[3]).getByText(/no es un email válido/)).toBeTruthy();
    expect(screen.getByTestId("resumen-lineas").textContent).toMatch(/4 líneas.*1 nueva.*1 ya existe.*2 con error/);
  });

  it("un grupo que no existe sale con «crear el grupo X» MARCADO; desmarcarlo deja a sus atletas sin grupo", () => {
    pintar();
    escribir("Ana;Muestra;;Club Norte\nBea;Soto;;Club Norte");
    const casilla = within(screen.getByTestId("grupos-nuevos")).getByRole("checkbox") as HTMLInputElement;
    expect(casilla.checked).toBe(true);
    expect(screen.getByTestId("grupos-nuevos").textContent).toContain("Club Norte");

    fireEvent.click(casilla);
    expect((within(screen.getByTestId("grupos-nuevos")).getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    expect(screen.getAllByText(/se creará sin grupo/).length).toBeGreaterThan(0);
    // La casilla sigue ahí para poder volver a marcarla.
    fireEvent.click(within(screen.getByTestId("grupos-nuevos")).getByRole("checkbox"));
    expect(screen.queryAllByText(/este atleta se creará sin grupo/)).toHaveLength(0);
  });

  it("el grupo de `?grupo=` se da a las líneas que no traen uno", () => {
    pintar({ grupoInicialId: "g1" });
    escribir("Ana;Muestra\nBea;Soto;;Club Norte");
    const filas = within(pasoAtletas()).getAllByTestId("linea-alta");
    expect(filas[0].textContent).toContain("grupo Élite");
    expect(filas[1].textContent).toContain("grupo Club Norte");
    expect((screen.getByLabelText(/Grupo de las líneas que no traen uno/) as HTMLSelectElement).value).toBe("g1");
  });

  it("el mismo nombre dos veces avisa, sin bloquear", () => {
    pintar();
    escribir("Ana;Muestra\nANA;muestra");
    expect(within(pasoAtletas()).getByText(/Mismo nombre que la línea 1/)).toBeTruthy();
  });

  it("un aviso del enlace (`?grupo=` que no es tuyo) se dice", () => {
    pintar({ avisoDelEnlace: "El grupo del enlace no existe o no es tuyo: elige a mano." });
    expect(within(pasoAtletas()).getByText(/El grupo del enlace no existe/)).toBeTruthy();
  });
});

describe("paso 2 · los ficheros", () => {
  it("un ZIP se abre en el navegador y se propone por el NOMBRE del fichero, enseñando por qué", async () => {
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));

    const grupo = within(pasoFicheros()).getByRole("region", { name: "Ana Muestra" });
    expect(within(grupo).getByText("Nuevo")).toBeTruthy();
    const fila = within(grupo).getByTestId("fichero");
    expect(fila.textContent).toContain("10 filas");
    expect(fila.textContent).toMatch(/2 jul 2025 – 1 jul 2026/);
    expect(within(fila).getByTestId("porque-del-emparejado").textContent).toMatch(/Propuesto por el nombre del fichero: coincide con Ana Muestra/);
    expect((within(fila).getByRole("combobox") as HTMLSelectElement).selectedOptions[0].textContent).toContain("Ana Muestra");
  });

  it("un ZIP que no encaja con nadie: desplegable vacío, sin atleta, y NO entra hasta que elija", async () => {
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    const grupo = within(pasoFicheros()).getByRole("region", { name: /Sin atleta/ });
    const fila = within(grupo).getByTestId("fichero");
    const sel = within(fila).getByRole("combobox") as HTMLSelectElement;
    expect(sel.value).toBe("");
    expect(within(fila).getByTestId("porque-del-emparejado").textContent).toMatch(/no coincide con nadie de tu lista ni del paso 1/);
    // La pasada en seco lo deja fuera.
    expect(within(pasoPasada()).getByTestId("sin-asignar").textContent).toContain(ZIP_1);
    expect(within(pasoPasada()).queryAllByTestId("tarjeta-de-atleta")).toHaveLength(0);

    // Elige a mano a Mario: ya entra.
    fireEvent.change(sel, { target: { value: "r2" } });
    expect(within(pasoPasada()).queryByTestId("sin-asignar")).toBeNull();
    expect(within(pasoPasada()).getAllByTestId("tarjeta-de-atleta")).toHaveLength(1);
    expect(within(pasoFicheros()).getByTestId("porque-del-emparejado").textContent).toMatch(/Lo has elegido tú: Mario Ortiz/);
  });

  it("un CSV suelto: siempre a mano, y avisa de por qué", async () => {
    pintar();
    await elegirFicheros(archivo("workouts-suelto.csv"));
    const fila = within(pasoFicheros()).getByTestId("fichero");
    expect(fila.textContent).toContain("CSV suelto");
    expect(within(fila).getByTestId("porque-del-emparejado").textContent).toMatch(
      /no dice de quién es.*iPad.*Archivos se descomprime/,
    );
  });

  it("un fichero ilegible dice su motivo (no «0 sesiones») y no cuenta como con atleta", async () => {
    pintar();
    const f = new File([new Uint8Array([84, 105, 116, 108, 101, 44, 0xe9, 10])], "raro.csv");
    Object.defineProperty(f, "arrayBuffer", { value: async () => new Uint8Array([84, 105, 116, 108, 101, 44, 0xe9, 10]).buffer });
    await elegirFicheros(f);
    const grupo = within(pasoFicheros()).getByRole("region", { name: "No se pueden leer" });
    expect(within(grupo).getByRole("alert").textContent).toContain("UTF-8");
  });

  it("el mismo fichero dos veces no se añade otra vez, y se dice", async () => {
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    fireEvent.change(screen.getByTestId("entrada-de-ficheros"), { target: { files: [archivo(ZIP_1)] } });
    await waitFor(() => expect(within(pasoFicheros()).getByText(/ya estaba en la lista/)).toBeTruthy());
    expect(within(pasoFicheros()).getAllByTestId("fichero")).toHaveLength(1);
  });

  it("«Quitar» saca el fichero", async () => {
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    fireEvent.click(within(pasoFicheros()).getByRole("button", { name: `Quitar ${ZIP_1}` }));
    expect(within(pasoFicheros()).queryAllByTestId("fichero")).toHaveLength(0);
  });

  it("«Rellenar con los nombres de los ZIP» añade a quien falta, una vez, y deja lo escrito", async () => {
    pintar();
    const rellenar = () => screen.getByRole("button", { name: /Rellenar con los nombres de los ZIP/ }) as HTMLButtonElement;
    expect(rellenar().disabled).toBe(true);
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));
    expect(rellenar().disabled).toBe(false);

    escribir("Bea;Soto;bea@ejemplo.test");
    fireEvent.click(rellenar());
    expect(cuadro().value).toBe("Bea;Soto;bea@ejemplo.test\nAna;Muestra;;");
    expect(screen.getByTestId("aviso-relleno").textContent).toMatch(/añadido 1 línea/);

    fireEvent.click(rellenar());
    expect(cuadro().value).toBe("Bea;Soto;bea@ejemplo.test\nAna;Muestra;;");
    expect(screen.getByTestId("aviso-relleno").textContent).toMatch(/No hay nadie nuevo/);
  });
});

describe("paso 3 · la pasada en seco", () => {
  it("una tarjeta por atleta con cifras: dos ZIP del mismo atleta quitan lo repetido del día frontera", async () => {
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));

    const tarjeta = within(pasoPasada()).getByTestId("tarjeta-de-atleta");
    expect(within(tarjeta).getByText("Se creará")).toBeTruthy();
    const cifras = Object.fromEntries(
      within(tarjeta)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    // ZIP 1: 10 filas · ZIP 2: 5 filas, y el 1-jul sale en las dos: 1 repetida.
    expect(cifras["Filas distintas"]).toBe("14");
    expect(cifras["Repetidas entre ZIP"]).toBe("1");
    // 9 hechas + 4 hechas, menos la del día frontera que sale en las dos.
    expect(cifras["Sesiones hechas"]).toBe("12");
    expect(within(tarjeta).getByText("Temporada 25/26")).toBeTruthy();
    expect(within(tarjeta).getByText("Temporada 26/27")).toBeTruthy();
  });

  it("dice con claridad que las sesiones NO se guardan todavía, y el botón no lo promete", () => {
    pintar();
    escribir("Ana;Muestra");
    expect(screen.getByTestId("aviso-honestidad").textContent).toMatch(
      /Las sesiones se guardarán cuando esté la fase de carga; ahora solo se crean los atletas y sus grupos/,
    );
    const boton = screen.getByTestId("boton-crear");
    expect(boton.textContent).toBe("Crear 1 atleta");
    expect(boton.textContent).not.toMatch(/sesion/i);
  });

  it("el botón está apagado sin la casilla del consentimiento (con el texto de consentimiento.ts)", () => {
    pintar();
    escribir("Ana;Muestra");
    const boton = screen.getByTestId("boton-crear") as HTMLButtonElement;
    expect(within(pasoPasada()).getByText(CONSENTIMIENTO_TEXTO)).toBeTruthy();
    expect(boton.disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/Marca la casilla del consentimiento/);

    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    expect(boton.disabled).toBe(false);
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    expect(boton.disabled).toBe(true);
    expect(aplicarAction).not.toHaveBeenCalled();
  });

  it("con líneas en error, o sin nada nuevo, o sin la migración: apagado, y dice por qué", () => {
    const { unmount } = pintar();
    escribir("Ana;Muestra;mal");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    expect((screen.getByTestId("boton-crear") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/Arregla 1 línea con error/);

    escribir("Mario;Ortiz");
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/todos ya están en tu lista/);
    unmount();

    pintar({ anteriores: { estado: "falta_migracion" } });
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    expect((screen.getByTestId("boton-crear") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toContain("20261014130100_importaciones_tp.sql");
  });

  it("sin ficheros se puede crear igualmente: la pantalla lo dice", () => {
    pintar();
    escribir("Ana;Muestra");
    expect(within(pasoPasada()).getByText(/Sin ficheros: solo se crearán los atletas del paso 1/)).toBeTruthy();
  });
});

describe("crear", () => {
  it("manda el texto, el grupo por defecto, los grupos desmarcados, el consentimiento con su versión y el resumen", async () => {
    aplicarAction.mockResolvedValue(creadoOk());
    pintar({ grupoInicialId: "g1" });
    escribir("Ana;Muestra\nBea;Soto;;Club Norte");
    fireEvent.click(within(screen.getByTestId("grupos-nuevos")).getByRole("checkbox")); // no crear «Club Norte»
    await elegirFicheros(archivo(ZIP_1));
    fireEvent.change(within(pasoFicheros()).getByRole("combobox"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));

    await waitFor(() => expect(aplicarAction).toHaveBeenCalledTimes(1));
    const entrada = aplicarAction.mock.calls[0][0];
    expect(entrada).toMatchObject({
      texto: "Ana;Muestra\nBea;Soto;;Club Norte",
      grupoPorDefecto: "Élite",
      gruposQueNoSeCrean: ["club norte"],
      consentimiento: { declarado: true, version: CONSENTIMIENTO_VERSION },
    });
    // El resumen son solo números (nada de nombres ni de ficheros).
    expect(Object.values(entrada.resumen).every((v) => typeof v === "number")).toBe(true);
    expect(entrada.resumen.sinAsignar).toBe(1);
  });

  it("muestra lo creado, repite que las sesiones no se guardaron y ofrece Deshacer", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ gruposCreados: [{ id: "gn", nombre: "Club Norte" }], yaExistian: [{} as never] }));
    pintar();
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));

    const resultado = await screen.findByTestId("resultado-de-crear");
    expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 1 atleta creado y 1 grupo nuevo/);
    expect(within(resultado).getByTestId("aviso-sin-sesiones").textContent).toMatch(/NO se han guardado/);
    expect(within(resultado).getByTestId("atletas-creados").textContent).toContain("Ana Muestra");
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
    // La casilla se desmarca: otra importación pide la suya.
    expect((screen.getByTestId("casilla-consentimiento") as HTMLInputElement).checked).toBe(false);
  });

  it("un grupo con plan avisa y enlaza a su vista previa con los atletas nuevos", async () => {
    aplicarAction.mockResolvedValue(
      creadoOk({
        atletas: [{ id: "n1", nombre: "Ana Muestra", linea: 1, grupo: "Élite" }],
        planesDeGrupo: [{ grupoId: "g1", planId: "p1" }],
      }),
    );
    pintar({ grupoInicialId: "g1" });
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));
    // (El botón-enlace del repo lleva role="button" de Base UI: se busca por su texto.)
    const enlace = (await screen.findByText(/Ver su plan y darles el alta/)).closest("a");
    expect(enlace?.getAttribute("href")).toBe("/athletes/grupos/g1?alta=n1");
  });

  it("si el servidor para a medias, enseña el error tal cual y deja deshacer lo ya creado", async () => {
    aplicarAction.mockResolvedValue({
      ok: false,
      error: "Línea 2 (Bea Soto): ya existe un atleta con ese email. Lo creado hasta aquí queda apuntado.",
      importacionId: "11111111-1111-4111-8111-111111111111",
      atletas: [{ id: "n1", nombre: "Ana Muestra", linea: 1, grupo: null }],
      gruposCreados: [],
    } satisfies ResultadoAplicar);
    pintar();
    escribir("Ana;Muestra\nBea;Soto");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));
    const resultado = await screen.findByTestId("resultado-de-crear");
    expect(within(resultado).getByTestId("error-de-crear").textContent).toContain("Línea 2 (Bea Soto)");
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
  });

  it("si la llamada se cae, lo dice y refresca (no sabe si se creó algo)", async () => {
    aplicarAction.mockRejectedValue(new Error("fetch failed"));
    pintar();
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));
    const resultado = await screen.findByTestId("resultado-de-crear");
    expect(within(resultado).getByTestId("error-de-crear").textContent).toMatch(/fetch failed.*No sé si se llegó a crear algo/);
    expect(refresh).toHaveBeenCalled();
  });
});

describe("Deshacer", () => {
  const ID = "11111111-1111-4111-8111-111111111111";

  async function hastaDeshacer() {
    aplicarAction.mockResolvedValue(creadoOk());
    pintar();
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));
    const resultado = await screen.findByTestId("resultado-de-crear");
    fireEvent.click(within(resultado).getByRole("button", { name: "Deshacer esta importación" }));
    return resultado;
  }

  it("pide confirmación en línea antes de borrar nada", async () => {
    const resultado = await hastaDeshacer();
    expect(within(resultado).getByTestId("confirmar-deshacer").textContent).toMatch(/Lo que tenga algo tuyo se queda/);
    expect(deshacerAction).not.toHaveBeenCalled();
    fireEvent.click(within(resultado).getByRole("button", { name: "No, dejarlo" }));
    expect(within(resultado).queryByTestId("confirmar-deshacer")).toBeNull();
    expect(deshacerAction).not.toHaveBeenCalled();
  });

  it("deshace, y enseña lo que NO se borró con su porqué", async () => {
    deshacerAction.mockResolvedValue({
      ok: true,
      importacionId: ID,
      atletasBorrados: 2,
      gruposBorrados: 1,
      conservados: [{ tipo: "atleta", id: "x", nombre: "Ana Muestra", motivo: "ya tiene cuenta (se registró con su email)" }],
    } satisfies ResultadoDeshacer);
    const resultado = await hastaDeshacer();
    fireEvent.click(within(resultado).getByRole("button", { name: "Sí, deshacer" }));
    const hecho = await within(resultado).findByTestId("deshecho");
    expect(deshacerAction).toHaveBeenCalledWith(ID);
    expect(hecho.textContent).toMatch(/2 atletas borrados y 1 grupo borrado/);
    expect(within(hecho).getByTestId("conservados").textContent).toMatch(/Ana Muestra: ya tiene cuenta/);
  });

  it("si falla, lo dice y deja reintentar", async () => {
    deshacerAction.mockResolvedValue({ ok: false, error: "No he podido devolver los grupos a como estaban." } satisfies ResultadoDeshacer);
    const resultado = await hastaDeshacer();
    fireEvent.click(within(resultado).getByRole("button", { name: "Sí, deshacer" }));
    await within(resultado).findByText(/No he podido devolver los grupos/);
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
  });
});

describe("Importaciones anteriores — sus tres respuestas, nunca una lista vacía que mienta", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });

  it("sin importaciones DE VERDAD", () => {
    pintar();
    expect(within(region()).getByText("Todavía no has importado nada.")).toBeTruthy();
  });

  it("la migración que falta, con su nombre, y NO «no has importado nada»", () => {
    pintar({ anteriores: { estado: "falta_migracion" } });
    expect(within(region()).getByTestId("falta-migracion").textContent).toContain("20261014130100_importaciones_tp.sql");
    expect(within(region()).queryByText("Todavía no has importado nada.")).toBeNull();
  });

  it("un fallo de lectura, con su mensaje", () => {
    pintar({ anteriores: { estado: "error", error: "La consulta tardó demasiado." } });
    expect(within(region()).getByRole("alert").textContent).toContain("La consulta tardó demasiado.");
    expect(within(region()).queryByText("Todavía no has importado nada.")).toBeNull();
  });

  it("la lista: la que sigue en pie tiene Deshacer; la deshecha, su fecha y nada más", () => {
    pintar({
      anteriores: {
        estado: "ok",
        importaciones: [
          { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 3, gruposCreados: 1, deshechaEn: null, resumen: null, siguen: null },
          {
            id: "i2",
            creadaEn: "2026-10-01T09:00:00Z",
            atletasCreados: 2,
            gruposCreados: 0,
            deshechaEn: "2026-10-02T09:00:00Z",
            resumen: { ficheros: 2, atletasConFicheros: 1, filasUnicas: 14, hechas: 13, planificadas: 12, repetidas: 1, sinAsignar: 0 },
            siguen: { estado: "ok", atletas: [], grupos: [] },
          },
        ],
      },
    });
    const filas = within(region()).getAllByTestId("importacion-anterior");
    expect(filas[0].getAttribute("data-deshecha")).toBe("no");
    expect(filas[0].textContent).toMatch(/Creó 3 atletas y 1 grupo/);
    expect(within(filas[0]).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
    expect(filas[1].getAttribute("data-deshecha")).toBe("si");
    expect(filas[1].textContent).toMatch(/Deshecha el/);
    expect(filas[1].textContent).toMatch(/13 sesiones hechas y 12 días planificados \(sin guardar/);
    expect(within(filas[1]).queryByRole("button")).toBeNull();
  });
});

describe("Importaciones anteriores — lo que SIGUE en tu lista tras deshacer (sobrevive a recargar)", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });
  const deshechaCon = (siguen: ImportacionAnterior["siguen"]): LecturaDeAnteriores => ({
    estado: "ok",
    importaciones: [
      { id: "i2", creadaEn: "2026-10-01T09:00:00Z", atletasCreados: 2, gruposCreados: 1, deshechaEn: "2026-10-02T09:00:00Z", resumen: null, siguen },
    ],
  });

  it("dice qué atletas y grupos se quedaron, con enlace a su ficha y dianas de 44 px", () => {
    pintar({
      anteriores: deshechaCon({
        estado: "ok",
        atletas: [{ id: "a-1", nombre: "Ana Muestra" }],
        grupos: [{ id: "g-1", nombre: "Club Norte" }],
      }),
    });
    const fila = within(region()).getByTestId("importacion-anterior");
    const cartel = within(fila).getByTestId("siguen-en-la-lista");
    expect(cartel.textContent).toMatch(/se quedó en tu lista porque ya tenía datos o cuenta/);
    expect(cartel.textContent).toMatch(/Si quieres quitarlo/);

    expect(within(cartel).getByRole("link", { name: "Atleta Ana Muestra" }).getAttribute("href")).toBe("/athletes/a-1");
    expect(within(cartel).getByRole("link", { name: "Grupo Club Norte" }).getAttribute("href")).toBe("/athletes/grupos/g-1");
    expect(within(cartel).getByRole("link", { name: "Ir a tu lista de atletas" }).getAttribute("href")).toBe("/athletes");
    // iPad táctil: cada enlace mide al menos 44 px (min-h-11) y no depende del hover.
    for (const enlace of within(cartel).getAllByRole("link")) {
      expect(enlace.className).toContain("min-h-11");
      expect(enlace.className).not.toMatch(/hover:/);
    }
    // Y la tarjeta sigue diciendo que está deshecha.
    expect(fila.textContent).toMatch(/Deshecha el/);
  });

  it("si la lectura falló, dice que NO se ha podido comprobar (no «no queda nada»)", () => {
    pintar({ anteriores: deshechaCon({ estado: "no_comprobado", error: "La consulta tardó demasiado." }) });
    const aviso = within(region()).getByTestId("siguen-no-comprobado");
    expect(aviso.getAttribute("role")).toBe("alert");
    expect(aviso.textContent).toMatch(/No he podido comprobar qué se quedó en tu lista/);
    expect(aviso.textContent).toContain("La consulta tardó demasiado.");
    expect(within(region()).queryByTestId("siguen-en-la-lista")).toBeNull();
  });

  it("una importación en pie no lleva el cartel (no se ha deshecho nada)", () => {
    pintar({
      anteriores: {
        estado: "ok",
        importaciones: [{ id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 0, deshechaEn: null, resumen: null, siguen: null }],
      },
    });
    expect(within(region()).queryByTestId("siguen-en-la-lista")).toBeNull();
    expect(within(region()).queryByTestId("siguen-no-comprobado")).toBeNull();
  });

  describe("el resultado en vivo NO desaparece con el refresco del servidor", () => {
    const base = { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 1, resumen: null };
    const enPie: LecturaDeAnteriores = { estado: "ok", importaciones: [{ ...base, deshechaEn: null, siguen: null }] };
    // Lo que llega cuando el servidor refresca tras deshacer: la misma fila, ya deshecha.
    const refrescada = (siguen: ImportacionAnterior["siguen"]): LecturaDeAnteriores => ({
      estado: "ok",
      importaciones: [{ ...base, deshechaEn: "2026-10-14T10:31:00Z", siguen }],
    });

    async function deshacerEnLaLista() {
      deshacerAction.mockResolvedValue({
        ok: true,
        importacionId: "i1",
        atletasBorrados: 0,
        gruposBorrados: 1,
        conservados: [{ tipo: "atleta", id: "a-1", nombre: "Ana Muestra", motivo: "ya tiene cuenta (se registró con su email)" }],
      } satisfies ResultadoDeshacer);
      const vista = pintar({ anteriores: enPie });
      fireEvent.click(within(region()).getByRole("button", { name: "Deshacer esta importación" }));
      fireEvent.click(within(region()).getByRole("button", { name: "Sí, deshacer" }));
      await within(region()).findByTestId("deshecho");
      expect(deshacerAction).toHaveBeenCalledWith("i1");
      return vista;
    }

    it("al llegar el refresco la tarjeta dice «Deshecha el …» Y conserva el resultado con los motivos", async () => {
      const vista = await deshacerEnLaLista();
      expect(within(region()).getByTestId("conservados").textContent).toMatch(/Ana Muestra: ya tiene cuenta/);

      vista.rerender(pantalla({ anteriores: refrescada({ estado: "ok", atletas: [{ id: "a-1", nombre: "Ana Muestra" }], grupos: [] }) }));

      const fila = within(region()).getByTestId("importacion-anterior");
      expect(fila.getAttribute("data-deshecha")).toBe("si");
      expect(fila.textContent).toMatch(/Deshecha el/);
      expect(within(fila).queryByRole("button", { name: "Deshacer esta importación" })).toBeNull();
      // El resultado sigue ahí, con lo conservado y su porqué.
      expect(within(fila).getByTestId("deshecho").textContent).toMatch(/0 atletas borrados y 1 grupo borrado/);
      expect(within(fila).getByTestId("conservados").textContent).toMatch(/Ana Muestra: ya tiene cuenta/);
      // Lo que el resultado ya explicó no se repite en el cartel de «lo que sigue».
      expect(within(fila).queryByTestId("siguen-en-la-lista")).toBeNull();
    });

    it("lo que sigue y el resultado en vivo NO dijo, sí se añade (nunca se esconde lo que queda)", async () => {
      const vista = await deshacerEnLaLista();
      vista.rerender(
        pantalla({
          anteriores: refrescada({
            estado: "ok",
            atletas: [
              { id: "a-1", nombre: "Ana Muestra" },
              { id: "a-2", nombre: "Bea Soto" },
            ],
            grupos: [],
          }),
        }),
      );
      const fila = within(region()).getByTestId("importacion-anterior");
      expect(within(fila).getByTestId("conservados")).toBeTruthy();
      const cartel = within(fila).getByTestId("siguen-en-la-lista");
      expect(within(cartel).getByRole("link", { name: "Atleta Bea Soto" })).toBeTruthy();
      expect(within(cartel).queryByRole("link", { name: "Atleta Ana Muestra" })).toBeNull();
    });

    it("al recargar la página (sin resultado en vivo) manda lo que calcula el servidor", () => {
      pintar({ anteriores: refrescada({ estado: "ok", atletas: [{ id: "a-1", nombre: "Ana Muestra" }], grupos: [] }) });
      const fila = within(region()).getByTestId("importacion-anterior");
      expect(within(fila).queryByTestId("deshecho")).toBeNull();
      expect(within(fila).getByRole("link", { name: "Atleta Ana Muestra" }).getAttribute("href")).toBe("/athletes/a-1");
    });
  });
});
