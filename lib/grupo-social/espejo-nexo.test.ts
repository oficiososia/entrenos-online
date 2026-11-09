// @vitest-environment node
/**
 * Los espejos con Nexo no divergen: `insignias.ts`, `parametros.ts` y `logros.ts` son los
 * mismos (salvo la línea 1, la cabecera ESPEJO) que los de `entrenos-atleta`.
 * El cron de aquí otorga con estas copias; si se separan, otorgaría con otras
 * reglas que las que Nexo enseña. Sin el repo hermano al lado (CI), no se ejecuta.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const NEXO = path.resolve(__dirname, "../../../entrenos-atleta/lib/grupo-social");
const sinCabecera = (f: string) => readFileSync(f, "utf8").replace(/\r\n/g, "\n").split("\n").slice(1).join("\n");

describe.skipIf(!existsSync(NEXO))("espejo con Nexo", () => {
  it.each(["insignias.ts", "parametros.ts", "logros.ts", "metas-mes.ts", "insignias-metas.test.ts", "metas-mes-historial.test.ts"])("%s es idéntico al de Nexo", (f) => {
    expect(sinCabecera(path.resolve(__dirname, f))).toBe(sinCabecera(path.join(NEXO, f)));
  });
});
