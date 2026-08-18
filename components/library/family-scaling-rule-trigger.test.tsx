/**
 * TRES CONTROLES QUE ERAN UNO — y el botón que ya se sabía que no podía
 * funcionar.
 *
 * La cabecera de la ficha del bloque tenía «Adaptar a todos los niveles», el
 * rótulo «Sin regla — propagación bloqueada» y «Editar escalado de la familia»,
 * en ese orden. Lo que se prueba aquí es la decisión que los funde: cuál es LA
 * acción que toca en cada estado, y que nunca se ofrece adaptar cuando ya consta
 * que no escribiría nada (`propagateFamily` aborta sin regla — pasa en 30 de sus
 * 44 familias).
 */

import { describe, it, expect } from "vitest";

import { accionQueToca, estadoDelEscalado } from "./family-scaling-rule-trigger";
import type { ProgressionRules } from "@/lib/library/block-resolver";

/** Una regla cualquiera: lo que importa aquí es que NO sea null. */
const REGLA = { version: 1 } as unknown as ProgressionRules;

describe("El estado de la regla de escalado", () => {
  it("sin regla es «sin_regla», con propuesta sin aceptar es «pendiente»", () => {
    expect(estadoDelEscalado(null, false)).toBe("sin_regla");
    expect(estadoDelEscalado(null, true)).toBe("sin_regla");
    expect(estadoDelEscalado(REGLA, true)).toBe("pendiente");
    expect(estadoDelEscalado(REGLA, false)).toBe("calibrada");
  });
});

describe("La acción que toca AHORA, y solo una", () => {
  it("sin regla, lo que toca es calibrarla — NUNCA adaptar", () => {
    // Era el defecto exacto: el rótulo decía «propagación bloqueada» y el botón
    // de adaptar seguía ahí, para contestar «calíbralo primero en el botón de
    // al lado» después de esperar.
    expect(accionQueToca("sin_regla", true)).toBe("calibrar");
  });

  it("con una propuesta de la IA sin aceptar, lo que toca es revisarla", () => {
    expect(accionQueToca("pendiente", true)).toBe("revisar");
  });

  it("con la regla lista, lo que toca es adaptar", () => {
    expect(accionQueToca("calibrada", true)).toBe("adaptar");
  });

  it("una familia del catálogo compartido sin regla no tiene salida: se dice, no se pinta un botón", () => {
    // Ni se puede adaptar (no hay regla) ni calibrar (la familia no es suya).
    expect(accionQueToca("sin_regla", false)).toBe("sin_salida");
    expect(accionQueToca("pendiente", false)).toBe("sin_salida");
  });

  it("una familia del catálogo CON regla sí se puede adaptar aunque no se edite", () => {
    expect(accionQueToca("calibrada", false)).toBe("adaptar");
  });

  it("sin fila de familia el estado es desconocido, y se ofrece adaptar", () => {
    // La propagación todavía puede resolverla o crearla: suponer que va a
    // fallar sería inventarse un estado que no consta.
    expect(accionQueToca(null, true)).toBe("adaptar");
    expect(accionQueToca(null, false)).toBe("adaptar");
  });
});
