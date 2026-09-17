import { describe, it, expect } from "vitest";

import {
  avisoDeCierre,
  cerrarTurno,
  coletillaDeToolCortada,
  estaViva,
  estadoAlRehidratar,
  estadoDeCierreDeTool,
  hayAlgoQueLeer,
  motivoAlCerrarElStream,
  type ParteCerrable,
} from "./cierre-del-turno";

/**
 * EL CASO QUE MOTIVÓ TODO ESTO, reconstruido como doble.
 *
 * Es literalmente lo que el coach tenía en pantalla el 2026-08-27: una tool
 * anunciada (`tool-input-available`) que nunca recibió su salida porque el
 * stream cerró a medias. La IA está sin crédito, así que reproducirlo de
 * verdad es imposible — pero la forma del estado es exactamente esta, y es lo
 * único que el cliente ve.
 */
const TURNO_DEL_27_AGO: ParteCerrable[] = [
  { type: "tool", state: "input-available" },
];

/** Un turno que sí llegó a escribir algo antes de cortarse. */
const TURNO_A_MEDIAS: ParteCerrable[] = [
  { type: "text", state: "streaming", text: "Te propongo una columna más" },
  { type: "tool", state: "input-streaming" },
];

/** Un turno normal, terminado entero. */
const TURNO_COMPLETO: ParteCerrable[] = [
  { type: "text", state: "done", text: "Aquí la tienes." },
  { type: "tool", state: "output-available" },
];

describe("estaViva", () => {
  it("una tool anunciada o a medio anunciar sigue viva", () => {
    expect(estaViva("input-streaming")).toBe(true);
    expect(estaViva("input-available")).toBe(true);
  });

  it("un texto a medio llegar sigue vivo", () => {
    expect(estaViva("streaming")).toBe(true);
  });

  it("lo resuelto no está vivo", () => {
    expect(estaViva("output-available")).toBe(false);
    expect(estaViva("output-error")).toBe(false);
    expect(estaViva("done")).toBe(false);
    expect(estaViva(undefined)).toBe(false);
  });

  it("los estados nuevos son terminales: no vuelven a girar", () => {
    expect(estaViva("sin-respuesta")).toBe(false);
    expect(estaViva("cancelada")).toBe(false);
  });
});

describe("cerrarTurno — el chip no puede ser eterno", () => {
  it("el stream cierra sin `tool-output-available` y la tool DEJA de girar", () => {
    const { estadosNuevos } = cerrarTurno(TURNO_DEL_27_AGO, "cortado");
    expect(estadosNuevos.get(0)).toBe("sin-respuesta");
  });

  it("ninguna parte queda viva después de cerrar, sea cual sea el motivo", () => {
    for (const motivo of ["cortado", "cancelado", "error"] as const) {
      const { estadosNuevos } = cerrarTurno(TURNO_A_MEDIAS, motivo);
      const finales = TURNO_A_MEDIAS.map(
        (p, i) => estadosNuevos.get(i) ?? p.state,
      );
      expect(finales.some((s) => estaViva(s))).toBe(false);
    }
  });

  it("un turno completo no se toca ni avisa de nada", () => {
    const { estadosNuevos, aviso } = cerrarTurno(TURNO_COMPLETO, null);
    expect(estadosNuevos.size).toBe(0);
    expect(aviso).toBeNull();
  });

  it("no pisa las tools que SÍ respondieron", () => {
    const partes: ParteCerrable[] = [
      { type: "tool", state: "output-available" },
      { type: "tool", state: "output-error" },
      { type: "tool", state: "input-available" },
    ];
    const { estadosNuevos } = cerrarTurno(partes, "cortado");
    expect(estadosNuevos.has(0)).toBe(false);
    expect(estadosNuevos.has(1)).toBe(false);
    expect(estadosNuevos.get(2)).toBe("sin-respuesta");
  });

  it("un texto a medio llegar se da por cerrado, no por perdido", () => {
    const { estadosNuevos } = cerrarTurno(TURNO_A_MEDIAS, "cortado");
    expect(estadosNuevos.get(0)).toBe("done");
  });
});

describe("cerrarTurno — «Detener» deja marca", () => {
  it("parar a mano y colgarse son estados DISTINTOS", () => {
    const parado = cerrarTurno(TURNO_DEL_27_AGO, "cancelado");
    const colgado = cerrarTurno(TURNO_DEL_27_AGO, "cortado");
    expect(parado.estadosNuevos.get(0)).toBe("cancelada");
    expect(colgado.estadosNuevos.get(0)).toBe("sin-respuesta");
    expect(parado.estadosNuevos.get(0)).not.toBe(colgado.estadosNuevos.get(0));
  });

  it("y se leen distinto, que es el punto", () => {
    expect(coletillaDeToolCortada("cancelada")).not.toBe(
      coletillaDeToolCortada("sin-respuesta"),
    );
    expect(avisoDeCierre("cancelado", { habiaAlgoQueLeer: false })).not.toBe(
      avisoDeCierre("cortado", { habiaAlgoQueLeer: false }),
    );
  });

  it("el aviso de cancelado es el MISMO texto que emite el servidor", () => {
    // `avisoDeCorte("cancelado")` en `lib/ai/chat-presupuesto.ts`. Si alguien
    // cambia uno y no el otro, el coach lee dos cosas distintas para el mismo
    // hecho según quién llegue antes.
    expect(avisoDeCierre("cancelado", { habiaAlgoQueLeer: true })).toBe(
      "Has parado la respuesta. Lo que había llegado se queda aquí.",
    );
  });

  it("cancelar también avisa cuando no había llegado nada", () => {
    expect(
      cerrarTurno(TURNO_DEL_27_AGO, "cancelado").aviso,
    ).toBeTruthy();
  });
});

describe("cerrarTurno — nunca una burbuja vacía", () => {
  it("un turno de CERO caracteres acaba diciendo qué pasó", () => {
    // El mensaje guardado del 27-ago: 0 caracteres. En pantalla, un hueco mudo.
    const { aviso } = cerrarTurno([], "cortado");
    expect(aviso).toBeTruthy();
    expect(aviso!.length).toBeGreaterThan(0);
  });

  it("el aviso cambia según si había algo que leer", () => {
    expect(avisoDeCierre("cortado", { habiaAlgoQueLeer: true })).not.toBe(
      avisoDeCierre("cortado", { habiaAlgoQueLeer: false })
    );
  });

  it("una tool resuelta ya es algo que leer, aunque no haya texto", () => {
    expect(hayAlgoQueLeer([{ type: "tool", state: "output-available" }])).toBe(true);
  });

  it("una tool colgada NO es algo que leer", () => {
    expect(hayAlgoQueLeer(TURNO_DEL_27_AGO)).toBe(false);
  });

  it("el texto en blanco no cuenta como respuesta", () => {
    expect(hayAlgoQueLeer([{ type: "text", state: "done", text: "   " }])).toBe(false);
  });

  it("todos los avisos tutean al entrenador", () => {
    const textos = [
      avisoDeCierre("cortado", { habiaAlgoQueLeer: true }),
      avisoDeCierre("cortado", { habiaAlgoQueLeer: false }),
      avisoDeCierre("cancelado", { habiaAlgoQueLeer: true }),
      avisoDeCierre("error", { habiaAlgoQueLeer: false }),
    ];
    for (const t of textos) {
      expect(t.length).toBeGreaterThan(0);
      // Nada de "el usuario" / "el entrenador": la pantalla le habla de TÚ.
      expect(t).not.toMatch(/\bel (usuario|entrenador|coach)\b/i);
    }
  });
});

describe("motivoAlCerrarElStream — sin falsos positivos", () => {
  it("un turno sano NO se marca como cortado", () => {
    expect(motivoAlCerrarElStream(TURNO_COMPLETO)).toBeNull();
  });

  it("solo texto, terminado, tampoco", () => {
    expect(
      motivoAlCerrarElStream([{ type: "text", state: "done", text: "Listo." }]),
    ).toBeNull();
  });

  it("una tool que devolvió error es un turno terminado, no cortado", () => {
    expect(
      motivoAlCerrarElStream([
        { type: "text", state: "done", text: "No he podido." },
        { type: "tool", state: "output-error" },
      ]),
    ).toBeNull();
  });

  it("la tool colgada del 27-ago SÍ se caza", () => {
    expect(motivoAlCerrarElStream(TURNO_DEL_27_AGO)).toBe("cortado");
  });

  it("un texto a media frase (sin `text-end`) SÍ se caza", () => {
    expect(
      motivoAlCerrarElStream([
        { type: "text", state: "streaming", text: "Te propongo una col" },
      ]),
    ).toBe("cortado");
  });

  it("la burbuja vacía SÍ se caza", () => {
    expect(motivoAlCerrarElStream([])).toBe("cortado");
  });

  it("no se fía de `finish`: la decisión sale solo del estado de las partes", () => {
    // Mismo turno sano, sin ningún evento de cierre que mirar. Si la regla
    // dependiera de `finish`, esto saldría "cortado" y TODOS los turnos
    // buenos llevarían aviso.
    expect(motivoAlCerrarElStream(TURNO_COMPLETO)).toBeNull();
  });
});

describe("estadoAlRehidratar — el chip eterno sobrevivía a recargar", () => {
  it("una tool guardada a medias NO vuelve a girar al abrir el hilo", () => {
    expect(estadoAlRehidratar("input-available")).toBe("sin-respuesta");
    expect(estadoAlRehidratar("input-streaming")).toBe("sin-respuesta");
  });

  it("lo demás se rehidrata tal cual", () => {
    expect(estadoAlRehidratar("output-error")).toBe("output-error");
    expect(estadoAlRehidratar("output-available")).toBe("output-available");
    expect(estadoAlRehidratar("cancelada")).toBe("cancelada");
  });

  it("sin estado guardado se asume resuelta (comportamiento de antes)", () => {
    expect(estadoAlRehidratar(undefined)).toBe("output-available");
  });
});

describe("estadoDeCierreDeTool", () => {
  it("solo «cancelado» produce «cancelada»", () => {
    expect(estadoDeCierreDeTool("cancelado")).toBe("cancelada");
    expect(estadoDeCierreDeTool("cortado")).toBe("sin-respuesta");
    expect(estadoDeCierreDeTool("error")).toBe("sin-respuesta");
  });
});
