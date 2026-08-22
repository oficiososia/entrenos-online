/**
 * DERIVA DEL CENSO Y DOCTRINA SIN ENCHUFAR — clase `codigo`: gratis, ~7 s cada
 * pasada, no toca la base ni el modelo.
 *
 * ── Reutiliza, no copia ─────────────────────────────────────────────────────
 * El censo de la biblioteca ya está escrito y ya demostró su valor: cazó un
 * commit que dejaba `docs/biblioteca/INVENTARIO.md` viejo. Aquí NO se vuelve a
 * escribir ese barrido — se llama al guion que ya existe y se lee lo que dice:
 *
 *   · `--check` → código de salida 1 si el censo está desfasado. Es el
 *      precedente que funciona; se conserva tal cual.
 *   · `--json`  → el censo crudo, del que salen los huérfanos.
 *
 * Tratarlo como caja negra con un contrato (salida + `--json`) es a propósito:
 * `_inventario-biblioteca.ts` sigue intacto, así que `npm run
 * inventario:biblioteca:check` sigue haciendo exactamente lo que hacía.
 *
 * ── Las dos medidas ─────────────────────────────────────────────────────────
 *  1. **El censo desfasado** — 0 o 1. Es deriva de documentación: alguien tocó
 *     el dominio y no regeneró el censo.
 *  2. **Doctrina suya sin enchufar** — exports sin un solo llamante que una
 *     persona clasificó como `doctrina` en `docs/biblioteca/veredictos.json`.
 *     NO son basura: `tocaZonaDeActivacion` estuvo meses así y hoy está en
 *     producción. Es trabajo pendiente que se le olvida a todo el mundo, y
 *     medirlo es lo único que impide que se pudra.
 *     Se cuenta aparte el **sin clasificar**, que es lo que nadie ha mirado —
 *     visible, no relleno.
 */
import * as fs from "node:fs";
import * as path from "node:path";

import { npx } from "../proceso";
import type { Medida } from "../tipos";

/** Lo que `docs/biblioteca/veredictos.json` guarda por export. */
interface Veredicto {
  clase: "doctrina" | "basura" | "entrada";
  porque: string;
  fecha: string;
}

/**
 * La forma de `--json` del censo. Solo lo que se usa aquí.
 *
 * `esTipo` y `usoInterno` son imprescindibles y no decorativos: sin ellas
 * salen 383 huérfanos donde el propio inventario cuenta 9. Los tipos sin
 * importar y los exports que sí se usan dentro de su fichero son **ruido
 * conocido**; meterlos en la misma cuenta taparía lo único que importa —
 * código que no ejecuta nadie, nunca.
 */
interface ModuloDelCenso {
  modulo: string;
  /** Next arranca este fichero por su cuenta: sus exports son entradas. */
  entradaNext: boolean;
  exports: Array<{
    nombre: string;
    esTipo: boolean;
    usoInterno: boolean;
    llamantes: { app: string[]; test: string[]; script: string[] };
  }>;
}

const GUION = "scripts/eval/_inventario-biblioteca.ts";
const VEREDICTOS = "docs/biblioteca/veredictos.json";

/**
 * Corre el censo en modo `--check`.
 *
 * Devuelve `true` si está al día. Cualquier salida distinta de 0 o 1 se
 * considera un fallo de la MEDICIÓN y se propaga: no poder correr el censo no
 * es que el censo esté bien.
 */
function censoAlDia(raiz: string): boolean {
  const r = npx(["tsx", GUION, "--check"], { cwd: raiz });
  if (r.ok) return true;
  // 1 es la respuesta «desfasado», que es un dato. Cualquier otra cosa es que
  // la MEDICIÓN no se pudo hacer, y eso no es que el censo esté bien.
  if (r.codigo === 1) return false;
  throw new Error(
    `no se pudo correr \`${GUION} --check\` (salida ${r.codigo ?? "?"}): ` +
      `${(r.stderr || r.stdout).trim().slice(0, 400)}`,
  );
}

/** Corre el censo en modo `--json` y devuelve el censo crudo. */
function censo(raiz: string): ModuloDelCenso[] {
  const r = npx(["tsx", GUION, "--json"], { cwd: raiz });
  if (!r.ok) {
    throw new Error(
      `no se pudo correr \`${GUION} --json\` (salida ${r.codigo ?? "?"}): ` +
        `${(r.stderr || r.stdout).trim().slice(0, 400)}`,
    );
  }
  const censo = JSON.parse(r.stdout) as ModuloDelCenso[];
  if (censo.length > 0 && censo[0]!.exports.length > 0 && censo[0]!.exports[0]!.esTipo === undefined) {
    throw new Error(
      `\`${GUION} --json\` ya no trae \`esTipo\`/\`usoInterno\`. Sin ellas la cuenta de ` +
        `huérfanos sale inflada (383 en vez de 9) y sería mentira. No se sigue.`,
    );
  }
  return censo;
}

function leerVeredictos(raiz: string): Record<string, Veredicto> {
  const destino = path.join(raiz, VEREDICTOS);
  if (!fs.existsSync(destino)) return {};
  const bruto = JSON.parse(fs.readFileSync(destino, "utf8")) as {
    veredictos?: Record<string, Veredicto>;
  };
  return bruto.veredictos ?? {};
}

export async function medirDerivaDelCenso(raiz: string): Promise<Medida[]> {
  const alDia = censoAlDia(raiz);
  const modulos = censo(raiz);
  const veredictos = leerVeredictos(raiz);

  // «Nadie lo ejecuta» = sin un solo llamante Y sin usarse dentro de su propio
  // fichero Y sin ser un tipo. Es el mismo corte que hace el inventario para su
  // sección principal; los tipos sueltos y los exports de más van aparte allí
  // porque son ruido conocido, y contarlos aquí sería llenar el aviso de ruido.
  const nadieLoEjecuta: string[] = [];
  for (const m of modulos) {
    // Una `page.tsx` no tiene llamantes porque la llama Next. No es huérfana.
    if (m.entradaNext) continue;
    for (const e of m.exports) {
      const ll = e.llamantes;
      const sinLlamante = ll.app.length === 0 && ll.test.length === 0 && ll.script.length === 0;
      if (sinLlamante && !e.esTipo && !e.usoInterno) nadieLoEjecuta.push(`${m.modulo}#${e.nombre}`);
    }
  }
  const doctrina = nadieLoEjecuta.filter((k) => veredictos[k]?.clase === "doctrina");
  const sinClasificar = nadieLoEjecuta.filter((k) => veredictos[k] === undefined);

  const totalExports = modulos.reduce((a, m) => a + m.exports.length, 0);

  return [
    {
      clave: "censo-desfasado",
      titulo: "El censo de la biblioteca, desfasado",
      n: alDia ? 0 : 1,
      poblacion: { n: 1, que: "censo (docs/biblioteca/INVENTARIO.md)" },
      unidad: "censo",
      mejor: "menos",
      deberia: 0,
      muestras: alDia ? [] : ["corre `npm run inventario:biblioteca` para regenerarlo"],
    },
    {
      clave: "doctrina-sin-enchufar",
      titulo: "Doctrina tuya escrita y sin enchufar",
      n: doctrina.length,
      poblacion: { n: totalExports, que: "piezas de código de la biblioteca" },
      unidad: "piezas",
      mejor: "menos",
      // No hay «debería 0»: el número bueno es el que él no haya enchufado aún.
      deberia: null,
      muestras: doctrina,
    },
    {
      clave: "huerfanos-sin-clasificar",
      titulo: "Código que no ejecuta nadie y que nadie ha mirado",
      n: sinClasificar.length,
      poblacion: { n: totalExports, que: "piezas de código de la biblioteca" },
      unidad: "piezas",
      mejor: "menos",
      // Cero no es el objetivo: el objetivo es que alguien los MIRE y les ponga
      // clase en `docs/biblioteca/veredictos.json` — doctrina o basura.
      deberia: 0,
      muestras: sinClasificar.slice(0, 20),
    },
  ];
}
