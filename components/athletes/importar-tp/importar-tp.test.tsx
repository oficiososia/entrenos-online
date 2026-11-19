import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { ResultadoAplicar } from "@/lib/importacion-tp/aplicar-core";
import type { ResultadoDeshacer } from "@/lib/importacion-tp/deshacer-core";
import type { ImportacionAnterior, LecturaDeAnteriores } from "@/lib/importacion-tp/anteriores";
import { CONSENTIMIENTO_TEXTO, CONSENTIMIENTO_VERSION } from "@/lib/importacion-tp/consentimiento";
import { COLUMNAS_TP } from "@/lib/importacion-tp/filas";
import { CUENTA_VACIA } from "@/lib/importacion-tp/sesiones";
import { temporadaDe } from "@/lib/importacion-tp/temporada";
import { escalon, fitSintetico, gz, zipCon } from "@/tests/fixtures/fit-sintetico";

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
const guardarEntrenosAction = vi.fn();
const guardarDetallesAction = vi.fn();
const guardarTrazasAction = vi.fn();
const guardarCompeticionesAction = vi.fn();
const cruceAction = vi.fn();
const calcularUmbralesAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/(app)/athletes/importar/importar-actions", () => ({
  aplicarImportacionAction: (...a: unknown[]) => aplicarAction(...a),
  deshacerImportacionAction: (...a: unknown[]) => deshacerAction(...a),
  guardarSesionesAction: (...a: unknown[]) => guardarAction(...a),
  guardarEntrenosAction: (...a: unknown[]) => guardarEntrenosAction(...a),
  guardarDetallesAction: (...a: unknown[]) => guardarDetallesAction(...a),
  guardarTrazasAction: (...a: unknown[]) => guardarTrazasAction(...a),
  guardarCompeticionesAction: (...a: unknown[]) => guardarCompeticionesAction(...a),
  cruceAction: (...a: unknown[]) => cruceAction(...a),
  calcularUmbralesDelImportadoAction: (...a: unknown[]) => calcularUmbralesAction(...a),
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
      tablaDeSesiones={{ estado: "ok" }}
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

/** Las cifras de una pasada en seco guardadas en la importación. */
const RESUMEN = {
  ficheros: 2,
  atletasConFicheros: 1,
  filasUnicas: 14,
  hechas: 13,
  planificadas: 12,
  temporadas: 2,
  repetidas: 1,
  sinAsignar: 0,
  yaEstaban: 0,
  fundidas: 0,
  solas: 0,
  potencias: 0,
  potenciasCompletadas: 0,
  sesionesBorradas: 0,
  planificadasBorradas: 0,
  potenciasBorradas: 0,
  recorridos: 0,
  recorridosBorrados: 0,
};

beforeEach(() => {
  aplicarAction.mockReset();
  deshacerAction.mockReset();
  guardarAction.mockReset();
  cruceAction.mockReset();
  calcularUmbralesAction.mockReset();
  calcularUmbralesAction.mockResolvedValue({
    ok: true,
    temporadas: 2,
    tss: { estado: "recalculado", actualizadas: 840, sinBase: 3, bloqueadas: 0 },
  });
  refresh.mockReset();
  // Por defecto, un atleta que existe no tiene nada importado ni vivo ni umbrales.
  cruceAction.mockImplementation(async (ids: string[]) => ({
    ok: true,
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

  it("un CSV renombrado con el nombre exacto del atleta: se asigna, y pide comprobarlo", async () => {
    pintar();
    await elegirFicheros(archivo("workouts-suelto.csv", "workouts-mario-ortiz.csv"));
    const fila = within(pasoFicheros()).getByTestId("fichero");
    expect((within(fila).getByRole("combobox") as HTMLSelectElement).value).toBe("r2");
    expect(within(fila).getByTestId("porque-del-emparejado").textContent).toMatch(/no es el de TrainingPeaks.*Mario Ortiz.*Compruébalo/);
  });

  it("un CSV renombrado que solo se parece: no entra hasta que lo confirmas", async () => {
    pintar();
    await elegirFicheros(archivo("workouts-suelto.csv", "Lucia Garrido.csv"));
    const fila = within(pasoFicheros()).getByTestId("fichero");
    const sel = within(fila).getByRole("combobox") as HTMLSelectElement;
    expect(sel.value).toBe("");
    expect(within(fila).getByTestId("porque-del-emparejado").textContent).toMatch(/se parece a Lucía Garrido Sanz: elígelo para confirmarlo/);
    fireEvent.change(sel, { target: { value: "r1" } });
    expect(within(pasoFicheros()).getByTestId("porque-del-emparejado").textContent).toMatch(/Lo has elegido tú/);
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
    // Corte del 1-nov: de julio a octubre de 2025 es la 24/25; lo demás, la 25/26.
    expect(within(tarjeta).getByText("Temporada 24/25")).toBeTruthy();
    expect(within(tarjeta).getByText("Temporada 25/26")).toBeTruthy();
  });

  it("cifras y no párrafos: ni «qué hace el botón» ni «los días planificados todavía no se guardan»; sin ficheros, el botón no promete sesiones", () => {
    pintar();
    escribir("Ana;Muestra");
    expect(screen.queryByTestId("que-hace-esto")).toBeNull();
    expect(document.body.textContent).not.toMatch(/todavía no se guardan|fase de carga/);
    expect(screen.queryByTestId("aviso-honestidad")).toBeNull();
    const boton = screen.getByTestId("boton-crear");
    expect(boton.textContent).toBe("Crear 1 atleta");
    expect(boton.textContent).not.toMatch(/sesion/i);
    expect(screen.queryByTestId("planificadas-al-corpus")).toBeNull();
  });

  it("con ficheros dice «N días planificados → corpus · K temporadas»", async () => {
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1), archivo(ZIP_2));
    // 12 días planificados distintos (7 en la 25/26 y 5 en la 26/27).
    expect(screen.getByTestId("planificadas-al-corpus").textContent).toBe("12 días planificados → corpus · 2 temporadas");
    const tarjeta = within(pasoPasada()).getByTestId("tarjeta-de-atleta");
    expect(tarjeta.textContent).not.toMatch(/todavía no se guardan/);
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

  it("con líneas en error, o sin nada nuevo: apagado, y dice por qué", () => {
    pintar();
    escribir("Ana;Muestra;mal");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    expect((screen.getByTestId("boton-crear") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/Arregla 1 línea con error/);

    escribir("Mario;Ortiz");
    expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/todos ya están en tu lista/);
  });

  it("sin ficheros se puede crear igualmente, sin un párrafo que lo explique", () => {
    pintar();
    escribir("Ana;Muestra");
    fireEvent.click(screen.getByTestId("casilla-consentimiento"));
    expect((screen.getByTestId("boton-crear") as HTMLButtonElement).disabled).toBe(false);
    expect(within(pasoPasada()).queryByText(/Sin ficheros: solo se crearán/)).toBeNull();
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
      potenciasBorradas: 0,
      recorridosBorrados: 0,
      planificadasBorradas: 14,
      temporadasBorradas: 2,
      competicionesBorradas: 0,
      atletasBorrados: 2,
      gruposBorrados: 1,
      conservados: [{ tipo: "atleta", id: "x", nombre: "Ana Muestra", motivo: "ya tiene cuenta (se registró con su email)" }],
    } satisfies ResultadoDeshacer);
    const resultado = await hastaDeshacer();
    fireEvent.click(within(resultado).getByRole("button", { name: "Sí, deshacer" }));
    const hecho = await within(resultado).findByTestId("deshecho");
    expect(deshacerAction).toHaveBeenCalledWith(ID);
    expect(hecho.textContent).toMatch(
      /5 sesiones borradas, 14 días planificados borrados \(2 temporadas del corpus\), 2 atletas borrados y 1 grupo borrado/,
    );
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

describe("Importaciones anteriores — sus dos respuestas, nunca una lista vacía que mienta", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });

  it("sin importaciones DE VERDAD", () => {
    pintar();
    expect(within(region()).getByText("Todavía no has importado nada.")).toBeTruthy();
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
          { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 3, gruposCreados: 1, deshechaEn: null, resumen: null, siguen: null, sesiones: null, planificadas: null, potencias: null, recorridos: null },
          {
            id: "i2",
            creadaEn: "2026-10-01T09:00:00Z",
            atletasCreados: 2,
            gruposCreados: 0,
            deshechaEn: "2026-10-02T09:00:00Z",
            resumen: { ...RESUMEN, sesionesBorradas: 13, planificadasBorradas: 12 },
            siguen: { estado: "ok", atletas: [], grupos: [] },
            sesiones: null,
            planificadas: null,
            potencias: null,
            recorridos: null,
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
    expect(filas[1].textContent).toMatch(/Al deshacerla se borraron 13 sesiones y 12 días planificados/);
    expect(filas[1].textContent).toMatch(/13 sesiones hechas y 12 días planificados\./);
    expect(filas[1].textContent).not.toMatch(/todavía no se guardan/);
    expect(within(filas[1]).queryByRole("button")).toBeNull();
  });
});

describe("Importaciones anteriores — lo que SIGUE en tu lista tras deshacer (sobrevive a recargar)", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });
  const deshechaCon = (siguen: ImportacionAnterior["siguen"]): LecturaDeAnteriores => ({
    estado: "ok",
    importaciones: [
      { id: "i2", creadaEn: "2026-10-01T09:00:00Z", atletasCreados: 2, gruposCreados: 1, deshechaEn: "2026-10-02T09:00:00Z", resumen: null, siguen, sesiones: null, planificadas: null, potencias: null, recorridos: null },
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
        importaciones: [{ id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 0, deshechaEn: null, resumen: null, siguen: null, sesiones: null, planificadas: null, potencias: null, recorridos: null }],
      },
    });
    expect(within(region()).queryByTestId("siguen-en-la-lista")).toBeNull();
    expect(within(region()).queryByTestId("siguen-no-comprobado")).toBeNull();
  });

  describe("el resultado en vivo NO desaparece con el refresco del servidor", () => {
    const base = { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 1, resumen: null, sesiones: null, planificadas: null, potencias: null, recorridos: null };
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
        potenciasBorradas: 0,
        recorridosBorrados: 0,
        planificadasBorradas: 0,
        temporadasBorradas: 0,
        competicionesBorradas: 0,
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

/** Un servidor que guarda todo lo que le llega: lo hecho y lo planificado de cada fila, como `filaDeCrudo`. */
const guardaBien = async (_i: string, _a: string, filas: Array<{ crudo: Record<string, string> }>, ultimo: boolean) => {
  const n = (v: string | undefined) => Number(v ?? "") > 0;
  const hechas = filas.filter((f) => n(f.crudo.TimeTotalInHours));
  const planificadas = filas.filter(
    (f) => n(f.crudo.PlannedDuration) || n(f.crudo.PlannedDistanceInMeters) || (f.crudo.WorkoutDescription ?? "").trim() !== "",
  );
  return {
    ok: true,
    ...CUENTA_VACIA,
    guardadas: hechas.length,
    planificadas: planificadas.length,
    temporadas: [...new Set(planificadas.map((f) => temporadaDe(f.crudo.WorkoutDay).inicio))],
    carga: ultimo ? CARGA : null,
    errorDeCarga: null,
  };
};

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

    soltar({ ok: true, atletas: [{ atletaId: "r2", vivas: [], huellas: [], umbrales: SIN_UMBRALES }] });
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
      atletas: [
        {
          atletaId: "r2",
          // Dos sesiones vivas de intervals.icu: la carrera de 1 h del 20-mar y la bici larga del 14-sep.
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
    expect(cifras["Se funden con intervals.icu"]).toBe("2");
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
    expect(carga.textContent).toMatch(/la fuerza no suma TSS: 1 sesión/);
  });

  it("sin FC umbral ni nada: ninguna tiene TSS y dice cuál falta", async () => {
    cruceAction.mockResolvedValue({
      ok: true,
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

  it("un atleta NUEVO: la carga se cuenta con los umbrales que se calcularán al terminar, y no se pregunta nada al servidor", async () => {
    pintar();
    escribir("Ana;Muestra");
    await elegirFicheros(archivo(ZIP_1));
    const tarjeta = within(pasoPasada()).getByTestId("tarjeta-de-atleta");
    expect(within(tarjeta).getByTestId("carga-del-cruce").textContent).toMatch(/umbrales que se calcularán de su histórico al terminar/);
    expect(within(tarjeta).getByTestId("carga-prevista")).toBeTruthy();
    expect(within(tarjeta).getByTestId("cruce").textContent).toMatch(/Entran solas9/);
    expect(cruceAction).not.toHaveBeenCalled();
  });

  it("si no se puede leer lo que ya tienen, lo dice, apaga el botón y deja reintentar (nunca «no tienen nada»)", async () => {
    cruceAction.mockResolvedValueOnce({ ok: false, error: "No he podido leer las sesiones de intervals.icu de Mario Ortiz (statement timeout)." });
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

  // Las 9 huellas de lo HECHO del ZIP_1 de Mario y las 8 de lo PLANIFICADO (en el corpus).
  const HECHAS_DEL_ZIP_1 = [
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
  ];
  const PLANIFICADAS_DEL_ZIP_1 = [
    "r2|2025-07-02|swim|tecnica 1500|1",
    "r2|2025-07-03|bike|rodaje z2|1",
    "r2|2025-07-05|run|series 6x800|1",
    "r2|2025-08-10|strength|fuerza a|1",
    "r2|2025-09-14|bike|larga|1",
    "r2|2025-12-01|swim|resistencia|1",
    "r2|2026-03-20|run|tempo|1",
    "r2|2026-07-01|run|rodaje suave|1",
  ];
  const conLoGuardado = (huellas: string[], huellasPlanificadas: string[]) =>
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      atletas: ids.map((atletaId) => ({ atletaId, vivas: [], huellas, huellasPlanificadas, umbrales: SIN_UMBRALES })),
    }));

  it("si TODO lo de los ficheros ya estaba guardado (lo hecho y lo planificado): no hay nada nuevo y lo dice", async () => {
    conLoGuardado(HECHAS_DEL_ZIP_1, PLANIFICADAS_DEL_ZIP_1);
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() =>
      expect(screen.getByTestId("motivo-de-crear").textContent).toMatch(/No hay nada nuevo que importar.*ya estaban guardadas/),
    );
    expect(boton().disabled).toBe(true);
    expect(screen.getByTestId("resumen-de-crear").textContent).toMatch(/No hay sesiones nuevas que guardar: lo de tus ficheros ya estaba/);
    expect(screen.queryByTestId("planificadas-al-corpus")).toBeNull();
  });

  it("si lo hecho ya estaba pero lo planificado no: «Importar 8 días planificados», y de esas filas solo viajan sus 6 columnas planificadas", async () => {
    conLoGuardado(HECHAS_DEL_ZIP_1, []);
    aplicarAction.mockResolvedValue(creadoOk({ importacionId: ID_IMPORTACION, atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() => expect(boton().textContent).toBe("Importar 8 días planificados"));
    expect(screen.getByTestId("planificadas-al-corpus").textContent).toBe("8 días planificados → corpus · 2 temporadas");
    const tarjeta = within(pasoPasada()).getByTestId("tarjeta-de-atleta");
    expect(tarjeta.textContent).toMatch(/9 ya estaban/);

    consentir();
    fireEvent.click(boton());
    const total = await screen.findByTestId("total-de-sesiones");
    const filas = guardarAction.mock.calls[0][2] as Array<{ crudo: Record<string, string> }>;
    expect(filas).toHaveLength(8);
    for (const f of filas) {
      expect(Object.keys(f.crudo).sort()).toEqual(
        ["PlannedDistanceInMeters", "PlannedDuration", "Title", "WorkoutDay", "WorkoutDescription", "WorkoutType"].sort(),
      );
    }
    // Las 9 hechas no viajan, pero el resultado dice lo mismo que la tarjeta: «9 ya estaban», no «0».
    expect(total.textContent).toMatch(/0 sesiones guardadas · 9 ya estaban y no se tocó/);
    const deMario = screen.getByTestId("sesiones-de-atleta");
    expect(within(deMario).getByTestId("celda-nuevas").textContent).toBe("0");
    expect(within(deMario).getByTestId("celda-ya-estaban").textContent).toBe("9");
    expect(within(deMario).getByTestId("celda-planificadas").textContent).toMatch(/^8/);
  });

  it("lo planificado que ya está en el corpus cuenta como «ya estaban» en su tarjeta", async () => {
    conLoGuardado([], PLANIFICADAS_DEL_ZIP_1.slice(0, 3));
    pintar();
    await elegirFicheros(archivo(ZIP_1));
    asignarA(ZIP_1, "r2");
    await waitFor(() => expect(boton().textContent).toBe("Importar 9 sesiones"));
    const tarjeta = within(pasoPasada()).getByTestId("tarjeta-de-atleta");
    const cifras = Object.fromEntries(
      within(tarjeta)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.parentElement?.textContent]),
    );
    expect(cifras["Días planificados"]).toMatch(/^Días planificados53 ya estaban$/);
  });
});

describe("si no se ha podido comprobar la tabla de sesiones", () => {
  it("sin ficheros, crear atletas sigue funcionando", () => {
    pintar({ tablaDeSesiones: { estado: "error", error: "La consulta tardó demasiado." } });
    escribir("Ana;Muestra");
    consentir();
    expect(boton().disabled).toBe(false);
  });

  it("con ficheros que traen sesiones apaga el botón y dice por qué", async () => {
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
    await waitFor(() =>
      expect(within(resultado).getByRole("heading").textContent).toMatch(
        /Hecho: 1 atleta creado, 12 sesiones guardadas y 12 días planificados → corpus · 2 temporadas/,
      ),
    );

    expect(aplicarAction.mock.calls[0][0]).toMatchObject({ conFicheros: true });
    expect(aplicarAction.mock.calls[0][0].resumen).toMatchObject({ hechas: 12, planificadas: 12, temporadas: 2 });
    expect(guardarAction).toHaveBeenCalledTimes(1);
    const [importacionId, atletaId, filas, ultimo] = guardarAction.mock.calls[0];
    expect(importacionId).toBe(ID_IMPORTACION);
    expect(atletaId).toBe("n1");
    expect(ultimo).toBe(true);
    // 12 filas con sesión hecha + 2 que solo traen lo planificado.
    expect(filas).toHaveLength(14);
    // Lo que viaja es {orden, crudo} y nada más: las columnas del CSV, no filas ya interpretadas.
    expect(Object.keys(filas[0]).sort()).toEqual(["crudo", "orden"]);
    expect(Object.keys(filas[0].crudo)).toContain("TimeTotalInHours");

    // El resultado por atleta: guardadas, ya estaban, fundidas, con y sin TSS y por qué.
    const sesiones = within(resultado).getByTestId("sesiones-de-atleta");
    expect(sesiones.textContent).toMatch(/Ana Muestra/);
    expect(within(sesiones).getByTestId("celda-nuevas").textContent).toBe("12");
    expect(within(sesiones).getByTestId("celda-ya-estaban").textContent).toBe("0");
    // ZIP_1 y ZIP_2 se solapan en un día: esa fila repetida entre ZIP es la duplicada.
    expect(within(sesiones).getByTestId("celda-duplicadas").textContent).toBe("1");
    // Sin ficheros de entreno, «Actualizadas» no aplica.
    expect(within(sesiones).getByTestId("celda-actualizadas").textContent).toBe("—");
    expect(sesiones.textContent).toMatch(/2 fundidas con intervals\.icu \(no cuentan dos veces\)/);
    expect(sesiones.textContent).toMatch(/10 entran solas: 8 con TSS y 2 sin TSS/);
    expect(sesiones.textContent).toMatch(/falta FC umbral: 2 sesiones/);
    expect(within(sesiones).getByTestId("celda-planificadas").textContent).toBe("12 · 2 temp.");
    expect(within(resultado).getByTestId("total-de-sesiones").textContent).toMatch(/12 sesiones guardadas/);
    expect(within(resultado).getByTestId("total-planificadas").textContent).toBe("12 días planificados → corpus · 2 temporadas");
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
    await waitFor(() =>
      expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 9 sesiones guardadas y 8 días planificados → corpus · 2 temporadas/),
    );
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
    // Las 14 filas que viajan: 12 con sesión hecha y 2 con solo lo planificado.
    expect(barra.getAttribute("aria-valuemax")).toBe("14");
    expect(barra.getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByTestId("progreso-de-sesiones").textContent).toMatch(/Guardando a Ana Muestra \(atleta 1 de 1, trozo 1 de 1\) · 0 de 14 filas/);
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe("Importando…");
    expect(within(screen.getByTestId("resultado-de-crear")).getByRole("heading").textContent).toBe("Guardando las sesiones…");
    // Mientras guarda no se ofrece deshacer a medias.
    expect(within(screen.getByTestId("resultado-de-crear")).queryByRole("button", { name: "Deshacer esta importación" })).toBeNull();

    terminar(await guardaBien("", "", [], true));
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
  });

  it("varios atletas: uno tras otro, en orden; si una llamada falla PARA y dice cuál, y «Reintentar» sigue desde ahí sin repetir lo hecho", async () => {
    aplicarAction.mockResolvedValue(creadoConAna());
    let mariodebeFallar = true;
    guardarAction.mockImplementation(async (i: string, a: string, filas: Array<{ crudo: Record<string, string> }>, ultimo: boolean) => {
      if (a === "r2" && mariodebeFallar) {
        return { ok: false, error: "La RLS no me deja.", ...CUENTA_VACIA };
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
    expect(filasDeAtleta[0].textContent).toMatch(/Ana Muestra.*Completo/);
    expect(within(filasDeAtleta[0]).getByTestId("celda-nuevas").textContent).toBe("9");
    expect(filasDeAtleta[1].textContent).toMatch(/Mario Ortiz.*Incompleto/);
    expect(within(resultado).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();

    // Reintentar: ya no falla. Solo se vuelve a mandar lo que faltaba (Mario) y la importación NO se vuelve a crear.
    mariodebeFallar = false;
    const reintentar = within(resultado).getByRole("button", { name: "Reintentar donde se quedó" }) as HTMLButtonElement;
    // (el botón se apaga mientras la importación sigue «en curso»; en cuanto termina de parar, se enciende)
    await waitFor(() => expect(reintentar.disabled).toBe(false));
    fireEvent.click(reintentar);
    await waitFor(() => expect(within(resultado).getByRole("heading").textContent).toMatch(/Hecho: 1 atleta creado, 13 sesiones guardadas y /));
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
      ...CUENTA_VACIA,
      guardadas: filas.length,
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
      { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 1, gruposCreados: 0, deshechaEn: null, resumen: null, siguen: null, sesiones: null, planificadas: null, potencias: null, recorridos: null, ...extra },
    ],
  });

  it("una en pie dice cuántas sesiones y cuántos días planificados tiene guardados ahora", () => {
    pintar({ anteriores: una({ sesiones: 634, planificadas: 512 }) });
    expect(within(region()).getByTestId("importacion-anterior").textContent).toMatch(
      /Tiene guardadas 634 sesiones de TrainingPeaks y 512 días planificados en el corpus/,
    );
  });

  it("si no se pudo contar (las sesiones o los días planificados), lo dice (nunca un 0 que se lea como «no guardó ninguna»)", () => {
    const casos: Array<Partial<ImportacionAnterior>> = [
      { sesiones: "no_comprobado", planificadas: 3, potencias: 0 },
      { sesiones: 3, planificadas: "no_comprobado", potencias: 0 },
      { sesiones: 3, planificadas: 0, potencias: "no_comprobado" },
    ];
    for (const extra of casos) {
      cleanup();
      pintar({ anteriores: una(extra) });
      const texto = within(region()).getByTestId("importacion-anterior").textContent ?? "";
      expect(texto).toMatch(/No he podido contar lo que guardó/);
      expect(texto).not.toMatch(/Tiene guardadas/);
    }
  });

  it("una deshecha dice cuántas sesiones se borraron al deshacerla (también tras recargar)", () => {
    pintar({
      anteriores: una({
        deshechaEn: "2026-10-15T09:00:00Z",
        siguen: { estado: "ok", atletas: [], grupos: [] },
        resumen: { ...RESUMEN, sesionesBorradas: 634 },
      }),
    });
    expect(within(region()).getByTestId("importacion-anterior").textContent).toMatch(/Al deshacerla se borraron 634 sesiones/);
  });
});

describe("Importaciones anteriores — la potencia de sus ficheros de entreno (.FIT)", () => {
  const region = () => screen.getByRole("region", { name: "Importaciones anteriores" });
  const una = (extra: Partial<ImportacionAnterior>): LecturaDeAnteriores => ({
    estado: "ok",
    importaciones: [
      { id: "i1", creadaEn: "2026-10-14T10:30:00Z", atletasCreados: 0, gruposCreados: 0, deshechaEn: null, resumen: null, siguen: null, sesiones: null, planificadas: null, potencias: null, recorridos: null, ...extra },
    ],
  });
  const texto = () => within(region()).getByTestId("importacion-anterior").textContent ?? "";
  const SOLO_FIT = { ...RESUMEN, ficheros: 0, atletasConFicheros: 0, filasUnicas: 0, hechas: 0, planificadas: 0, temporadas: 0, repetidas: 0, potencias: 12 };

  it("solo .FIT, en pie: «12 sesiones con potencia», no «0 sesiones» ni «Creó 0 atletas»", () => {
    pintar({ anteriores: una({ sesiones: 0, planificadas: 0, potencias: 12, resumen: SOLO_FIT }) });
    expect(texto()).toMatch(/Tiene guardadas 12 sesiones con potencia\./);
    expect(texto()).toMatch(/Los ficheros que enseñaste traían 12 sesiones con potencia\./);
    expect(texto()).not.toMatch(/\b0 sesiones/);
    expect(texto()).not.toMatch(/Creó/);
    expect(within(region()).getByRole("button", { name: "Deshacer esta importación" })).toBeTruthy();
  });

  it("mixta: las sesiones, los días planificados y las sesiones con potencia, en una frase", () => {
    pintar({ anteriores: una({ atletasCreados: 1, sesiones: 634, planificadas: 512, potencias: 12, resumen: { ...RESUMEN, potencias: 12 } }) });
    expect(texto()).toMatch(/Creó 1 atleta y 0 grupos\./);
    expect(texto()).toMatch(/Tiene guardadas 634 sesiones de TrainingPeaks, 512 días planificados en el corpus y 12 sesiones con potencia\./);
    expect(texto()).toMatch(/traían 13 sesiones hechas, 12 días planificados y 12 sesiones con potencia\./);
  });

  it("sin potencia: no la nombra; y sin nada guardado lo dice sin ceros", () => {
    pintar({ anteriores: una({ sesiones: 3, planificadas: 0, potencias: 0 }) });
    expect(texto()).toMatch(/Tiene guardadas 3 sesiones de TrainingPeaks\./);
    expect(texto()).not.toMatch(/potencia/);
    cleanup();
    pintar({ anteriores: una({ sesiones: 0, planificadas: 0, potencias: 0 }) });
    expect(texto()).toMatch(/No tiene nada guardado\./);
    expect(texto()).not.toMatch(/\b0 /);
  });

  it("concuerda con lo primero que nombra: «guardados 3 días», «guardada 1 sesión»", () => {
    pintar({ anteriores: una({ sesiones: 0, planificadas: 3, potencias: 1 }) });
    expect(texto()).toMatch(/Tiene guardados 3 días planificados en el corpus y 1 sesión con potencia\./);
    cleanup();
    pintar({ anteriores: una({ sesiones: 0, planificadas: 0, potencias: 1 }) });
    expect(texto()).toMatch(/Tiene guardada 1 sesión con potencia\./);
  });

  it("si la potencia no se pudo contar, lo dice: nunca un 0", () => {
    pintar({ anteriores: una({ sesiones: 0, planificadas: 0, potencias: "no_comprobado" }) });
    expect(texto()).toMatch(/No he podido contar lo que guardó: recarga la página para reintentar\./);
    expect(texto()).not.toMatch(/Tiene guardad|No tiene nada/);
  });

  it("deshecha: cuántas se quedaron sin potencia si su resumen lo sabe; si no, nada", () => {
    const deshecha = { deshechaEn: "2026-10-15T09:00:00Z", siguen: { estado: "ok" as const, atletas: [], grupos: [] } };
    pintar({ anteriores: una({ ...deshecha, resumen: { ...SOLO_FIT, potenciasBorradas: 12 } }) });
    expect(texto()).toMatch(/Al deshacerla se borró la potencia de 12 sesiones\./);
    expect(texto()).not.toMatch(/Tiene guardad|No tiene nada/);
    cleanup();
    pintar({ anteriores: una({ ...deshecha, resumen: { ...RESUMEN, sesionesBorradas: 13, potenciasBorradas: 5 } }) });
    expect(texto()).toMatch(/Al deshacerla se borraron 13 sesiones y la potencia de 5 sesiones\./);
    cleanup();
    // Una fila que no apuntó la potencia borrada (anterior a los .FIT): no se inventa.
    pintar({ anteriores: una({ ...deshecha, resumen: { ...RESUMEN, sesionesBorradas: 13 } }) });
    expect(texto()).toMatch(/Al deshacerla se borraron 13 sesiones\./);
    expect(texto()).not.toMatch(/potencia/);
  });
});

describe("ficheros de entreno (.FIT) — su potencia, para la curva", () => {
  const ZIP_FIT = "WorkoutExport-Ortiz-Mario-2026-05-01-2026-05-31.zip";

  // La PRIMERA carga del lector (el `import()` de fit-file-parser, que Vite transforma entero) puede pasar,
  // con toda la batería en paralelo, del segundo que espera `waitFor`. Se hace aquí, fuera de ese reloj.
  beforeAll(async () => {
    await import("fit-file-parser");
  });
  const dia = (d: string) => new Date(`${d}T07:30:00Z`);

  /** Un ZIP con ficheros .FIT sintéticos (potencia conocida), como `File` del navegador. */
  function zipDeEntrenos(): File {
    const bytes = zipCon([
      { nombre: "2026-05-09.fit", bytes: fitSintetico({ inicio: dia("2026-05-09"), segundos: 600, vatios: escalon }) },
      { nombre: "2026-05-10.fit.gz", bytes: gz(fitSintetico({ inicio: dia("2026-05-10"), segundos: 600, vatios: escalon })) },
      { nombre: "2026-05-12.fit", bytes: fitSintetico({ inicio: dia("2026-05-12"), segundos: 600, vatios: escalon }) },
      { nombre: "2026-05-13.tcx", bytes: "<?xml version='1.0'?><TrainingCenterDatabase/>" },
    ]);
    const f = new File([bytes.slice().buffer], ZIP_FIT);
    if (typeof f.arrayBuffer !== "function") {
      Object.defineProperty(f, "arrayBuffer", { value: async () => bytes.slice().buffer });
    }
    return f;
  }

  const guardada = (d: string, conPotencia: boolean) => ({
    id: `r2|${d}|bike|rodillo|1`,
    huella: `r2|${d}|bike|rodillo|1`,
    dia: d,
    deporte: "Ride",
    duracionS: 600,
    conPotencia,
  });

  beforeEach(() => {
    guardarEntrenosAction.mockReset();
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      atletas: ids.map((atletaId) => ({
        atletaId,
        vivas: [],
        huellas: [],
        huellasPlanificadas: [],
        umbrales: SIN_UMBRALES,
        // El 9 ya está importado sin potencia; el 10, con ella; el 12 no tiene sesión.
        sesionesTp: [guardada("2026-05-09", false), guardada("2026-05-10", true)],
      })),
    }));
  });

  it("el ZIP se lee en el navegador: cuántos ficheros de entreno, cuántos con potencia y cuáles no se leen", async () => {
    pintar();
    await elegirFicheros(zipDeEntrenos());
    const fila = filaDelFichero(ZIP_FIT);
    expect(within(fila).getByTestId("entrenos-del-fichero").textContent).toMatch(/3 ficheros de entreno · 3 con potencia/);
    expect(within(fila).getByTestId("entrenos-sin-leer").textContent).toMatch(/1 TCX, PWX o GPX/);
    // Su nombre dice de quién es, como el de un ZIP de resumen.
    expect(within(fila).getByTestId("porque-del-emparejado").textContent).toMatch(/coincide con Mario Ortiz/);
  });

  it("pasada en seco: pide lo que el atleta tiene de TrainingPeaks y dice qué casa, qué potencia entra y qué no", async () => {
    pintar();
    await elegirFicheros(zipDeEntrenos());
    await waitFor(() => expect(boton().textContent).toBe("Importar la potencia de 1 sesión"));
    expect(cruceAction).toHaveBeenCalledWith(["r2"], "2026-05-09", "2026-05-12", ["r2"]);
    const bloque = within(pasoPasada()).getByTestId("entrenos");
    const cifras = Object.fromEntries(
      within(bloque)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(cifras).toMatchObject({
      "Casan con su sesión": "2",
      "Potencia nueva": "1",
      "Potencia ya guardada": "1",
      "Sin sesión con que casar": "1",
    });
    expect(screen.getByTestId("potencias-nuevas").textContent).toMatch(/la potencia de 1 sesión/);
  });

  it("importar: apunta la importación y manda SOLO lo que casa y su MMP; el resultado lo cuenta", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarEntrenosAction.mockResolvedValue({ ok: true, casan: 2, guardadas: 1, yaEstaban: 1, completadas: 0, sinPotencia: 0, sinCasar: 1 });
    pintar();
    await elegirFicheros(zipDeEntrenos());
    await waitFor(() => expect(boton().disabled).toBe(true));
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());

    await waitFor(() => expect(guardarEntrenosAction).toHaveBeenCalledTimes(1));
    expect(aplicarAction.mock.calls[0][0]).toMatchObject({ conFicheros: true });
    // El resumen apuntado dice la potencia con la cifra del botón («Importar la potencia de 1 sesión»).
    expect(aplicarAction.mock.calls[0][0].resumen).toMatchObject({ potencias: 1, hechas: 0 });
    const [importacionId, atletaId, enviados] = guardarEntrenosAction.mock.calls[0];
    expect([importacionId, atletaId]).toEqual(["11111111-1111-4111-8111-111111111111", "r2"]);
    // Los tres ficheros legibles (el casado es uno a uno), sin series: día, deporte, duración, MMP (de 5 s a
    // 3 h: `VENTANAS_DE_PICOS_S`), su NP y, si fuera carrera, su ritmo.
    expect(enviados).toHaveLength(3);
    expect(enviados[0]).toEqual({
      dia: "2026-05-09",
      deporte: "Ride",
      duracionS: 600,
      mmp: { "5": 300, "10": 300, "30": 300, "60": 300, "120": 300, "300": 300, "600": 250 },
      np: expect.any(Number),
      ritmo: null,
    });
    expect(guardarAction).not.toHaveBeenCalled();
    const total = await screen.findByTestId("total-de-potencia");
    expect(total.textContent).toMatch(/Potencia guardada de 1 sesión · 1 ya estaba · 1 fichero sin sesión/);
  });

  it("reimportar un ZIP cuyas sesiones YA tenían potencia: la pasada anticipa «se completarán» y los ficheros SÍ viajan", async () => {
    // Las tres sesiones ya están con su MMP: 9 y 10 sin NP (se completan), la del 12 con todo.
    // La NP vacía se completa; de la del 12 no se sabe lo guardado (sin `npGuardada` ni `mmpGuardada`): nada que hacer.
    const completa = (d: string, falta: boolean) => ({ ...guardada(d, true), ...(falta ? { npGuardada: null } : {}), ritmoVacio: false });
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      atletas: ids.map((atletaId) => ({
        atletaId,
        vivas: [],
        huellas: [],
        huellasPlanificadas: [],
        umbrales: SIN_UMBRALES,
        sesionesTp: [completa("2026-05-09", true), completa("2026-05-10", true), { ...completa("2026-05-12", false), id: "r2|2026-05-12|bike|rodillo|1", huella: "r2|2026-05-12|bike|rodillo|1" }],
      })),
    }));
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarEntrenosAction.mockResolvedValue({ ok: true, casan: 3, guardadas: 0, yaEstaban: 1, completadas: 2, sinPotencia: 0, sinCasar: 0 });
    pintar();
    await elegirFicheros(zipDeEntrenos());
    await waitFor(() => expect(boton().textContent).toBe("Importar la potencia de 2 sesiones"));
    expect(screen.getByTestId("potencias-a-completar").textContent).toMatch(/2 sesiones/);
    const bloque = within(pasoPasada()).getByTestId("entrenos");
    expect(bloque.textContent).toMatch(/Se completarán2/);
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());
    await waitFor(() => expect(guardarEntrenosAction).toHaveBeenCalledTimes(1));
    expect(aplicarAction.mock.calls[0][0].resumen).toMatchObject({ potencias: 0, potenciasCompletadas: 2 });
    const total = await screen.findByTestId("total-de-potencia");
    expect(total.textContent).toMatch(/Potencia guardada de 0 sesiones · 2 sesiones completadas · 1 ya estaba/);
  });

  it("si el servidor no la guarda, para, lo dice y deja reintentar", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarEntrenosAction
      .mockResolvedValueOnce({ ok: false, error: "No he podido guardar la potencia.", casan: 0, guardadas: 0, yaEstaban: 0, completadas: 0, sinPotencia: 0, sinCasar: 0 })
      .mockResolvedValueOnce({ ok: true, casan: 2, guardadas: 1, yaEstaban: 1, completadas: 0, sinPotencia: 0, sinCasar: 1 });
    pintar();
    await elegirFicheros(zipDeEntrenos());
    await waitFor(() => expect(boton().disabled).toBe(true));
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());
    const error = await screen.findByTestId("error-de-potencia");
    expect(error.textContent).toMatch(/Se paró con Mario Ortiz \(trozo 1 de 1\): No he podido guardar la potencia/);
    const reintentar = within(error).getByRole("button", { name: "Reintentar donde se quedó" }) as HTMLButtonElement;
    // (apagado mientras la importación sigue «en curso»; en cuanto termina de parar, se enciende)
    await waitFor(() => expect(reintentar.disabled).toBe(false));
    fireEvent.click(reintentar);
    await screen.findByTestId("total-de-potencia");
    // Solo se vuelve a mandar la potencia: la importación no se vuelve a crear.
    expect(guardarEntrenosAction).toHaveBeenCalledTimes(2);
    expect(aplicarAction).toHaveBeenCalledTimes(1);
  });
});

describe("recorridos (GPS) de los ficheros de entreno: la traza resumida, solo bici y carrera al aire libre", () => {
  const ZIP_GPS = "WorkoutFileExport-Ortiz-Mario-2026-05-01-2026-05-31.zip";

  beforeAll(async () => {
    await import("fit-file-parser");
  });
  const inicio = (d: string) => new Date(`${d}T07:30:00Z`);
  // Un bucle INVENTADO de 7,2 km alrededor de un punto de Madrid, en bici a 8 m/s.
  const R = 1146;
  const pos = (t: number) => {
    const a = (8 * t) / R;
    return [40.4 + ((R * Math.sin(a)) / 6_371_000) * (180 / Math.PI), -3.7 + ((R * (1 - Math.cos(a))) / 4_855_000) * (180 / Math.PI)] as const;
  };
  const salida = (d: string, extra: Partial<Parameters<typeof fitSintetico>[0]> = {}) =>
    fitSintetico({ inicio: inicio(d), segundos: 900, deporte: "cycling", vatios: () => 200, posicion: pos, distancia: (t) => 8 * t, altitud: () => 650, ...extra });

  /** Un ZIP vuelto a soltar: dos salidas con GPS (el 9 y el 10) y un rodillo (el 11). */
  function zipConRecorridos(): File {
    const bytes = zipCon([
      { nombre: "2026-05-09.fit", bytes: salida("2026-05-09") },
      { nombre: "2026-05-10.fit.gz", bytes: gz(salida("2026-05-10")) },
      { nombre: "2026-05-11.fit", bytes: salida("2026-05-11", { subDeporte: "indoor_cycling" }) },
    ]);
    const f = new File([bytes.slice().buffer], ZIP_GPS);
    if (typeof f.arrayBuffer !== "function") {
      Object.defineProperty(f, "arrayBuffer", { value: async () => bytes.slice().buffer });
    }
    return f;
  }

  /** Una sesión ya importada, con su potencia; `conTraza` = ya tiene su recorrido. */
  const guardada = (d: string, conTraza: boolean) => ({
    id: `r2|${d}`,
    huella: `r2|${d}`,
    dia: d,
    deporte: "Ride",
    duracionS: 900,
    conPotencia: true,
    conTraza,
  });
  const cruce = (extra: Record<string, unknown> = {}) =>
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      atletas: ids.map((atletaId) => ({
        atletaId,
        vivas: [],
        huellas: [],
        huellasPlanificadas: [],
        umbrales: SIN_UMBRALES,
        // El 9 ya tiene su recorrido; el 10, no; el rodillo del 11 está importado.
        sesionesTp: [guardada("2026-05-09", true), guardada("2026-05-10", false), guardada("2026-05-11", false)],
        recorridosSinMigracion: false,
        ...extra,
      })),
    }));

  beforeEach(() => {
    guardarEntrenosAction.mockReset();
    guardarEntrenosAction.mockResolvedValue({ ok: true, casan: 3, guardadas: 0, yaEstaban: 3, completadas: 0, sinPotencia: 0, sinCasar: 0 });
    guardarDetallesAction.mockReset();
    guardarDetallesAction.mockResolvedValue({ ok: true, guardados: 2, yaEstaban: 0, sinTabla: false });
    guardarTrazasAction.mockReset();
    guardarTrazasAction.mockResolvedValue({ ok: true, sinColumna: false, guardadas: 1, yaEstaban: 1, sinSuHora: 0, pasos: 2 });
    cruce();
  });

  it("la casilla del consentimiento nombra los recorridos (GPS), y su versión es la del 19-nov", () => {
    expect(CONSENTIMIENTO_TEXTO).toContain("y los recorridos (GPS)");
    expect(CONSENTIMIENTO_VERSION).toBe("2026-11-19");
  });

  it("pasada en seco: UNA línea con lo que pasará con los recorridos, y el botón deja importar aunque lo demás ya estuviera", async () => {
    pintar();
    await elegirFicheros(zipConRecorridos());
    await waitFor(() => expect(boton().textContent).toBe("Importar 1 recorrido (GPS)"));
    const linea = within(pasoPasada()).getByTestId("recorridos").textContent ?? "";
    expect(linea).toMatch(/Recorridos \(GPS\) · bici y carrera al aire libre:/);
    expect(linea).toMatch(/1 nuevo · 1 ya guardado · 1 en interior/);
    expect(screen.getByTestId("recorridos-nuevos").textContent).toMatch(/1 recorrido \(GPS\)/);
  });

  it("importar: tras el detalle manda TODOS los ficheros con su comienzo y su traza (o null), y cuenta lo guardado y los pasos", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    pintar();
    await elegirFicheros(zipConRecorridos());
    await waitFor(() => expect(boton().textContent).toBe("Importar 1 recorrido (GPS)"));
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());

    await waitFor(() => expect(guardarTrazasAction).toHaveBeenCalledTimes(1));
    expect(aplicarAction.mock.calls[0][0]).toMatchObject({ conFicheros: true, consentimiento: { declarado: true, version: CONSENTIMIENTO_VERSION } });
    expect(aplicarAction.mock.calls[0][0].resumen).toMatchObject({ recorridos: 1 });
    // El detalle va ANTES: la hora de una traza es la del detalle guardado de su sesión.
    expect(guardarDetallesAction.mock.invocationCallOrder[0]).toBeLessThan(guardarTrazasAction.mock.invocationCallOrder[0]);
    const [importacionId, atletaId, enviados] = guardarTrazasAction.mock.calls[0];
    expect([importacionId, atletaId]).toEqual(["11111111-1111-4111-8111-111111111111", "r2"]);
    expect(enviados).toHaveLength(3);
    expect(enviados[0]).toMatchObject({ dia: "2026-05-09", deporte: "Ride", duracionS: 900, inicioMs: inicio("2026-05-09").getTime() });
    expect(Object.keys(enviados[0].traza).sort()).toEqual(["canales", "max_lat", "max_lon", "min_lat", "min_lon", "polilinea", "version"]);
    // El rodillo viaja sin traza (ocupa su sesión al casar).
    expect(enviados[2]).toMatchObject({ dia: "2026-05-11", traza: null });
    // La potencia ya estaba y no hay nada que completarle: no se manda.
    expect(guardarEntrenosAction).not.toHaveBeenCalled();
    const total = await screen.findByTestId("total-de-recorridos");
    expect(total.textContent).toMatch(/1 recorrido \(GPS\) guardado · 1 ya estaba · 2 pasos por segmentos/);
  });

  it("con la migración sin aplicar lo dice en la tarjeta y no cuenta los recorridos como algo que importar", async () => {
    cruce({ recorridosSinMigracion: true });
    pintar();
    await elegirFicheros(zipConRecorridos());
    await waitFor(() => expect(within(pasoPasada()).getByTestId("recorridos").textContent).toMatch(/1 no se guardarán \(falta la migración 23 en la base\)/));
    expect(boton().disabled).toBe(true);
    expect(screen.queryByTestId("recorridos-nuevos")).toBeNull();
  });

  it("si el servidor dice que le falta la columna, o falla, se avisa y la importación sigue siendo buena", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarTrazasAction.mockResolvedValue({ ok: true, sinColumna: true, guardadas: 0, yaEstaban: 0, sinSuHora: 0, pasos: 0 });
    pintar();
    await elegirFicheros(zipConRecorridos());
    await waitFor(() => expect(boton().textContent).toBe("Importar 1 recorrido (GPS)"));
    consentir();
    fireEvent.click(boton());
    expect((await screen.findByTestId("recorridos-sin-migracion")).textContent).toMatch(/migración 23/);

    cleanup();
    guardarTrazasAction.mockResolvedValue({ ok: false, error: "No he podido guardar los recorridos." });
    pintar();
    await elegirFicheros(zipConRecorridos());
    await waitFor(() => expect(boton().textContent).toBe("Importar 1 recorrido (GPS)"));
    consentir();
    fireEvent.click(boton());
    expect((await screen.findByTestId("fallos-de-recorridos")).textContent).toMatch(/Mario Ortiz: No he podido guardar los recorridos/);
  });
});

describe("competiciones probables (F2 + F3): en la pasada y al importar", () => {
  const ZIP_CSV = "WorkoutExport-Ortiz-Mario-2025-10-01-2026-06-30.zip";

  /** Un workouts.csv INVENTADO: 30 rodajes planificados, un 10K sin plan (32 min) y un 5K sin plan (15 min). */
  function zipDeResumen(): File {
    const fila = (dia: string, titulo: string, horas: number, metros: number, plan: boolean) => {
      const c: Record<string, string> = Object.fromEntries(COLUMNAS_TP.map((k) => [k, ""]));
      Object.assign(c, { WorkoutDay: dia, WorkoutType: "Run", Title: titulo, TimeTotalInHours: String(horas), DistanceInMeters: String(metros) });
      if (plan) c.PlannedDuration = String(horas);
      return COLUMNAS_TP.map((k) => c[k]).join(",");
    };
    const lineas = [
      COLUMNAS_TP.join(","),
      ...Array.from({ length: 30 }, (_, i) => fila(`2025-10-${String(1 + i).padStart(2, "0")}`, "Rodaje", 50 / 60, 8000 + (i % 5) * 500, true)),
      fila("2026-06-07", "Running", 32 / 60, 10_000, false),
      fila("2026-02-08", "Running", 15 / 60, 4500, false),
    ];
    const bytes = zipCon([{ nombre: "workouts.csv", bytes: lineas.join("\n") }]);
    const f = new File([bytes.slice().buffer], ZIP_CSV);
    if (typeof f.arrayBuffer !== "function") {
      Object.defineProperty(f, "arrayBuffer", { value: async () => bytes.slice().buffer });
    }
    return f;
  }

  beforeEach(() => {
    guardarCompeticionesAction.mockReset();
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      atletas: ids.map((atletaId) => ({ atletaId, vivas: [], huellas: [], huellasPlanificadas: [], umbrales: SIN_UMBRALES, fechasDeCarreras: [] })),
    }));
  });

  it("la tarjeta las enseña: la segura «sola», la otra con su casilla", async () => {
    pintar();
    await elegirFicheros(zipDeResumen());
    const tabla = await within(pasoPasada()).findByTestId("competiciones");
    expect(tabla.textContent).toMatch(/2 competiciones probables · 1 entra sola/);
    const filas = within(tabla).getAllByTestId("competicion");
    expect(filas.map((f) => f.getAttribute("data-confianza"))).toEqual(["media", "alta"]);
    expect(filas[1].textContent).toMatch(/7 jun 2026.*Carrera a pie.*32 min.*rápida sin plan.*alta.*sola/);
    expect(within(filas[0]).getByTestId("casilla-competicion")).toBeTruthy();
  });

  it("importar guarda la segura y la marcada, después de las sesiones; el resultado lo cuenta", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    guardarCompeticionesAction.mockResolvedValue({ ok: true, guardadas: 2, yaEstaban: 0 });
    pintar();
    await elegirFicheros(zipDeResumen());
    const tabla = await within(pasoPasada()).findByTestId("competiciones");
    fireEvent.click(within(tabla).getByTestId("casilla-competicion"));
    expect(screen.getByTestId("competiciones-nuevas").textContent).toMatch(/2 competiciones/);
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());

    await waitFor(() => expect(guardarCompeticionesAction).toHaveBeenCalledTimes(1));
    expect(guardarAction).toHaveBeenCalled();
    const [importacionId, atletaId, enviadas] = guardarCompeticionesAction.mock.calls[0];
    expect([importacionId, atletaId]).toEqual(["11111111-1111-4111-8111-111111111111", "r2"]);
    expect(enviadas).toEqual([
      { dia: "2026-02-08", tipo: "carrera_a_pie", duracionMin: 15, tramos: "C", confianza: "media" },
      { dia: "2026-06-07", tipo: "carrera_a_pie", duracionMin: 32, tramos: "C", confianza: "alta" },
    ]);
    const total = await screen.findByTestId("total-de-competiciones");
    expect(total.textContent).toMatch(/2 competiciones guardadas/);
  });

  it("sin marcar la dudosa solo viaja la segura; la que ya tiene carrera ese día no viaja", async () => {
    cruceAction.mockImplementation(async (ids: string[]) => ({
      ok: true,
      atletas: ids.map((atletaId) => ({ atletaId, vivas: [], huellas: [], huellasPlanificadas: [], umbrales: SIN_UMBRALES, fechasDeCarreras: ["2026-06-07"] })),
    }));
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    pintar();
    await elegirFicheros(zipDeResumen());
    const tabla = await within(pasoPasada()).findByTestId("competiciones");
    await waitFor(() => expect(tabla.textContent).toMatch(/ya estaba/));
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());
    await waitFor(() => expect(guardarAction).toHaveBeenCalled());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(guardarCompeticionesAction).not.toHaveBeenCalled();
  });

  it("al terminar calcula los umbrales de cada atleta guardado (después de las competiciones) y lo cuenta en una línea", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    guardarCompeticionesAction.mockResolvedValue({ ok: true, guardadas: 1, yaEstaban: 0 });
    pintar();
    await elegirFicheros(zipDeResumen());
    await within(pasoPasada()).findByTestId("competiciones");
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());

    const linea = await screen.findByTestId("umbrales-de-atleta");
    expect(calcularUmbralesAction).toHaveBeenCalledTimes(1);
    expect(calcularUmbralesAction.mock.calls[0]).toEqual(["11111111-1111-4111-8111-111111111111", "r2"]);
    expect(guardarCompeticionesAction.mock.invocationCallOrder[0]).toBeLessThan(calcularUmbralesAction.mock.invocationCallOrder[0]);
    expect(linea.textContent).toMatch(/Umbrales de 2 temporadas calculados de su histórico · TSS recalculado en 840 sesiones · 3 sesiones sin base/);
  });

  it("si el cálculo de umbrales falla, la importación sigue siendo buena y la línea lo dice (con el camino a la ficha)", async () => {
    calcularUmbralesAction.mockResolvedValue({ ok: false, error: "No hay actividades de las que sacar umbrales." });
    guardarCompeticionesAction.mockResolvedValue({ ok: true, guardadas: 1, yaEstaban: 0 });
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    pintar();
    await elegirFicheros(zipDeResumen());
    await within(pasoPasada()).findByTestId("competiciones");
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());

    const linea = await screen.findByTestId("umbrales-de-atleta");
    expect(linea.textContent).toMatch(/No he podido calcular sus umbrales \(No hay actividades de las que sacar umbrales\)/);
    expect(linea.textContent).toMatch(/Las sesiones están guardadas.*«Calcular» en su ficha/);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByTestId("error-de-crear")).toBeNull();
  });

  it("si el servidor revienta (excepción), tampoco se traga: la línea sale y la importación termina", async () => {
    calcularUmbralesAction.mockRejectedValue(new Error("fetch failed"));
    guardarCompeticionesAction.mockResolvedValue({ ok: true, guardadas: 1, yaEstaban: 0 });
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarAction.mockImplementation(guardaBien);
    pintar();
    await elegirFicheros(zipDeResumen());
    await within(pasoPasada()).findByTestId("competiciones");
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());
    const linea = await screen.findByTestId("umbrales-de-atleta");
    expect(linea.textContent).toMatch(/fetch failed/);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("si las sesiones se paran a medias, NO se calculan umbrales", async () => {
    aplicarAction.mockResolvedValue(creadoOk({ atletas: [] }));
    guardarAction.mockResolvedValue({ ok: false, error: "se cortó", guardadas: 0, yaEstaban: 0, descartadas: 0, planificadas: 0, planificadasYaEstaban: 0, temporadas: [] });
    pintar();
    await elegirFicheros(zipDeResumen());
    await within(pasoPasada()).findByTestId("competiciones");
    consentir();
    await waitFor(() => expect(boton().disabled).toBe(false));
    fireEvent.click(boton());
    await waitFor(() => expect(guardarAction).toHaveBeenCalled());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(calcularUmbralesAction).not.toHaveBeenCalled();
  });
});
