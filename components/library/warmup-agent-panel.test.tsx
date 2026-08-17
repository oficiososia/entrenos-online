// @vitest-environment jsdom

/**
 * Que el panel PINTE de verdad lo que el agente devuelve.
 *
 * Sin esto, el camino de datos puede estar perfecto y la pantalla seguir sin
 * enseñar nada — que es exactamente el estado del que venimos: `grep -rl
 * "comprobaciones" components/` daba CERO antes de este arco. Las
 * comprobaciones, la nota de frontera y el diff se calculaban, llegaban a la
 * server action y ninguna pantalla los dibujaba.
 *
 * ── LOS FIXTURES SALEN DEL MOTOR REAL ───────────────────────────────────────
 * No hay ni un `ResultadoEntender` ni un `ResultadoModificacion` escrito a mano:
 * se construyen llamando a `entenderCalentamiento` y `modificarCalentamiento`
 * con su `generate` inyectado (la salida del modelo, y solo esa, es el mock).
 * Todo lo demás —comprobaciones, contraste de metros, diff, verificación,
 * heredadas vs introducidas— lo calcula el código de producción. Si el motor
 * cambia de forma, estas pruebas se enteran; si un test hubiera cableado los
 * números a mano, no.
 *
 * Lo mockeado son las ACTIONS (la frontera de red), nunca la doctrina.
 */

import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  entenderCalentamiento,
  type SalidaDelModeloEntender,
} from "@/lib/ai/swim/warmup-understanding";
import {
  modificarCalentamiento,
  type SalidaDelModeloModificar,
} from "@/lib/ai/swim/warmup-modification";
import { comprobarCalentamiento } from "@/lib/library/warmup-checks";
import { hayRechazadas } from "@/components/library/warmup-checks-list";
import type { PropuestasParaBloque } from "@/lib/library/warmup-proposal-for-block";
import type { PiezaDeCalentamiento } from "@/lib/ai/swim/warmup-piece-source";

/* -------------------------------------------------------------------------- */
/* Las actions, mockeadas (la frontera de red y nada más)                      */
/* -------------------------------------------------------------------------- */

const proposeWarmupsForBlock = vi.fn();
const entenderCalentamientoDePieza = vi.fn();
const modificarCalentamientoDePieza = vi.fn();
const saveWarmupsToLibrary = vi.fn();

vi.mock("@/app/(app)/library/warmup-proposal-actions", () => ({
  proposeWarmupsForBlock: (...a: unknown[]) => proposeWarmupsForBlock(...a),
}));
vi.mock("@/app/(app)/library/warmup-agent-actions", () => ({
  entenderCalentamientoDePieza: (...a: unknown[]) => entenderCalentamientoDePieza(...a),
  modificarCalentamientoDePieza: (...a: unknown[]) => modificarCalentamientoDePieza(...a),
}));
vi.mock("@/app/(app)/library/warmup-save-actions", () => ({
  saveWarmupsToLibrary: (...a: unknown[]) => saveWarmupsToLibrary(...a),
}));

import { WarmupAgentPanel } from "./warmup-agent-panel";

/* -------------------------------------------------------------------------- */
/* SU calentamiento, con la costura ` · ` que puso la importación              */
/* -------------------------------------------------------------------------- */

const TEXTO_CRUDO =
  '600 Z1 · 8x50/10" 1 Z1 - 1 25M25Z1 · 4x100/15" 5CLPROG · 2x200/20" 100Z1 - 100 prog Z3';

const PIEZA: PiezaDeCalentamiento = {
  id: "11111111-1111-4111-8111-111111111111",
  nombre: "Sábado · escalera con toques",
  pieceKind: "warmup",
  usosHistoricos: 7,
  series: [
    "600 Z1",
    '8x50/10" 1 Z1 - 1 25M25Z1',
    '4x100/15" 5CLPROG',
    '2x200/20" 100Z1 - 100 prog Z3',
  ],
  textoCrudo: TEXTO_CRUDO,
  notaDeProcedencia:
    "El texto de cada una de las 4 serie(s) es suyo, VERBATIM. La FRONTERA entre series la puso la " +
    "importación del histórico, no él: si una cabeza de set quedó separada de su contenido, el corte viene de ahí.",
};

const NOTA_DE_FRONTERA =
  'El bloque posterior arranca con un `100Z1` suelto: puede que la última serie (`2x200/20"`) esté partida por el corte.';

function salidaEntender(notaDeFrontera: string | null): SalidaDelModeloEntender {
  return {
    tramos: [
      {
        textoOriginal: "600 Z1",
        papel: "entrada",
        metros: 600,
        segundos: null,
        zona: "Z1",
        material: [],
        estilos: [],
        focoTecnico: null,
      },
      {
        textoOriginal: '8x50/10" 1 Z1 - 1 25M25Z1',
        papel: "tecnica",
        metros: 400,
        segundos: null,
        zona: "Z1",
        material: [],
        estilos: ["M"],
        focoTecnico: "alternar crol y mariposa",
      },
      {
        textoOriginal: '4x100/15" 5CLPROG',
        papel: "tecnica",
        metros: 400,
        segundos: null,
        zona: null,
        material: [],
        estilos: [],
        focoTecnico: "ciclos progresivos",
      },
      {
        textoOriginal: '2x200/20" 100Z1 - 100 prog Z3',
        papel: "activacion",
        metros: 400,
        segundos: null,
        zona: "Z3",
        material: [],
        estilos: [],
        focoTecnico: null,
      },
    ],
    totalMetrosDeclarado: 1800,
    esEscaleraDeLongitud: false,
    focoTecnicoDominante: "ciclos y variedad de estilos",
    notaDeFrontera,
    lecturaGlobal:
      "Entrada larga, dos bloques de técnica y una activación progresiva que remata en Z3.",
  };
}

/** `supabase` no se toca cuando se inyecta `generate`: la llamada nunca ocurre. */
const SIN_SUPABASE = {} as never;

const PARAMS_LECTURA = {
  textoCrudo: TEXTO_CRUDO,
  mainZone: "Z4",
  poolLengthM: 25 as const,
  levelN: 5,
};

// El motor REAL produce estos fixtures. Solo la salida del modelo es mock.
const LECTURA_CON_FRONTERA = await entenderCalentamiento(SIN_SUPABASE, PARAMS_LECTURA, {
  generate: async () => salidaEntender(NOTA_DE_FRONTERA),
});
const LECTURA_SIN_FRONTERA = await entenderCalentamiento(SIN_SUPABASE, PARAMS_LECTURA, {
  generate: async () => salidaEntender(null),
});

/* ── Una modificación ACEPTABLE: «menos tiempo» que de verdad quita ────────── */

const SALIDA_RECORTE: SalidaDelModeloModificar = {
  tramos: [
    {
      texto: "600 Z1",
      papel: "entrada",
      metros: 600,
      zona: "Z1",
      procedeDe: "600 Z1",
      cambio: "conservado",
    },
    {
      texto: '4x100/15" 5CLPROG',
      papel: "tecnica",
      metros: 400,
      zona: null,
      procedeDe: '4x100/15" 5CLPROG',
      cambio: "conservado",
    },
    {
      texto: '2x200/20" 100Z1 - 100 prog Z3',
      papel: "activacion",
      metros: 400,
      zona: "Z3",
      procedeDe: '2x200/20" 100Z1 - 100 prog Z3',
      cambio: "conservado",
    },
  ],
  resumenDelCambio: "Fuera el bloque de 8x50 de técnica: 400 m menos y la forma intacta.",
  loQueNoHeTocado: "La entrada de 600 y la activación progresiva se quedan literales.",
};

/** Y una que rompe el PISO de 400 m — regla INNEGOCIABLE. */
const SALIDA_DEMASIADO_CORTA: SalidaDelModeloModificar = {
  tramos: [
    {
      texto: "200 Z1",
      papel: "entrada",
      metros: 200,
      zona: "Z1",
      procedeDe: "600 Z1",
      cambio: "modificado",
    },
  ],
  resumenDelCambio: "Recorte agresivo a una sola entrada de 200.",
  loQueNoHeTocado: "Nada más se conserva.",
};

const PARAMS_MODIFICAR = {
  textoCrudo: TEXTO_CRUDO,
  lectura: LECTURA_SIN_FRONTERA.lectura,
  mainZone: "Z4",
  mainAmount: 3200,
  levelN: 5,
  poolLengthM: 25 as const,
};

const MOD_ACEPTADA = await modificarCalentamiento(
  SIN_SUPABASE,
  { ...PARAMS_MODIFICAR, instruccion: { clave: "menos_tiempo" } },
  { generate: async () => SALIDA_RECORTE },
);
const MOD_RECHAZADA = await modificarCalentamiento(
  SIN_SUPABASE,
  { ...PARAMS_MODIFICAR, instruccion: { clave: "menos_tiempo" } },
  { generate: async () => SALIDA_DEMASIADO_CORTA },
);

/* ── Propuestas: las comprobaciones salen de `comprobarCalentamiento` ──────── */

const NOTA_BANDA = "Su banda absoluta 1.300-2.100 m, objetivo 1.600 m.";

const CHECKS_BUENA = comprobarCalentamiento({
  disciplineCode: "natacion",
  measure: "meters",
  mainZone: "Z4",
  series: [
    { texto: "600 Z1", papel: "entrada", zona: "Z1", cantidad: 600 },
    { texto: '8x50/10" 1 Z1 - 1 25M25Z1', papel: "tecnica", zona: "Z1", cantidad: 400 },
    { texto: '4x100/15" 100Z1 - 100 prog Z3', papel: "activacion", zona: "Z3", cantidad: 400 },
  ],
  totalCantidad: 1400,
  objetivo: 1600,
  banda: { min: 1300, max: 2100 },
  notaDeBanda: NOTA_BANDA,
});

const CHECKS_MALA = comprobarCalentamiento({
  disciplineCode: "natacion",
  measure: "meters",
  mainZone: "Z4",
  series: [{ texto: "250 Z1", papel: "entrada", zona: "Z1", cantidad: 250 }],
  totalCantidad: 250,
  objetivo: 1600,
  banda: { min: 1300, max: 2100 },
  notaDeBanda: NOTA_BANDA,
});

const PROCEDENCIA_DEL_TAMANO =
  "El tamaño (1600 m) sale de SU banda absoluta (1300-2100, objetivo 1600). El ratio 0,40 está en disputa con el ~0,86 de sus datos.";

function propuestas(): PropuestasParaBloque {
  return {
    status: "ok",
    blockId: 42,
    disciplineCode: "natacion",
    measure: "meters",
    mainZone: "Z4",
    mainAmount: 3200,
    objetivo: 1600,
    banda: { min: 1300, max: 2100 },
    propuestas: [
      {
        id: "p-buena",
        etiqueta: "Técnica + progresivos",
        texto: '600 Z1 + 8x50/10" 1 Z1 - 1 25M25Z1 + 4x100/15" 100Z1 - 100 prog Z3',
        cantidad: 1400,
        rationale: "Entrada larga, toques de estilo y un remate progresivo hasta Z3.",
        comprobaciones: CHECKS_BUENA.comprobaciones,
        warnings: CHECKS_BUENA.avisos,
      },
      {
        id: "p-mala",
        etiqueta: "Entrada corta",
        texto: "250 Z1",
        cantidad: 250,
        rationale: "Versión mínima para días con prisa.",
        comprobaciones: CHECKS_MALA.comprobaciones,
        warnings: CHECKS_MALA.avisos,
      },
    ],
    warnings: [PROCEDENCIA_DEL_TAMANO],
  };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function deshabilitado(el: Element): boolean {
  return el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true";
}

const PROPS_NATACION = {
  blockId: 42,
  disciplineCode: "natacion",
  mainZone: "Z4",
  mainAmount: 3200,
  levelN: 5,
} as const;

function pulsar(nombre: RegExp) {
  fireEvent.click(screen.getByRole("button", { name: nombre }));
}

beforeEach(() => {
  proposeWarmupsForBlock.mockReset();
  entenderCalentamientoDePieza.mockReset();
  modificarCalentamientoDePieza.mockReset();
  saveWarmupsToLibrary.mockReset();
  saveWarmupsToLibrary.mockResolvedValue({
    ok: true,
    data: { saved: [{ session_id: "s1", name: "x" }], attached_session_id: null, attached_block_id: null },
  });
});

/* ========================================================================== */
/* Los fixtures tienen que poder fallar                                       */
/* ========================================================================== */

describe("los fixtures salen del motor y dicen lo que creemos", () => {
  it("la propuesta buena pasa la doctrina y la corta la rompe", () => {
    // Si esto deja de ser verdad, el resto de pruebas estaría comprobando otra
    // cosa sin enterarse: el guard va primero.
    expect(hayRechazadas(CHECKS_BUENA.comprobaciones)).toBe(false);
    expect(hayRechazadas(CHECKS_MALA.comprobaciones)).toBe(true);
  });

  it("la modificación corta la RECHAZA el motor, y la otra no", () => {
    expect(MOD_RECHAZADA.estado).toBe("rechazada");
    expect(MOD_ACEPTADA.estado).not.toBe("rechazada");
    // Y el piso lo ha roto la MODIFICACIÓN, no venía roto de su pieza.
    expect(MOD_RECHAZADA.durasIntroducidas.length).toBeGreaterThan(0);
  });
});

/* ========================================================================== */
/* PROPONER                                                                    */
/* ========================================================================== */

describe("WarmupAgentPanel · proponer", () => {
  it("pinta cada candidata con SU texto y SUS comprobaciones", async () => {
    proposeWarmupsForBlock.mockResolvedValue({ ok: true, data: propuestas() });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);

    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByText("Técnica + progresivos")).toBeTruthy());
    expect(screen.getByText(/600 Z1 \+ 8x50/)).toBeTruthy();
    expect(screen.getByText("Entrada corta")).toBeTruthy();

    // Las comprobaciones se PINTAN, con su título y su detalle (que lleva el
    // número medido). Una por candidata, no un resumen.
    for (const c of CHECKS_BUENA.comprobaciones) {
      expect(screen.getAllByText(c.titulo).length).toBeGreaterThan(0);
    }
    // Y el veredicto viaja en el DOM, no solo en el color.
    expect(document.querySelectorAll('[data-veredicto="rechazada"]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-veredicto="ok"]').length).toBeGreaterThan(0);
  });

  it("enseña la banda CON su procedencia, que es el aviso que la explica", async () => {
    proposeWarmupsForBlock.mockResolvedValue({ ok: true, data: propuestas() });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    // La banda, en la cabecera. El guion largo solo aparece ahí, así que este
    // selector señala la cabecera y no el detalle de una comprobación.
    await waitFor(() => expect(screen.getByText(/1300 m–2100 m/)).toBeTruthy());
    expect(screen.getAllByText(/objetivo/).length).toBeGreaterThan(0);
    // La procedencia del número: sin esto, 1.600 m parece una decisión suya.
    expect(screen.getByText(new RegExp("sale de SU banda absoluta"))).toBeTruthy();
  });

  it("una candidata con regla INNEGOCIABLE rota NO se puede guardar", async () => {
    proposeWarmupsForBlock.mockResolvedValue({ ok: true, data: propuestas() });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByText("Entrada corta")).toBeTruthy());

    const botones = screen.getAllByRole("button", { name: /Guardar en biblioteca/ });
    expect(botones).toHaveLength(2);
    // La buena se puede guardar; la que rompe doctrina, no. Las DOS ramas se ven.
    expect(deshabilitado(botones[0]!)).toBe(false);
    expect(deshabilitado(botones[1]!)).toBe(true);

    // Y se dice POR QUÉ, no se deja un botón gris sin explicación.
    expect(screen.getByText(/Incumple una regla INNEGOCIABLE/)).toBeTruthy();

    fireEvent.click(botones[1]!);
    expect(saveWarmupsToLibrary).not.toHaveBeenCalled();
  });

  it("guardar es un clic EXPLÍCITO y no asocia al bloque por defecto", async () => {
    proposeWarmupsForBlock.mockResolvedValue({ ok: true, data: propuestas() });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByText("Técnica + progresivos")).toBeTruthy());
    // Proponer NO ha escrito nada.
    expect(saveWarmupsToLibrary).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: /Guardar en biblioteca/ })[0]!);

    await waitFor(() => expect(saveWarmupsToLibrary).toHaveBeenCalledTimes(1));
    expect(saveWarmupsToLibrary).toHaveBeenCalledWith({
      discipline_code: "natacion",
      kind: "warmup",
      attach_to_block_id: null, // asociar es OTRA decisión, y va desmarcada
      attach_index: 0,
      proposals: [
        {
          name: "Técnica + progresivos",
          text: '600 Z1 + 8x50/10" 1 Z1 - 1 25M25Z1 + 4x100/15" 100Z1 - 100 prog Z3',
          total_amount: 1400,
          rationale: "Entrada larga, toques de estilo y un remate progresivo hasta Z3.",
        },
      ],
    });
    await waitFor(() => expect(screen.getByText(/Guardada en la biblioteca/)).toBeTruthy());
  });

  it("en bici y carrera TAMBIÉN se guarda, y el total viaja en segundos", async () => {
    proposeWarmupsForBlock.mockResolvedValue({
      ok: true,
      data: {
        ...propuestas(),
        disciplineCode: "ciclismo",
        measure: "seconds",
        propuestas: [
          {
            id: "b1",
            etiqueta: "Rodaje + toques",
            texto: "10' Z1 + 3x1' Z3",
            cantidad: 900,
            rationale: "Progresivo corto.",
            comprobaciones: [],
            warnings: [],
          },
        ],
      } satisfies PropuestasParaBloque,
    });
    render(
      <WarmupAgentPanel {...PROPS_NATACION} disciplineCode="ciclismo" warmupSessionId={null} />,
    );
    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByText("Rodaje + toques")).toBeTruthy());
    const boton = screen.getByRole("button", { name: /Guardar en biblioteca/ });
    // Hasta el 2026-08-16 esto era un CALLEJÓN: se podía proponer en bici y
    // carrera y no había forma de quedárselo. Ahora se guarda.
    expect(deshabilitado(boton)).toBe(false);

    fireEvent.click(boton);
    await waitFor(() => expect(saveWarmupsToLibrary).toHaveBeenCalledTimes(1));
    const enviado = saveWarmupsToLibrary.mock.calls[0]![0] as {
      discipline_code: string;
      proposals: Array<{ total_amount?: number }>;
    };
    expect(enviado.discipline_code).toBe("ciclismo");
    // 900 SEGUNDOS, no 900 metros: la action escribe en `duration_seconds`.
    expect(enviado.proposals[0]!.total_amount).toBe(900);
    // Y la cantidad se enseña en la unidad de la disciplina, no en metros.
    expect(screen.getByText("15'")).toBeTruthy();
  });

  it("el COSTE real se enseña, no un «no lo devuelve la action»", async () => {
    proposeWarmupsForBlock.mockResolvedValue({
      ok: true,
      data: {
        ...propuestas(),
        // Lo que devuelve la cadena desde el 2026-08-16: la tanda entera.
        coste: {
          costUsd: 0.0324,
          promptTokens: 3368,
          completionTokens: 2142,
          llamadas: 2,
          sinRegistrar: 0,
          modelos: ["openai/gpt-5.6-terra"],
        },
        latenciaMs: 18_000,
      } satisfies PropuestasParaBloque,
    });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByText("Técnica + progresivos")).toBeTruthy());
    // El número, con sus dos llamadas y las DOS latencias distinguidas.
    expect(screen.getByText(/\$0,0324/)).toBeTruthy();
    expect(screen.getByText(/2 llamadas/)).toBeTruthy();
    expect(screen.getByText(/18,0 s el modelo/)).toBeTruthy();
    // Y ya no queda rastro de la disculpa vieja.
    expect(screen.queryByText(/coste no devuelto/)).toBeNull();
  });

  it("un coste que NO se pudo medir se dice; no se pinta como 0", async () => {
    proposeWarmupsForBlock.mockResolvedValue({
      ok: true,
      data: { ...propuestas(), coste: null } satisfies PropuestasParaBloque,
    });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByText("Técnica + progresivos")).toBeTruthy());
    expect(screen.getByText(/coste sin medir/)).toBeTruthy();
    expect(screen.queryByText(/\$0,0000/)).toBeNull();
  });

  it("«faltan metros» es una PREGUNTA, no una lista vacía", async () => {
    proposeWarmupsForBlock.mockResolvedValue({
      ok: true,
      data: {
        ...propuestas(),
        status: "faltan_metros",
        propuestas: [],
        question: "¿De cuántos metros quieres el calentamiento?",
      } satisfies PropuestasParaBloque,
    });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    await waitFor(() =>
      expect(screen.getByText("Falta un dato antes de poder proponer")).toBeTruthy(),
    );
    expect(screen.getByText(/¿De cuántos metros/)).toBeTruthy();
  });

  it("un fallo de la action se enseña como fallo, NUNCA como «no hay datos»", async () => {
    proposeWarmupsForBlock.mockResolvedValue({
      ok: false,
      error: "No se han podido generar las propuestas: la consulta falló.",
    });
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={null} />);
    pulsar(/Proponer calentamientos/);

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText(/la consulta falló/)).toBeTruthy();
    expect(screen.queryByText(/No hay/)).toBeNull();
  });
});

/* ========================================================================== */
/* ENTENDER                                                                    */
/* ========================================================================== */

describe("WarmupAgentPanel · entender", () => {
  function montar() {
    render(
      <WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={PIEZA.id} warmupNombre={PIEZA.nombre} />,
    );
    pulsar(/Entender esta pieza/);
  }

  it("la NOTA DE FRONTERA se ve, y bien visible", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_CON_FRONTERA,
    });
    montar();

    await waitFor(() =>
      expect(
        screen.getByText("Sospecha de corte: el trozo puede partir una serie por la mitad"),
      ).toBeTruthy(),
    );
    expect(screen.getByText(NOTA_DE_FRONTERA)).toBeTruthy();
    // Y con ella, la salvedad de que la frontera la puso la importación.
    expect(screen.getByText(/La FRONTERA entre series la puso la importación/)).toBeTruthy();
  });

  it("sin sospecha de corte el aviso NO aparece (la condición puede ser falsa)", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
    });
    montar();

    await waitFor(() => expect(screen.getByText(/Entrada larga, dos bloques/)).toBeTruthy());
    expect(
      screen.queryByText("Sospecha de corte: el trozo puede partir una serie por la mitad"),
    ).toBeNull();
  });

  it("pinta los tramos VERBATIM con su papel y su material", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_CON_FRONTERA,
    });
    montar();

    await waitFor(() => expect(screen.getByText('8x50/10" 1 Z1 - 1 25M25Z1')).toBeTruthy());
    // Su texto tal cual, sin "corregir" ni normalizar.
    for (const t of LECTURA_CON_FRONTERA.lectura.tramos) {
      expect(screen.getByText(t.textoOriginal)).toBeTruthy();
    }
    expect(screen.getAllByText("tecnica").length).toBe(2);
    expect(screen.getByText(/alternar crol y mariposa/)).toBeTruthy();
  });

  it("enseña el contraste de metros por las TRES vías, sin elegir ganador", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_CON_FRONTERA,
    });
    montar();

    await waitFor(() =>
      expect(screen.getByText(/ninguna es la verdad/)).toBeTruthy(),
    );
    expect(screen.getByText("agente (suma de tramos)")).toBeTruthy();
    expect(screen.getByText("parser")).toBeTruthy();
    expect(screen.getByText("regex de respaldo")).toBeTruthy();
    // La suma real que calculó el motor, no un número inventado aquí.
    const suma = LECTURA_CON_FRONTERA.contraste.metrosDelAgente;
    expect(screen.getAllByText(`${suma} m`).length).toBeGreaterThan(0);
  });

  it("pinta las comprobaciones de la lectura", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_CON_FRONTERA,
    });
    montar();

    await waitFor(() =>
      expect(screen.getByText("La lectura, comprobada contra su texto")).toBeTruthy(),
    );
    for (const c of LECTURA_CON_FRONTERA.comprobaciones) {
      expect(screen.getAllByText(c.titulo).length).toBeGreaterThan(0);
    }
  });

  it("un fallo del agente se dice, no se disfraza de pieza vacía", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: false,
      error: "La consulta de la pieza falló: permission denied.",
    });
    montar();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText(/permission denied/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

/* ========================================================================== */
/* MODIFICAR                                                                   */
/* ========================================================================== */

describe("WarmupAgentPanel · modificar", () => {
  function montar() {
    render(<WarmupAgentPanel {...PROPS_NATACION} warmupSessionId={PIEZA.id} />);
    fireEvent.click(screen.getByRole("tab", { name: "Modificar" }));
  }

  it("el DIFF por tramos se ve: antes, después y qué pasó con cada uno", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
      modificacion: MOD_ACEPTADA,
    });
    montar();
    pulsar(/^Modificar$/);

    await waitFor(() => expect(screen.getByText(/Fuera el bloque de 8x50/)).toBeTruthy());

    // El tramo que se QUITÓ tiene que verse como quitado: es el corazón del
    // «menos tiempo», y el diff lo mide el motor comparando textos.
    const quitados = MOD_ACEPTADA.diff.filter((f) => f.cambio === "quitado");
    expect(quitados.length).toBeGreaterThan(0);
    expect(screen.getAllByText("quitado").length).toBe(quitados.length);
    expect(screen.getAllByText("conservado").length).toBe(
      MOD_ACEPTADA.diff.filter((f) => f.cambio === "conservado").length,
    );
    expect(screen.getByText(quitados[0]!.antes!)).toBeTruthy();
  });

  it("la verificación llega con sus DOS números, no con un «cumple»", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
      modificacion: MOD_ACEPTADA,
    });
    montar();
    pulsar(/^Modificar$/);

    await waitFor(() => expect(screen.getByText("cumplida")).toBeTruthy());
    expect(screen.getByText(MOD_ACEPTADA.verificacion.detalle)).toBeTruthy();
    expect(
      screen.getByText(
        `antes ${MOD_ACEPTADA.verificacion.medidaAntes} · después ${MOD_ACEPTADA.verificacion.medidaDespues}`,
      ),
    ).toBeTruthy();
    // El total antes → después, que es lo que el entrenador mira primero.
    expect(
      screen.getAllByText(new RegExp(`${MOD_ACEPTADA.totalAntes} m`)).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText(new RegExp(`${MOD_ACEPTADA.totalDespues} m`)).length,
    ).toBeGreaterThan(0);
  });

  it("separa lo que YA venía roto de lo que ha roto la modificación", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
      modificacion: MOD_RECHAZADA,
    });
    montar();
    pulsar(/^Modificar$/);

    await waitFor(() => expect(screen.getByText("Ya venía rota de su pieza")).toBeTruthy());
    expect(screen.getByText("La ha roto la modificación")).toBeTruthy();
    expect(screen.getByText(MOD_RECHAZADA.durasIntroducidas.join(" · "))).toBeTruthy();
    // El motivo del rechazo, entero.
    expect(screen.getByText(MOD_RECHAZADA.motivoRechazo!)).toBeTruthy();
  });

  it("una modificación RECHAZADA no se puede guardar, y lo dice el botón", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
      modificacion: MOD_RECHAZADA,
    });
    montar();
    pulsar(/^Modificar$/);

    await waitFor(() => expect(screen.getByText("Rechazada")).toBeTruthy());
    const boton = screen.getByRole("button", { name: /No se puede guardar: hay reglas rotas/ });
    expect(deshabilitado(boton)).toBe(true);
    fireEvent.click(boton);
    expect(saveWarmupsToLibrary).not.toHaveBeenCalled();
  });

  it("una modificación con solo avisos SÍ se puede guardar", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
      modificacion: MOD_ACEPTADA,
    });
    montar();
    pulsar(/^Modificar$/);

    await waitFor(() => expect(screen.getByText(/Fuera el bloque de 8x50/)).toBeTruthy());
    const boton = screen.getByRole("button", { name: /Guardar en biblioteca/ });
    expect(deshabilitado(boton)).toBe(false);

    fireEvent.click(boton);
    await waitFor(() => expect(saveWarmupsToLibrary).toHaveBeenCalledTimes(1));
    expect(saveWarmupsToLibrary.mock.calls[0]![0]).toMatchObject({
      discipline_code: "natacion",
      kind: "warmup",
      attach_to_block_id: null,
      proposals: [{ text: MOD_ACEPTADA.textoDespues, total_amount: MOD_ACEPTADA.totalDespues }],
    });
  });

  it("«cambiar el foco» no deja disparar sin decir a qué foco", async () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: /Cambiar el foco técnico/ }));

    const disparar = screen.getByRole("button", { name: /^Modificar$/ });
    expect(deshabilitado(disparar)).toBe(true);
    fireEvent.click(disparar);
    expect(modificarCalentamientoDePieza).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Foco técnico nuevo"), {
      target: { value: "posiciones de mano" },
    });
    expect(deshabilitado(screen.getByRole("button", { name: /^Modificar$/ }))).toBe(false);
  });

  it("manda la instrucción y su argumento a la action, una sola vez", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "natacion",
      pieza: PIEZA,
      lectura: LECTURA_SIN_FRONTERA,
      modificacion: MOD_ACEPTADA,
    });
    montar();
    fireEvent.click(screen.getByRole("button", { name: /Sin poyete/ }));
    pulsar(/^Modificar$/);

    await waitFor(() => expect(modificarCalentamientoDePieza).toHaveBeenCalledTimes(1));
    expect(modificarCalentamientoDePieza).toHaveBeenCalledWith({
      piece_id: PIEZA.id,
      // La disciplina viaja SIEMPRE: es la que decide qué motor atiende y en
      // qué unidad se mide `main_amount`.
      discipline_code: "natacion",
      main_zone: "Z4",
      main_amount: 3200,
      level_n: 5,
      pool_length_m: 25,
      instruccion: "sin_poyete",
      argumento: null,
    });
  });

  it("un fallo del modelo se enseña como fallo", async () => {
    modificarCalentamientoDePieza.mockResolvedValue({
      ok: false,
      error: "No se ha podido modificar el calentamiento: timeout del modelo.",
    });
    montar();
    pulsar(/^Modificar$/);

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText(/timeout del modelo/)).toBeTruthy();
  });
});

/* ========================================================================== */
/* BICI Y CARRERA — los tres verbos, en SEGUNDOS                              */
/* ========================================================================== */

describe("WarmupAgentPanel · bici y carrera ya tienen agente", () => {
  const PROPS_BICI = {
    blockId: 77,
    disciplineCode: "ciclismo",
    mainZone: "Z4",
    /** SEGUNDOS: un principal de 60'. */
    mainAmount: 3600,
    levelN: 5,
    warmupSessionId: "22222222-2222-4222-8222-222222222222",
    warmupNombre: "Rampa 15'",
  } as const;

  /** Lectura tal y como la devuelve `entenderCalentamientoBikeRun`. */
  const LECTURA_BICI = {
    disciplineCode: "ciclismo" as const,
    lectura: {
      tramos: [
        {
          textoOriginal: "10'Z1",
          papel: "entrada" as const,
          segundos: 600,
          zona: "Z1",
          matizDeTerreno: null,
        },
        {
          textoOriginal: "4x1'Z5 r=1'",
          papel: "aproximacion" as const,
          segundos: 480,
          zona: "Z5",
          matizDeTerreno: "en llano",
        },
      ],
      totalSegundosDeclarado: 1080,
      nAproximaciones: 1,
      esProgresionDeZona: true,
      notaDeFrontera: null,
      lecturaGlobal: "Rodaje y cuatro toques a la zona del principal.",
    },
    comprobaciones: [
      {
        id: "verbatim",
        estado: "ok" as const,
        titulo: "Tramos VERBATIM",
        detalle: "Los dos tramos son suyos, letra por letra.",
      },
    ],
    contraste: {
      segundosDelAgente: 1080,
      segundosDeclaradosPorElAgente: 1080,
      segundosDelParser: 360,
      segundosDeLaRegex: 1080,
      parserPudoLeer: true,
      // La avería silenciosa del « - » en bici/carrera.
      parserSoloParcial: true,
      discrepancias: [],
    },
    avisos: [],
    coste: null,
    latenciaMs: 8000,
  };

  beforeEach(() => {
    entenderCalentamientoDePieza.mockReset();
    modificarCalentamientoDePieza.mockReset();
  });

  it("«Entender» ya NO dice «solo natación»: lee la pieza de bici", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "ciclismo",
      pieza: { ...PIEZA, id: PROPS_BICI.warmupSessionId },
      lectura: LECTURA_BICI,
    });
    render(<WarmupAgentPanel {...PROPS_BICI} />);
    pulsar(/Entender esta pieza/);

    await waitFor(() => expect(screen.getByText("10'Z1")).toBeTruthy());
    // La medida es de TIEMPO: 600 s se leen como 10', nunca como «600 m».
    expect(screen.getByText("10'")).toBeTruthy();
    expect(screen.queryByText(/600 m/)).toBeNull();
    // El matiz de terreno (que en natación no existe) se pinta.
    expect(screen.getByText(/en llano/)).toBeTruthy();
    // Y la disciplina viaja a la action.
    expect(entenderCalentamientoDePieza.mock.calls[0]![0]).toMatchObject({
      discipline_code: "ciclismo",
      main_amount: 3600,
    });
  });

  it("avisa de que el parser leyó SOLO PARTE y aun así dio un total", async () => {
    entenderCalentamientoDePieza.mockResolvedValue({
      ok: true,
      disciplina: "ciclismo",
      pieza: { ...PIEZA, id: PROPS_BICI.warmupSessionId },
      lectura: LECTURA_BICI,
    });
    render(<WarmupAgentPanel {...PROPS_BICI} />);
    pulsar(/Entender esta pieza/);

    // Es peor que no leer: el número existe y está corto. Si esto no se dice,
    // el contraste a tres bandas parece una discrepancia menor. El aviso se
    // acortó (2026-08-17) a lo que él tiene que HACER: contarlo a mano.
    await waitFor(() =>
      expect(screen.getByText("Este total se deja fuera parte de la pieza: cuéntalo a mano.")).toBeTruthy(),
    );
  });

  it("en una disciplina sin motor se dice, en vez de ofrecer botones que fallarían", async () => {
    render(<WarmupAgentPanel {...PROPS_BICI} disciplineCode="triatlon" />);
    fireEvent.click(screen.getByRole("tab", { name: "Entender" }));
    expect(screen.getByText(/No hay agente para «triatlon»/)).toBeTruthy();
    expect(entenderCalentamientoDePieza).not.toHaveBeenCalled();
  });
});
