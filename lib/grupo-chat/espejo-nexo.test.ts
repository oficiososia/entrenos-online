// @vitest-environment node
/**
 * Los espejos del chat del grupo con Nexo no divergen: el contrato, la agenda,
 * la validación, las lecturas y las escrituras son los mismos (salvo la línea
 * 1, la cabecera ORIGINAL/ESPEJO) que los de `entrenos-atleta/lib/grupo-chat/`;
 * sus tests y su fixture, idénticos; y la suscripción en vivo
 * (`use-tabla-en-vivo.ts`), la misma en las dos apps. Sin el repo hermano al
 * lado (CI), no se ejecuta.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const NEXO = path.resolve(__dirname, "../../../entrenos-atleta");
const leer = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const sinCabecera = (f: string) => leer(f).split("\n").slice(1).join("\n");

describe.skipIf(!existsSync(path.join(NEXO, "lib/grupo-chat")))("espejo del chat del grupo con Nexo", () => {
  it.each(["contrato.ts", "agenda.ts", "validar.ts", "lecturas.ts", "escrituras.ts"])("%s es idéntico al de Nexo", (f) => {
    expect(sinCabecera(path.resolve(__dirname, f))).toBe(sinCabecera(path.join(NEXO, "lib/grupo-chat", f)));
  });
  it.each(["agenda.test.ts", "escrituras.test.ts", "__fixtures__/cita.ts"])("%s es idéntico al de Nexo", (f) => {
    expect(leer(path.resolve(__dirname, f))).toBe(leer(path.join(NEXO, "lib/grupo-chat", f)));
  });
  it("la suscripción en vivo es la misma", () => {
    expect(leer(path.resolve(__dirname, "../../components/messages/use-tabla-en-vivo.ts"))).toBe(
      leer(path.join(NEXO, "components/coach-chat/use-tabla-en-vivo.ts")),
    );
  });
});
