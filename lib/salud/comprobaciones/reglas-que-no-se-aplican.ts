/**
 * REGLAS QUE SE ENSEÑAN Y NO SE APLICAN — clase `codigo`: gratis, segundos, no
 * toca la base ni el modelo.
 *
 * ── El caso que la trajo ────────────────────────────────────────────────────
 * `INTENSIDAD_MINIMA_PCT_1RM = 80` (`lib/periodization/doctrina-gimnasio.ts`)
 * es doctrina con literatura detrás: por debajo del 80% de 1RM el efecto
 * desaparece. El motor la **escribe** dentro del aviso que le sale en pantalla
 * al entrenador… y ningún cálculo la mira. Se enseña una regla que el motor no
 * cumple. Nadie lo dijo: lo dijo una persona leyendo.
 *
 * Este es el patrón peligroso, y es peor que un número mal: una regla enseñada
 * y no aplicada le hace confiar en algo que no está pasando.
 *
 * ── Cómo se caza, y qué NO caza a propósito ─────────────────────────────────
 * Sobre el árbol de sintaxis, sin ejecutar nada:
 *
 *   · Candidata = `export const NOMBRE_EN_MAYÚSCULAS = <número>` dentro de
 *     `lib/`. Es la convención de este repo para un parámetro de doctrina.
 *   · **ENSEÑA** = el sitio donde aparece acaba siendo TEXTO: interpolada en
 *     una plantilla (`${…}`) o pegada a un literal de texto con `+`.
 *   · **SE USA** = cualquier otra cosa: una comparación, un argumento, el
 *     valor de una propiedad, aritmética que no acaba en texto. Fuera de tests
 *     y fuera de `scripts/`, que no son la aplicación.
 *
 * Se marca la que ENSEÑA ≥ 1 vez y SE USA 0 veces: la regla existe, se le
 * enseña a él, y ni un solo sitio del motor la toca.
 *
 * El corte está puesto donde NO puede mentir. «Se usa» es a propósito lo más
 * ancho posible —basta con que algo que no sea un texto la lea— porque un
 * falso positivo repetido es cómo un aviso se vuelve ruido y deja de mirarse.
 * A cambio se queda corta: una constante que sí entra en un cálculo pero cuyo
 * destinatario la ignora NO se caza aquí. Eso lo sigue cazando él leyendo.
 * (Dos falsos positivos reales que este corte eliminó: `LAST_LOW_RUNG`, que
 * entra en un `slice`, y `PATH_B_RUNG_TARGET_HARDNESS`, que va como valor de
 * una propiedad de configuración.)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";

import type { Medida } from "../tipos";

/**
 * Carpetas fuera del barrido. `.claude` es la importante: `.claude/worktrees/`
 * es una copia COMPLETA del repo, y sin excluirla cada uso se cuenta dos veces.
 */
const DIRS_EXCLUIDOS = new Set([
  "node_modules",
  ".next",
  ".claude",
  ".git",
  ".vercel",
  "dist",
  "build",
  "coverage",
  "playwright-report",
  "test-results",
  ".turbo",
]);

/** Dónde se declaran los parámetros de doctrina. */
const RAICES_DECLARACION = ["lib"] as const;

/** Dónde cuenta un uso: la aplicación de verdad. Ni tests ni guiones. */
const RAICES_USO = ["lib", "app", "components"] as const;

const EXTENSIONES = [".ts", ".tsx"];

const ES_TEST = /\.(test|spec)\.tsx?$/;

function listar(dirAbs: string, acc: string[] = []): string[] {
  let entradas: fs.Dirent[];
  try {
    entradas = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entradas) {
    if (e.isDirectory()) {
      if (DIRS_EXCLUIDOS.has(e.name)) continue;
      listar(path.join(dirAbs, e.name), acc);
    } else if (EXTENSIONES.includes(path.extname(e.name))) {
      acc.push(path.join(dirAbs, e.name));
    }
  }
  return acc;
}

function parsear(abs: string): ts.SourceFile {
  return ts.createSourceFile(
    abs,
    fs.readFileSync(abs, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    abs.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

/** Un parámetro de doctrina declarado. */
export interface ReglaDeclarada {
  nombre: string;
  /** Ruta relativa desde la raíz del repo, con `/`. */
  modulo: string;
  linea: number;
  valor: string;
}

const MAYUSCULAS = /^[A-Z][A-Z0-9_]*$/;

/**
 * Declaraciones candidatas de un fichero: `export const NOMBRE = <número>`.
 *
 * Solo números: un `export const ETIQUETA = "texto"` es una etiqueta, no una
 * regla, y meterla aquí llenaría el informe de falsos.
 */
export function reglasDeFichero(sf: ts.SourceFile, modulo: string): ReglaDeclarada[] {
  const out: ReglaDeclarada[] = [];
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    const exportado = st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exportado) continue;
    for (const d of st.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || !MAYUSCULAS.test(d.name.text)) continue;
      const init = d.initializer;
      if (!init) continue;
      const esNumero =
        ts.isNumericLiteral(init) ||
        (ts.isPrefixUnaryExpression(init) && ts.isNumericLiteral(init.operand));
      if (!esNumero) continue;
      out.push({
        nombre: d.name.text,
        modulo,
        linea: sf.getLineAndCharacterOfPosition(d.name.getStart(sf)).line + 1,
        valor: init.getText(sf),
      });
    }
  }
  return out;
}

/** `ensena` = acaba siendo texto. `usa` = lo lee algo que no es un texto. */
export type Uso = "ensena" | "usa";

function esTexto(n: ts.Node): boolean {
  return (
    ts.isStringLiteral(n) || ts.isTemplateExpression(n) || ts.isNoSubstitutionTemplateLiteral(n)
  );
}

/**
 * Clasifica UN sitio donde aparece el nombre.
 *
 * Sube por el árbol atravesando solo lo que no cambia la naturaleza del uso
 * (paréntesis, `as`, `!`, unario, aritmética). Si por ese camino llega a un
 * texto, es que la constante acaba pintada; cualquier otra parada significa
 * que algo que no es un texto la está leyendo.
 */
export function clasificarUso(id: ts.Node): Uso {
  let n: ts.Node = id;
  for (let vueltas = 0; vueltas < 40; vueltas++) {
    const p: ts.Node | undefined = n.parent;
    if (!p) return "usa";

    // Interpolada en una plantilla: es texto que alguien lee.
    if (ts.isTemplateSpan(p) || ts.isTemplateExpression(p)) return "ensena";

    if (ts.isBinaryExpression(p)) {
      if (p.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const otro = p.left === n ? p.right : p.left;
        if (esTexto(otro)) return "ensena";
      }
      // Aritmética: sigue subiendo, la respuesta está más arriba.
      n = p;
      continue;
    }

    if (
      ts.isParenthesizedExpression(p) ||
      ts.isAsExpression(p) ||
      ts.isNonNullExpression(p) ||
      ts.isPrefixUnaryExpression(p)
    ) {
      n = p;
      continue;
    }

    return "usa";
  }
  return "usa";
}

/** Cuenta, por nombre, cuántas veces se enseña y cuántas la lee un cálculo. */
function contarUsos(
  ficheros: readonly string[],
  raiz: string,
  nombres: ReadonlySet<string>,
): Map<string, { ensena: number; usa: number; donde: Set<string> }> {
  const cuenta = new Map<string, { ensena: number; usa: number; donde: Set<string> }>();
  for (const n of nombres) cuenta.set(n, { ensena: 0, usa: 0, donde: new Set() });

  for (const abs of ficheros) {
    const rel = path.relative(raiz, abs).split(path.sep).join("/");
    if (ES_TEST.test(rel)) continue;
    const sf = parsear(abs);
    const visitar = (n: ts.Node): void => {
      if (ts.isIdentifier(n) && nombres.has(n.text)) {
        const p = n.parent;
        // Declararla, importarla o llamarse igual que una propiedad NO es usarla.
        const noEsUso =
          (ts.isVariableDeclaration(p) && p.name === n) ||
          ts.isImportSpecifier(p) ||
          ts.isExportSpecifier(p) ||
          (ts.isPropertyAccessExpression(p) && p.name === n) ||
          (ts.isPropertyAssignment(p) && p.name === n) ||
          (ts.isPropertySignature(p) && p.name === n) ||
          ts.isBindingElement(p);
        if (!noEsUso) {
          const c = cuenta.get(n.text)!;
          if (clasificarUso(n) === "ensena") c.ensena++;
          else c.usa++;
          c.donde.add(rel);
        }
      }
      ts.forEachChild(n, visitar);
    };
    ts.forEachChild(sf, visitar);
  }
  return cuenta;
}

export async function medirReglasQueNoSeAplican(raiz: string): Promise<Medida[]> {
  const ficherosDeclaracion = RAICES_DECLARACION.flatMap((r) => listar(path.join(raiz, r)));
  const reglas: ReglaDeclarada[] = [];
  for (const abs of ficherosDeclaracion) {
    const rel = path.relative(raiz, abs).split(path.sep).join("/");
    if (ES_TEST.test(rel)) continue;
    reglas.push(...reglasDeFichero(parsear(abs), rel));
  }
  if (reglas.length === 0) {
    throw new Error(
      `no se ha encontrado ni un parámetro de doctrina en ${RAICES_DECLARACION.join(", ")} — ` +
        `o el barrido está roto o las rutas han cambiado. Cero no es una respuesta creíble aquí.`,
    );
  }

  const porNombre = new Map<string, ReglaDeclarada>();
  for (const r of reglas) if (!porNombre.has(r.nombre)) porNombre.set(r.nombre, r);

  const ficherosUso = RAICES_USO.flatMap((r) => listar(path.join(raiz, r)));
  const usos = contarUsos(ficherosUso, raiz, new Set(porNombre.keys()));

  const marcadas: string[] = [];
  for (const [nombre, regla] of porNombre) {
    const u = usos.get(nombre)!;
    if (u.ensena > 0 && u.usa === 0) {
      marcadas.push(
        `${regla.modulo}:${regla.linea} · ${nombre} = ${regla.valor} — sale escrita en ${u.ensena} texto(s) y ningún cálculo la lee (${[...u.donde].join(", ")})`,
      );
    }
  }
  marcadas.sort();

  const seEnsenan = [...usos.values()].filter((u) => u.ensena > 0).length;

  return [
    {
      clave: "ensenadas-sin-aplicar",
      titulo: "Reglas que te enseña y que ningún cálculo aplica",
      n: marcadas.length,
      poblacion: {
        n: porNombre.size,
        que: `reglas de doctrina escritas en el código (${seEnsenan} salen citadas en algún aviso)`,
      },
      unidad: "reglas",
      mejor: "menos",
      deberia: 0,
      muestras: marcadas,
    },
  ];
}
