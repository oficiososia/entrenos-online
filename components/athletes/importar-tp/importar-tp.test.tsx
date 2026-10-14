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
const guardarAction = vi.fn();
const cruceAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/(app)/athletes/importar/importar-actions", () => ({
  aplicarImportacionAction: (...a: unknown[]) => aplicarAction(...a),
  deshacerImportacionAction: (...a: unknown[]) => deshacerAction(...a),
  guardarSesionesAction: (...a: unknown[]) => guardarAction(...a),
  cruceAction: (...a: unknown[]) => cruceAction(...a),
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
      tablaDeSesiones={{ estado: "ok" }}
      nombreDeLaMigracionDeSesiones="20261014140000_actividades_trainingpeaks.sql"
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

const SIN_UMBRALES = { ftpWatts: null, thresholdHr: null, maxHr: null, thresholdPaceSPerKm: null, cssSwimSPer100m: null };

beforeEach(() => {
  aplicarAction.mockReset();
  deshacerAction.mockReset();
  guardarAction.mockReset();
  cruceAction.mockReset();
  refresh.mockReset();
  // Por defecto, un atleta que existe no tiene nada importado ni vivo ni umbrales.
  cruceAction.mockImplementation(async (ids: string[]) => ({
    ok: true,
    sinTabla: false,
    atletas: ids.map((atletaId) => ({ atletaId, vivas: [], huellas: [], umbrales: SIN_UMBRALES })),
  }));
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

  it("dice lo que hace el botón (ya guarda sesiones; los días planificados todavía no) y, sin ficheros, el botón no promete sesiones", () => {
    pintar();
    escribir("Ana;Muestra");
    const aviso = screen.getByTestId("que-hace-esto").textContent ?? "";
    expect(aviso).toMatch(/guarda las sesiones HECHAS de los ficheros como actividades/);
    expect(aviso).toMatch(/se funde con ella y no cuenta dos veces/);
    expect(aviso).toMatch(/Los días planificados todavía no se guardan/);
    // El aviso viejo («se guardarán cuando esté la fase de carga») ya no está.
    expect(document.body.textContent).not.toMatch(/fase de carga/);
    expect(screen.queryByTestId("aviso-honestidad")).toBeNull();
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

  it("muestra lo creado y ofrece Deshacer (sin ficheros no hay sesiones que guardar)", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ gruposCreados: [{ id: "gn", nombre: "Club Norte" }], yaExistian: [{} as never] }));
    pintar();
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    fireEvent.click(screen.getByTestId("boton-crear"));

    const resultado = await screen.findByTestId("resultado-de-crear");
    expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 1 atleta creado y 1 grupo nuevo/);
    expect(within(resultado).queryByTestId("aviso-sin-sesiones")).toBeNull();
    expect(within(resultado).queryByTestId("sesiones-importadas")).toBeNull();
    expect(guardarAction).not.toHaveBeenCalled();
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
      sesionesBorradas: 5,
      atletasBorrados: 2,
      gruposBorrados: 1,
      conservados: [{ tipo: "atleta", id: "x", nombre: "Ana Muestra", motivo: "ya tiene cuenta (se registró con su email)" }],
    } satisfies ResultadoDeshacer);
    const resultado = await hastaDeshacer();
    fireEvent.click(within(resultado).getByRole("button", { name: "Sí, deshacer" }));
    const hecho = await within(resultado).findByTestId("deshecho");
    expect(deshacerAction).toHaveBeenCalledWith(ID);
    expect(hecho.textContent).toMatch(/5 sesiones borradas, 2 atletas borrados y 1 grupo borrado/);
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
          { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 3, gruposCreados: 1, deshechaEn: null, resumen: null, siguen: null, sesiones: null },
          {
            id: "i2",
            creadaEn: "2026-10-01T09:00:00Z",
            atletasCreados: 2,
            gruposCreados: 0,
            deshechaEn: "2026-10-02T09:00:00Z",
            resumen: { ficheros: 2, atletasConFicheros: 1, filasUnicas: 14, hechas: 13, planificadas: 12, repetidas: 1, sinAsignar: 0, yaEstaban: 0, fundidas: 0, solas: 0, sesionesBorradas: 13 },
            siguen: { estado: "ok", atletas: [], grupos: [] },
            sesiones: null,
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
    expect(filas[1].textContent).toMatch(/Al deshacerla se borraron 13 sesiones/);
    expect(filas[1].textContent).toMatch(/13 sesiones hechas y 12 días planificados \(los días planificados todavía no se guardan\)/);
    expect(within(filas[1]).queryByRole("button")).toBeNull();
  });
});

describe("Importaciones anteriores — lo que SIGUE en tu lista tras deshacer (sobrevive a recargar)", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });
  const deshechaCon = (siguen: ImportacionAnterior["siguen"]): LecturaDeAnteriores => ({
    estado: "ok",
    importaciones: [
      { id: "i2", creadaEn: "2026-10-01T09:00:00Z", atletasCreados: 2, gruposCreados: 1, deshechaEn: "2026-10-02T09:00:00Z", resumen: null, siguen, sesiones: null },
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
        importaciones: [{ id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 0, deshechaEn: null, resumen: null, siguen: null, sesiones: null }],
      },
    });
    expect(within(region()).queryByTestId("siguen-en-la-lista")).toBeNull();
    expect(within(region()).queryByTestId("siguen-no-comprobado")).toBeNull();
  });

  describe("el resultado en vivo NO desaparece con el refresco del servidor", () => {
    const base = { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 1, resumen: null, sesiones: null };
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
        sesionesBorradas: 0,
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

/* ------------------------------------------------------------------ */
/* F2b: importar las sesiones, de punta a punta                        */
/* ------------------------------------------------------------------ */

const ID_IMPORTACION = "11111111-1111-4111-8111-111111111111";
const CARGA = { guardadas: 12, fundidas: 2, solas: 10, conTss: 8, sinTss: [{ motivo: "falta FC umbral", n: 2 }], bloqueadas: 0 };

const guardaBien = async (_i: string, _a: string, filas: unknown[], ultimo: boolean) => ({
  ok: true,
  guardadas: filas.length,
  yaEstaban: 0,
  descartadas: 0,
  carga: ultimo ? CARGA : null,
  errorDeCarga: null,
});

const boton = () => screen.getByTestId("boton-crear") as HTMLButtonElement;
const consentir = () => fireEvent.click(screen.getByTestId("casilla-consentimiento"));
const filaDelFichero = (nombre: string) =>
  within(pasoFicheros())
    .getAllByTestId("fichero")
    .find((f) => f.textContent?.includes(nombre))!;
const asignarA = (nombre: string, ref: string) =>
  fireEvent.change(within(filaDelFichero(nombre)).getByRole("combobox"), { target: { value: ref } });

describe("importar — el botón dice las cifras", () => {
  it("atleta NUEVO con sus dos ZIP: «Crear 1 atleta e importar 12 sesiones»; no lee nada de la base (no existe aún)", async () => {
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));
    expect(boton().textContent).toBe("Crear 1 atleta e importar 12 sesiones");
    expect(cruceAction).not.toHaveBeenCalled();
    expect(screen.getByTestId("resumen-de-crear").textContent).toMatch(/Se guardarán 12 sesiones hechas, sin repetir lo que ya está/);
  });

  it("atleta que YA existe: «Importar 9 sesiones», tras comprobar lo que ya tiene (y mientras tanto, apagado y diciéndolo)", async () => {
    let soltar: (v: unknown) => void = () => {};
    cruceAction.mockImplementation(() => new Promise((r) => (soltar = r)));
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() => expect(cruceAction).toHaveBeenCalledTimes(1));
    // Mientras lee: no se puede importar, y la tarjeta dice que está comprobando.
    expect(boton().disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/Comprobando lo que ya tienen tus atletas/);
    expect(within(pasoPasada()).getByTestId("cruce-pendiente")).toBeTruthy();
    // Se le pide el cruce de ESE atleta y el rango de SUS ficheros.
    expect(cruceAction).toHaveBeenCalledWith(["r2"], "2025-07-02", "2026-07-01");

    soltar({ ok: true, sinTabla: false, atletas: [{ atletaId: "r2", vivas: [], huellas: [], umbrales: SIN_UMBRALES }] });
    await waitFor(() => expect(boton().textContent).toBe("Importar 9 sesiones"));
    expect(within(pasoPasada()).queryByTestId("cruce-pendiente")).toBeNull();
  });

  it("sin ficheros sigue siendo «Crear N atletas» y no promete sesiones", () => {
    pintar();
    escribir("Ana;Muestra\nBea;Soto");
    expect(boton().textContent).toBe("Crear 2 atletas");
  });
});

describe("pasada en seco — el cruce con lo que el atleta ya tiene", () => {
  const huellaDeLaTecnica = "r2|2025-07-02|swim|tecnica 1500|1";

  async function conMarioYSuCruce() {
    cruceAction.mockResolvedValue({
      ok: true,
      sinTabla: false,
      atletas: [
        {
          atletaId: "r2",
          // Dos sesiones vivas de Strava/intervals.icu: la carrera de 1 h del 20-mar y la bici larga del 14-sep.
          vivas: [
            { dia: "2026-03-20", deporte: "Run", duracionS: 3600 },
            { dia: "2025-09-14", deporte: "Ride", duracionS: 12000 },
          ],
          // Y la técnica de nado del 2-jul ya se importó otra vez.
          huellas: [huellaDeLaTecnica],
          umbrales: { ...SIN_UMBRALES, thresholdHr: 170 },
        },
      ],
    });
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() => expect(boton().textContent).toBe("Importar 8 sesiones"));
    return within(pasoPasada()).getByTestId("tarjeta-de-atleta");
  }

  it("cuántas se funden, cuántas entran solas y cuántas ya estaban", async () => {
    const tarjeta = await conMarioYSuCruce();
    const cruce = within(tarjeta).getByTestId("cruce");
    const cifras = Object.fromEntries(
      within(cruce)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(cifras["Se funden con Strava / intervals.icu"]).toBe("2");
    expect(cifras["Entran solas"]).toBe("6");
    // 9 hechas, 1 ya estaba: entran 8.
    const arriba = Object.fromEntries(
      within(tarjeta)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(arriba["Sesiones hechas"]).toBe("8");
    expect(tarjeta.textContent).toMatch(/1 ya estaban/);
  });

  it("de las que entran solas, cuántas tendrán TSS con los umbrales de hoy y por qué las otras no", async () => {
    const tarjeta = await conMarioYSuCruce();
    const carga = within(tarjeta).getByTestId("carga-del-cruce");
    expect(carga.textContent).toMatch(/5 de las 6 que entran solas tendrán TSS y estas no/);
    expect(carga.textContent).toMatch(/la sesión no trae pulso: 1 sesión/);
  });

  it("sin FC umbral ni nada: ninguna tiene TSS y dice cuál falta", async () => {
    cruceAction.mockResolvedValue({
      ok: true,
      sinTabla: false,
      atletas: [{ atletaId: "r2", vivas: [], huellas: [], umbrales: SIN_UMBRALES }],
    });
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    const carga = await within(pasoPasada()).findByTestId("carga-del-cruce");
    expect(carga.textContent).toMatch(/0 de las 9 que entran solas tendrán TSS/);
    expect(carga.textContent).toMatch(/falta FTP o FC umbral/);
    expect(carga.textContent).toMatch(/falta ritmo umbral o FC umbral/);
    expect(carga.textContent).toMatch(/falta CSS \(ritmo umbral de nado\) o FC umbral/);
  });

  it("nuestro TSS frente al de TrainingPeaks, por disciplina, solo para mirar", async () => {
    const tarjeta = await conMarioYSuCruce();
    // El fixture sintético no trae TSS de TP: la comparación no inventa nada.
    expect(within(tarjeta).queryByTestId("tss-frente-a-tp")).toBeNull();
  });

  it("un atleta NUEVO: sin carga hasta que tenga umbrales, y no se pregunta nada al servidor", async () => {
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    const tarjeta = within(pasoPasada()).getByTestId("tarjeta-de-atleta");
    expect(within(tarjeta).getByTestId("sin-carga").textContent).toMatch(/Sin carga hasta que tenga umbrales/);
    expect(within(tarjeta).getByTestId("cruce").textContent).toMatch(/Entran solas9/);
    expect(cruceAction).not.toHaveBeenCalled();
  });

  it("si no se puede leer lo que ya tienen, lo dice, apaga el botón y deja reintentar (nunca «no tienen nada»)", async () => {
    cruceAction.mockResolvedValueOnce({ ok: false, error: "No he podido leer las sesiones de Strava e intervals.icu de Mario Ortiz (statement timeout)." });
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    const error = await within(pasoPasada()).findByTestId("error-del-cruce");
    expect(error.textContent).toMatch(/statement timeout/);
    expect(boton().disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/No he podido comprobar lo que ya tienen/);

    fireEvent.click(within(error).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(boton().textContent).toBe("Importar 9 sesiones"));
    expect(cruceAction).toHaveBeenCalledTimes(2);
    expect(within(pasoPasada()).queryByTestId("error-del-cruce")).toBeNull();
  });

  it("si TODO lo de los ficheros ya estaba guardado: no hay nada nuevo y lo dice", async () => {
    // Las 9 huellas del ZIP_1 de Mario ya están: se pregunta una vez para saberlas y se devuelven todas.
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      sinTabla: false,
      atletas: ids.map((atletaId) => ({
        atletaId,
        vivas: [],
        huellas: [
          "r2|2025-07-02|swim|tecnica 1500|1",
          "r2|2025-07-03|bike|rodaje z2|1",
          "r2|2025-07-05|run|series 6x800|1",
          "r2|2025-09-14|bike|larga|1",
          "r2|2026-03-20|run|tempo|1",
          "r2|2026-03-20|run|tempo|2",
          "r2|2026-06-30|bike|rodaje|1",
          "r2|2026-07-01|run|rodaje suave|1",
          // La fuerza trae comas en la descripción; su título es «Fuerza A».
          "r2|2025-08-10|strength|fuerza a|1",
        ],
        umbrales: SIN_UMBRALES,
      })),
    }));
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() =>
      expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/No hay nada nuevo que importar.*ya estaban guardadas/),
    );
    expect(boton().disabled).toBe(true);
    expect(screen.getByTestId("resumen-de-crear").textContent).toMatch(/No hay sesiones nuevas que guardar: lo de tus ficheros ya estaba/);
  });
});

describe("sin la migración de las sesiones", () => {
  it("con ficheros que traen sesiones: el botón queda apagado y NOMBRA la migración", async () => {
    pintar({ tablaDeSesiones: { estado: "falta_migracion" } });
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    consentir();
    expect(boton().disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toContain("20261014140000_actividades_trainingpeaks.sql");
    expect(aplicarAction).not.toHaveBeenCalled();
  });

  it("sin ficheros, crear atletas sigue funcionando", () => {
    pintar({ tablaDeSesiones: { estado: "falta_migracion" } });
    escribir("Ana;Muestra");
    consentir();
    expect(boton().disabled).toBe(false);
  });

  it("si no se ha podido comprobar la tabla, también apaga el botón con ficheros y dice por qué", async () => {
    pintar({ tablaDeSesiones: { estado: "error", error: "La consulta tardó demasiado." } });
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    consentir();
    expect(boton().disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/La consulta tardó demasiado/);
  });
});

describe("importar — guardar las sesiones", () => {
  function creadoConAna(extra: Partial<Extract<ResultadoAplicar, { ok: true }>> = {}) {
    return creadoOk({ importacionId: ID_IMPORTACION, atletas: [{ id: "n1", nombre: "Ana Muestra", linea: 1, grupo: null }], ...extra });
  }

  it("un atleta nuevo: aplica con `conFicheros`, guarda con el id CREADO (no con linea:N) y enseña el resultado", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    guardarAction.mockImplementation(guardaBien);
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));
    consentir();
    fireEvent.click(boton());

    const resultado = await screen.findByTestId("resultado-de-crear");
    await waitFor(() => expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 1 atleta creado y 12 sesiones guardadas/));

    expect(aplicarAction.mock.calls[0][0]).toMatchObject({ conFicheros: true });
    expect(guardarAction).toHaveBeenCalledTimes(1);
    const [importacionId, atletaId, filas, ultimo] = guardarAction.mock.calls[0];
    expect(importacionId).toBe(ID_IMPORTACION);
    expect(atletaId).toBe("n1");
    expect(ultimo).toBe(true);
    expect(filas).toHaveLength(12);
    // Lo que viaja es {orden, crudo} y nada más: las columnas del CSV, no filas ya interpretadas.
    expect(Object.keys(filas[0]).sort()).toEqual(["crudo", "orden"]);
    expect(Object.keys(filas[0].crudo)).toContain("TimeTotalInHours");

    // El resultado por atleta: guardadas, ya estaban, fundidas, con y sin TSS y por qué.
    const sesiones = within(resultado).getByTestId("sesiones-de-atleta");
    expect(sesiones.textContent).toMatch(/Ana Muestra/);
    expect(sesiones.textContent).toMatch(/12 guardadas · 0 ya estaban/);
    expect(sesiones.textContent).toMatch(/2 fundidas con Strava o intervals\.icu \(no cuentan dos veces\)/);
    expect(sesiones.textContent).toMatch(/10 entran solas: 8 con TSS y 2 sin TSS/);
    expect(sesiones.textContent).toMatch(/falta FC umbral: 2 sesiones/);
    expect(within(resultado).getByTestId("total-de-sesiones").textContent).toMatch(/12 sesiones guardadas/);
    // Y se puede deshacer, también las sesiones.
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("un atleta que YA existe y ningún atleta nuevo: aplica sin texto, guarda con su id", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ importacionId: ID_IMPORTACION, atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() => expect(boton().textContent).toBe("Importar 9 sesiones"));
    consentir();
    fireEvent.click(boton());

    const resultado = await screen.findByTestId("resultado-de-crear");
    await waitFor(() => expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 9 sesiones guardadas/));
    expect(aplicarAction.mock.calls[0][0]).toMatchObject({ texto: "", conFicheros: true });
    expect(guardarAction.mock.calls[0][1]).toBe("r2");
    // Con sesiones guardadas hay algo que deshacer aunque no se haya creado ningún atleta.
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
  });

  it("muestra la barra de progreso mientras guarda, con el atleta y las sesiones hechas", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    let terminar: (v: unknown) => void = () => {};
    guardarAction.mockImplementation(() => new Promise((r) => (terminar = r)));
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));
    consentir();
    fireEvent.click(boton());

    const barra = await screen.findByRole("progressbar", { name: "Sesiones guardadas" });
    expect(barra.getAttribute("aria-valuemax")).toBe("12");
    expect(barra.getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByTestId("progreso-de-sesiones").textContent).toMatch(/Guardando a Ana Muestra \(atleta 1 de 1, trozo 1 de 1\) · 0 de 12 sesiones/);
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe("Importando…");
    expect(within(screen.getByTestId("resultado-de-crear")).getByRole("heading").textContent).toBe("Guardando las sesiones…");
    // Mientras guarda no se ofrece deshacer a medias.
    expect(within(screen.getByTestId("resultado-de-crear")).queryByRole("button", { name: "Deshacer esta importación" })).toBeNull();

    terminar(await guardaBien("", "", new Array(12), true));
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
  });

  it("varios atletas: uno tras otro, en orden; si una llamada falla PARA y dice cuál, y «Reintentar» sigue desde ahí sin repetir lo hecho", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    let mariodebeFallar = true;
    guardarAction.mockImplementation(async (i: string, a: string, filas: unknown[], ultimo: boolean) => {
      if (a === "r2" && mariodebeFallar) {
        return { ok: false, error: "La RLS no me deja.", guardadas: 0, yaEstaban: 0, descartadas: 0 };
      }
      return guardaBien(i, a, filas, ultimo);
    });
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));
    asignarA(ZIP_2, "r2"); // el segundo ZIP es de Mario, ya existente
    await waitFor(() => expect(boton().textContent).toBe("Crear 1 atleta e importar 13 sesiones"));
    consentir();
    fireEvent.click(boton());

    const resultado = await screen.findByTestId("resultado-de-crear");
    const error = await within(resultado).findByTestId("error-de-sesiones");
    expect(error.textContent).toMatch(/Se paró con Mario Ortiz \(trozo 1 de 1\): La RLS no me deja\./);
    expect(error.textContent).toMatch(/Reintentar no duplica nada/);
    expect(within(resultado).getByRole("heading").textContent).toBe("Se ha parado a medias");
    // Ana ya está guardada (9); Mario, no. Y lo hecho se puede deshacer.
    expect(guardarAction.mock.calls.map((c) => c[1])).toEqual(["n1", "r2"]);
    const filasDeAtleta = within(resultado).getAllByTestId("sesiones-de-atleta");
    expect(filasDeAtleta[0].textContent).toMatch(/Ana Muestra.*Completo.*9 guardadas/);
    expect(filasDeAtleta[1].textContent).toMatch(/Mario Ortiz.*Incompleto/);
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();

    // Reintentar: ya no falla. Solo se vuelve a mandar lo que faltaba (Mario) y la importación NO se vuelve a crear.
    mariodebeFallar = false;
    const reintentar = within(resultado).getByRole("button", { name: "Reintentar donde se quedó" }) as HTMLButtonElement;
    // (el botón se apaga mientras la importación sigue «en curso»; en cuanto termina de parar, se enciende)
    await waitFor(() => expect(reintentar.disabled).toBe(false));
    fireEvent.click(reintentar);
    await waitFor(() => expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 1 atleta creado y 13 sesiones guardadas/));
    expect(guardarAction.mock.calls.map((c) => c[1])).toEqual(["n1", "r2", "r2"]);
    expect(guardarAction.mock.calls[2][0]).toBe(ID_IMPORTACION);
    expect(aplicarAction).toHaveBeenCalledTimes(1);
    expect(within(resultado).queryByTestId("error-de-sesiones")).toBeNull();
  });

  it("si la llamada se cae (red), también para y dice que no sabe si llegó", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    guardarAction.mockRejectedValue(new Error("fetch failed"));
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    consentir();
    fireEvent.click(boton());
    const error = await screen.findByTestId("error-de-sesiones");
    expect(error.textContent).toMatch(/fetch failed.*No sé si este trozo llegó a guardarse/);
  });

  it("si crear los atletas falla, NO intenta guardar sesiones", async () => {
    aplicarAction.mockResolvedValue({
      ok: false,
      error: "Línea 1 (Ana Muestra): ya existe un atleta con ese email.",
      importacionId: ID_IMPORTACION,
      atletas: [],
      gruposCreados: [],
    } satisfies ResultadoAplicar);
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    consentir();
    fireEvent.click(boton());
    await screen.findByTestId("error-de-crear");
    expect(guardarAction).not.toHaveBeenCalled();
  });

  it("si la carga no se pudo calcular, las sesiones están guardadas y lo dice sin alarmar", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    guardarAction.mockImplementation(async (_i: string, _a: string, filas: unknown[]) => ({
      ok: true,
      guardadas: filas.length,
      yaEstaban: 0,
      descartadas: 0,
      carga: null,
      errorDeCarga: "No he podido calcular la carga. Las sesiones están guardadas; puedes recalcular su carga con «Recalcular TSS».",
    }));
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    consentir();
    fireEvent.click(boton());
    const aviso = await screen.findByTestId("error-de-carga");
    expect(aviso.textContent).toMatch(/Recalcular TSS/);
    expect(screen.getByTestId("resultado-de-crear").getAttribute("data-ok")).toBe("true");
  });

  it("al terminar vuelve a leer lo que cada atleta tiene (las huellas guardadas ya cuentan como «ya estaban»)", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ importacionId: ID_IMPORTACION, atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() => expect(cruceAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(boton().textContent).toBe("Importar 9 sesiones"));
    consentir();
    fireEvent.click(boton());
    await screen.findByTestId("resultado-de-crear");
    await waitFor(() => expect(cruceAction).toHaveBeenCalledTimes(2));
  });

  it("«Empezar otra importación» deja la pantalla limpia", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    guardarAction.mockImplementation(guardaBien);
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    consentir();
    fireEvent.click(boton());
    await screen.findByTestId("total-de-sesiones");
    fireEvent.click(screen.getByRole("button", { name: "Empezar otra importación" }));
    expect(screen.queryByTestId("resultado-de-crear")).toBeNull();
    expect(cuadro().value).toBe("");
    expect(within(pasoFicheros()).queryAllByTestId("fichero")).toHaveLength(0);
  });
});

describe("Importaciones anteriores — las sesiones que guardó cada una", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });
  const una = (extra: Partial<ImportacionAnterior>): LecturaDeAnteriores => ({
    estado: "ok",
    importaciones: [
      { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 0, deshechaEn: null, resumen: null, siguen: null, sesiones: null, ...extra },
    ],
  });

  it("una en pie dice cuántas sesiones tiene guardadas ahora", () => {
    pintar({ anteriores: una({ sesiones: 634 }) });
    expect(within(region()).getByTestId("importacion-anterior").textContent).toMatch(/Tiene guardadas 634 sesiones de TrainingPeaks/);
  });

  it("si no se pudo contar, lo dice (nunca un 0 que se lea como «no guardó ninguna»)", () => {
    pintar({ anteriores: una({ sesiones: "no_comprobado" }) });
    const texto = within(region()).getByTestId("importacion-anterior").textContent ?? "";
    expect(texto).toMatch(/No he podido contar las sesiones que guardó/);
    expect(texto).not.toMatch(/Tiene guardadas/);
  });

  it("una deshecha dice cuántas sesiones se borraron al deshacerla (también tras recargar)", () => {
    pintar({
      anteriores: una({
        deshechaEn: "2026-10-15T09:00:00Z",
        siguen: { estado: "ok", atletas: [], grupos: [] },
        resumen: { ficheros: 2, atletasConFicheros: 1, filasUnicas: 14, hechas: 13, planificadas: 12, repetidas: 1, sinAsignar: 0, yaEstaban: 0, fundidas: 0, solas: 0, sesionesBorradas: 634 },
      }),
    });
    expect(within(region()).getByTestId("importacion-anterior").textContent).toMatch(/Al deshacerla se borraron 634 sesiones/);
  });
});
