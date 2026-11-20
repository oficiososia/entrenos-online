/**
 * inventario-biblioteca.ts — censo GENERADO del dominio de biblioteca.
 *
 * Recorre las carpetas del dominio (`RAICES_DOMINIO`: `lib/library`, `lib/workouts`,
 * `lib/strength`, `components/library` y `app/(app)/library`), extrae cada export
 * público con su propio docblock, y CUENTA de verdad quién lo llama leyendo el grafo
 * de imports de todo el repo.
 *
 * Existe porque la documentación escrita a mano se pudre: esta semana una spec
 * describía una barra lateral inexistente y estaba marcada «Completed». Lo que
 * este fichero afirma sale del código, no de la memoria de nadie.
 *
 * Lo que aporta y ninguna otra cosa da:
 *   1. CERO LLAMANTES, separado en clases — porque «sin llamante» no significa
 *      «basura». `tocaZonaDeActivacion` llevaba meses sin llamante, era doctrina
 *      correcta del entrenador, y hoy está en producción.
 *   2. ALCANCE desde una ruta de Next — un export puede tener llamantes y aun
 *      así ser una isla, si quien lo llama tampoco lo alcanza nadie. Ese es el
 *      «código que dejamos hecho pero no se conecta».
 *
 * El censo lo hace la máquina; el VEREDICTO sobre un huérfano (doctrina vs.
 * basura) lo pone una persona en `docs/biblioteca/veredictos.json`.
 * Lo que nadie ha clasificado sale como «sin clasificar» — visible, no relleno.
 *
 * Uso:
 *   npx tsx scripts/eval/inventario-biblioteca.ts            → escribe docs/biblioteca/INVENTARIO.md
 *   npx tsx scripts/eval/inventario-biblioteca.ts --check    → no escribe; falla si el fichero está desactualizado
 *   npx tsx scripts/eval/inventario-biblioteca.ts --json     → vuelca el censo crudo por stdout
 *
 * No lee la base de datos, no llama a ningún LLM, no necesita `.env`.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";
import { marcaFecha, sinFechaDelCenso } from "../../lib/salud/censo-fecha";

// ─────────────────────────────────────────────────────────────────────────────
// Configuración
// ─────────────────────────────────────────────────────────────────────────────

const RAIZ = path.resolve(__dirname, "..", "..");

/** Las carpetas que forman el dominio de biblioteca. Añadir una aquí basta. */
const RAICES_DOMINIO = [
  "lib/library",
  "lib/workouts",
  "lib/strength",
  "components/library",
  "app/(app)/library",
] as const;

/**
 * Carpetas excluidas del barrido.
 *
 * `.claude` es la importante: `.claude/worktrees/` guarda una copia COMPLETA
 * del repo. Sin excluirla, cada llamante se cuenta dos veces y los huérfanos
 * desaparecen — pasó de verdad: 2 huérfanos contados contra 71 reales.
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

const EXTENSIONES = [".ts", ".tsx", ".mts", ".mjs"];

/** Ficheros que Next.js arranca por sí mismo: son entradas, no huérfanos. */
const ENTRADAS_NEXT = new Set([
  "page.tsx",
  "page.ts",
  "layout.tsx",
  "layout.ts",
  "route.ts",
  "route.tsx",
  "loading.tsx",
  "error.tsx",
  "global-error.tsx",
  "not-found.tsx",
  "template.tsx",
  "default.tsx",
  "opengraph-image.tsx",
  "icon.tsx",
  "sitemap.ts",
  "robots.ts",
  "middleware.ts",
  "instrumentation.ts",
]);

const SALIDA_MD = "docs/biblioteca/INVENTARIO.md";

/**
 * Los veredictos viven en `docs/`, no aquí al lado, por un motivo tonto y real:
 * `.gitignore` ignora `scripts/eval/_*.json`, así que ahí nunca se habrían
 * commiteado — y son la única parte del inventario escrita por una persona.
 */
const FICHERO_VEREDICTOS = "docs/biblioteca/veredictos.json";

/** El mismo fichero, pero como enlace relativo desde el documento generado. */
const ENLACE_VEREDICTOS =
  "./" +
  path
    .relative(path.dirname(SALIDA_MD), FICHERO_VEREDICTOS)
    .split(path.sep)
    .join("/");

// ─────────────────────────────────────────────────────────────────────────────
// Tipos
// ─────────────────────────────────────────────────────────────────────────────

type ClaseLlamante = "app" | "test" | "script";

type Export = {
  nombre: string;
  clase: string; // función · const · tipo · componente · reexport · default…
  linea: number;
  doc: string | null;
  esTipo: boolean;
  /**
   * ¿Se usa dentro de su propio fichero, aparte de la línea que lo declara?
   *
   * Separa dos cosas que parecen la misma y no lo son: un export sin llamantes
   * que SÍ se usa dentro es solo un export de más (limpieza cosmética); uno que
   * no se usa ni ahí dentro no lo ejecuta nadie, nunca.
   */
  usoInterno: boolean;
};

type Modulo = {
  rel: string; // ruta relativa con "/"
  raiz: string; // cuál de las cuatro raíces
  cabecera: string | null; // docblock de cabecera del fichero
  useServer: boolean;
  useClient: boolean;
  entradaNext: boolean;
  exports: Export[];
  lineas: number;
};

type Import = {
  desde: string; // fichero que importa (rel)
  hacia: string; // fichero importado (rel)
  nombres: string[]; // nombres importados; [] si namespace/side-effect/dinámico
  namespace: boolean;
  soloTipo: boolean;
  sinNombres: boolean; // side-effect o import() dinámico: llamante de módulo, no de export
};

// ─────────────────────────────────────────────────────────────────────────────
// Utilidades de ficheros
// ─────────────────────────────────────────────────────────────────────────────

function listarFicheros(dirAbs: string, acc: string[] = []): string[] {
  let entradas: fs.Dirent[];
  try {
    entradas = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entradas) {
    if (e.isDirectory()) {
      if (DIRS_EXCLUIDOS.has(e.name)) continue;
      listarFicheros(path.join(dirAbs, e.name), acc);
    } else if (e.isFile() && EXTENSIONES.includes(path.extname(e.name))) {
      acc.push(path.join(dirAbs, e.name));
    }
  }
  return acc;
}

const aRel = (abs: string) => path.relative(RAIZ, abs).split(path.sep).join("/");

const esTest = (rel: string) =>
  /\.test\.[cm]?tsx?$/.test(rel) || /\.spec\.[cm]?tsx?$/.test(rel) || rel.startsWith("tests/");

const esScript = (rel: string) => rel.startsWith("scripts/");

function claseDeLlamante(rel: string): ClaseLlamante {
  if (esTest(rel)) return "test";
  if (esScript(rel)) return "script";
  return "app";
}

function enDominio(rel: string): string | null {
  for (const raiz of RAICES_DOMINIO) {
    if (rel === raiz || rel.startsWith(raiz + "/")) return raiz;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Resolución de especificadores de import
// ─────────────────────────────────────────────────────────────────────────────

/** Resuelve `@/lib/x` o `./x` a una ruta relativa real del repo, o null. */
function resolverEspecificador(spec: string, desdeRel: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) {
    base = path.join(RAIZ, spec.slice(2));
  } else if (spec.startsWith(".")) {
    base = path.resolve(RAIZ, path.dirname(desdeRel), spec);
  } else {
    return null; // paquete de node_modules
  }

  // El especificador puede traer una extensión .js que en realidad es .ts
  const candidatos = [
    base,
    base + ".ts",
    base + ".tsx",
    base + ".mts",
    base + ".mjs",
    base.replace(/\.js$/, ".ts"),
    base.replace(/\.js$/, ".tsx"),
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const c of candidatos) {
    try {
      if (fs.statSync(c).isFile()) return aRel(c);
    } catch {
      /* siguiente candidato */
    }
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Extracción de docblocks
// ─────────────────────────────────────────────────────────────────────────────

function limpiarJsDoc(bruto: string): string {
  return bruto
    .replace(/^\/\*\*?/, "")
    .replace(/\*\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\* ?/, "").trim())
    .join("\n")
    .trim();
}

/**
 * Docblock pegado a un nodo. Solo cuenta si está INMEDIATAMENTE encima
 * (como mucho un salto de línea); si hay una línea en blanco por medio es la
 * cabecera del fichero, no la descripción del export, y mentiría atribuirla.
 */
function docDeNodo(nodo: ts.Node, texto: string): string | null {
  const rangos = ts.getLeadingCommentRanges(texto, nodo.getFullStart());
  if (!rangos || rangos.length === 0) return null;
  const ultimo = rangos[rangos.length - 1];
  const bruto = texto.slice(ultimo.pos, ultimo.end);
  if (!bruto.startsWith("/**")) return null;
  const entre = texto.slice(ultimo.end, nodo.getStart());
  if ((entre.match(/\n/g) ?? []).length > 1) return null; // hueco → cabecera de fichero
  return limpiarJsDoc(bruto) || null;
}

/** Primer párrafo del docblock, sin etiquetas @, aplanado a una línea. */
function resumen(doc: string | null, max = 240): string | null {
  if (!doc) return null;
  const lineas: string[] = [];
  for (const l of doc.split("\n")) {
    if (/^@\w+/.test(l.trim())) break;
    if (l.trim() === "" && lineas.length > 0) break;
    if (l.trim() !== "") lineas.push(l.trim());
  }
  const t = lineas.join(" ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

/**
 * Docblock de CABECERA: el primer bloque JSDoc del fichero, el que dice para qué
 * sirve el módulo entero.
 *
 * Ojo con el caso que parece igual y no lo es: si ese bloque está pegado a la
 * primera sentencia (sin línea en blanco por medio) y no hay ningún otro
 * comentario antes, entonces no es la cabecera del fichero — es la descripción
 * de ese export. Atribuirla al módulo sería poner en su boca algo que no dijo.
 */
function cabeceraDeFichero(sf: ts.SourceFile, texto: string): string | null {
  const rangos = ts.getLeadingCommentRanges(texto, 0);
  if (!rangos || rangos.length === 0) return null;
  const jsdoc = rangos.find((r) => texto.slice(r.pos, r.end).startsWith("/**"));
  if (!jsdoc) return null;

  const primero = sf.statements[0];
  if (primero && jsdoc === rangos[rangos.length - 1]) {
    const entre = texto.slice(jsdoc.end, primero.getStart());
    if ((entre.match(/\n/g) ?? []).length <= 1) return null; // es el doc del export
  }
  return limpiarJsDoc(texto.slice(jsdoc.pos, jsdoc.end)) || null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Análisis de un fichero
// ─────────────────────────────────────────────────────────────────────────────

function tieneExport(nodo: ts.Node): boolean {
  const mods = ts.canHaveModifiers(nodo) ? ts.getModifiers(nodo) : undefined;
  return !!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function esDefault(nodo: ts.Node): boolean {
  const mods = ts.canHaveModifiers(nodo) ? ts.getModifiers(nodo) : undefined;
  return !!mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
}

/** ¿Es un componente React? Nombre en PascalCase dentro de un .tsx. */
const pareceComponente = (nombre: string, rel: string) =>
  rel.endsWith(".tsx") && /^[A-Z]/.test(nombre);

/**
 * Cuenta cuántas veces se MENCIONA cada identificador en el fichero, sin contar
 * las menciones que no son un uso real: el nombre de una propiedad de objeto,
 * la parte derecha de un `a.b`, el nombre de una clave de tipo, ni el nombre
 * que aparece dentro de un `import {…}` / `export {…}`.
 *
 * Sirve para saber si un export se usa dentro de su propio fichero. No es un
 * análisis de alcance real (un parámetro con el mismo nombre contaría), así que
 * se equivoca por exceso: puede decir «se usa dentro» de algo que no se usa,
 * nunca al revés. Es el sentido correcto del error — nunca invita a borrar de más.
 */
function contarMenciones(sf: ts.SourceFile): Map<string, number> {
  const cuenta = new Map<string, number>();
  const sumar = (n: string) => cuenta.set(n, (cuenta.get(n) ?? 0) + 1);

  const visitar = (nodo: ts.Node) => {
    if (ts.isImportDeclaration(nodo) || ts.isExportDeclaration(nodo)) return; // no descender
    if (ts.isIdentifier(nodo)) {
      const p = nodo.parent;
      const esNombreDePropiedad =
        (ts.isPropertyAssignment(p) && p.name === nodo) ||
        (ts.isPropertySignature(p) && p.name === nodo) ||
        (ts.isPropertyDeclaration(p) && p.name === nodo) ||
        (ts.isMethodDeclaration(p) && p.name === nodo) ||
        (ts.isMethodSignature(p) && p.name === nodo) ||
        (ts.isEnumMember(p) && p.name === nodo) ||
        (ts.isPropertyAccessExpression(p) && p.name === nodo) ||
        (ts.isBindingElement(p) && p.propertyName === nodo) ||
        (ts.isJsxAttribute(p) && p.name === nodo);
      if (!esNombreDePropiedad) sumar(nodo.text);
      return;
    }
    ts.forEachChild(nodo, visitar);
  };
  ts.forEachChild(sf, visitar);
  return cuenta;
}

type Analisis = { modulo: Modulo | null; imports: Import[] };

function analizar(abs: string): Analisis {
  const rel = aRel(abs);
  const texto = fs.readFileSync(abs, "utf8");
  const sf = ts.createSourceFile(
    abs,
    texto,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const imports: Import[] = [];
  const exportsBrutos: Array<Omit<Export, "usoInterno">> = [];
  const raiz = enDominio(rel);
  const recogerExports = raiz !== null && !esTest(rel);

  const lineaDe = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;

  const anotarImport = (
    spec: string,
    nombres: string[],
    opts: { namespace?: boolean; soloTipo?: boolean; sinNombres?: boolean } = {},
  ) => {
    const hacia = resolverEspecificador(spec, rel);
    if (!hacia) return;
    imports.push({
      desde: rel,
      hacia,
      nombres,
      namespace: !!opts.namespace,
      soloTipo: !!opts.soloTipo,
      sinNombres: !!opts.sinNombres,
    });
  };

  // Imports dinámicos: import("…") en cualquier profundidad
  const buscarDinamicos = (nodo: ts.Node) => {
    if (
      ts.isCallExpression(nodo) &&
      nodo.expression.kind === ts.SyntaxKind.ImportKeyword &&
      nodo.arguments.length > 0 &&
      ts.isStringLiteral(nodo.arguments[0])
    ) {
      anotarImport((nodo.arguments[0] as ts.StringLiteral).text, [], { sinNombres: true });
    }
    ts.forEachChild(nodo, buscarDinamicos);
  };
  buscarDinamicos(sf);

  for (const st of sf.statements) {
    // ── imports estáticos ────────────────────────────────────────────────────
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      const spec = st.moduleSpecifier.text;
      const cl = st.importClause;
      if (!cl) {
        anotarImport(spec, [], { sinNombres: true }); // import "…" (efecto)
      } else if (cl.namedBindings && ts.isNamespaceImport(cl.namedBindings)) {
        anotarImport(spec, [], { namespace: true, soloTipo: cl.isTypeOnly });
      } else {
        const nombres: string[] = [];
        if (cl.name) nombres.push("default");
        if (cl.namedBindings && ts.isNamedImports(cl.namedBindings)) {
          for (const el of cl.namedBindings.elements) {
            nombres.push((el.propertyName ?? el.name).text);
          }
        }
        anotarImport(spec, nombres, { soloTipo: cl.isTypeOnly });
      }
      continue;
    }

    // ── export … from "…"  (es import Y export a la vez) ─────────────────────
    if (ts.isExportDeclaration(st) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
      const spec = st.moduleSpecifier.text;
      if (st.exportClause && ts.isNamedExports(st.exportClause)) {
        const origen = st.exportClause.elements.map((el) => (el.propertyName ?? el.name).text);
        anotarImport(spec, origen, { soloTipo: st.isTypeOnly });
        if (recogerExports) {
          const doc = resumen(docDeNodo(st, texto));
          for (const el of st.exportClause.elements) {
            exportsBrutos.push({
              nombre: el.name.text,
              clase: `reexport de ${spec}`,
              linea: lineaDe(st),
              doc,
              esTipo: st.isTypeOnly || el.isTypeOnly,
            });
          }
        }
      } else {
        // export * from "…"
        anotarImport(spec, [], { namespace: true, soloTipo: st.isTypeOnly });
        if (recogerExports) {
          exportsBrutos.push({
            nombre: `* (todo, desde ${spec})`,
            clase: `reexport total`,
            linea: lineaDe(st),
            doc: resumen(docDeNodo(st, texto)),
            esTipo: st.isTypeOnly,
          });
        }
      }
      continue;
    }

    if (!recogerExports) continue;

    // ── exports declarados en el propio fichero ──────────────────────────────
    const doc = resumen(docDeNodo(st, texto));

    if (ts.isFunctionDeclaration(st) && tieneExport(st)) {
      const nombre = esDefault(st) ? (st.name?.text ?? "default") : (st.name?.text ?? "default");
          exportsBrutos.push({
        nombre: esDefault(st) ? `default (${nombre})` : nombre,
        clase: pareceComponente(nombre, rel) ? "componente" : "función",
        linea: lineaDe(st),
        doc,
        esTipo: false,
      });
    } else if (ts.isClassDeclaration(st) && tieneExport(st)) {
          exportsBrutos.push({
        nombre: st.name?.text ?? "default",
        clase: "clase",
        linea: lineaDe(st),
        doc,
        esTipo: false,
      });
    } else if (ts.isVariableStatement(st) && tieneExport(st)) {
      for (const d of st.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        const nombre = d.name.text;
        const ini = d.initializer;
        const esFn = !!ini && (ts.isArrowFunction(ini) || ts.isFunctionExpression(ini));
          exportsBrutos.push({
          nombre,
          clase: pareceComponente(nombre, rel) ? "componente" : esFn ? "función" : "const",
          linea: lineaDe(st),
          doc,
          esTipo: false,
        });
      }
    } else if (ts.isTypeAliasDeclaration(st) && tieneExport(st)) {
          exportsBrutos.push({ nombre: st.name.text, clase: "tipo", linea: lineaDe(st), doc, esTipo: true });
    } else if (ts.isInterfaceDeclaration(st) && tieneExport(st)) {
          exportsBrutos.push({
        nombre: st.name.text,
        clase: "interfaz",
        linea: lineaDe(st),
        doc,
        esTipo: true,
      });
    } else if (ts.isEnumDeclaration(st) && tieneExport(st)) {
          exportsBrutos.push({ nombre: st.name.text, clase: "enum", linea: lineaDe(st), doc, esTipo: false });
    } else if (ts.isExportAssignment(st)) {
          exportsBrutos.push({ nombre: "default", clase: "default", linea: lineaDe(st), doc, esTipo: false });
    } else if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) {
      // export { a, b }  (sin "from")
      for (const el of st.exportClause.elements) {
          exportsBrutos.push({
          nombre: el.name.text,
          clase: "export local",
          linea: lineaDe(st),
          doc,
          esTipo: st.isTypeOnly || el.isTypeOnly,
        });
      }
    }
  }

  if (!recogerExports) return { modulo: null, imports };

  // ── ¿se usa cada export dentro de su propio fichero? ─────────────────────────
  // Un `export {X}` cuyo X vino de un import es un BARRIL (reexporta lo de otro),
  // no una declaración propia. Distinguirlo cambia la cuenta de menciones.
  const nombresImportados = new Set<string>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause) continue;
    const cl = st.importClause;
    if (cl.name) nombresImportados.add(cl.name.text);
    if (cl.namedBindings && ts.isNamedImports(cl.namedBindings)) {
      for (const el of cl.namedBindings.elements) nombresImportados.add(el.name.text);
    }
    if (cl.namedBindings && ts.isNamespaceImport(cl.namedBindings)) {
      nombresImportados.add(cl.namedBindings.name.text);
    }
  }

  const menciones = contarMenciones(sf);
  const exports: Export[] = exportsBrutos.map((e) => {
    const m = /^default \((.+)\)$/.exec(e.nombre);
    const base = m ? m[1] : e.nombre;
    const esBarril = e.clase === "export local" && nombresImportados.has(base);
    const clase = esBarril ? "reexport (barril)" : e.clase;
    // Si lo declara este fichero, la propia declaración ya cuenta una mención.
    const declaradoAqui = !esBarril && !clase.startsWith("reexport") && clase !== "default";
    const n = menciones.get(base) ?? 0;
    return { ...e, clase, usoInterno: n > (declaradoAqui ? 1 : 0) };
  });

  const cabecera = resumen(cabeceraDeFichero(sf, texto), 400);
  const directivas = sf.statements
    .filter((s) => ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression))
    .map((s) => ((s as ts.ExpressionStatement).expression as ts.StringLiteral).text);

  return {
    modulo: {
      rel,
      raiz: raiz!,
      cabecera,
      useServer: directivas.includes("use server"),
      useClient: directivas.includes("use client"),
      entradaNext: ENTRADAS_NEXT.has(path.basename(rel)),
      exports,
      lineas: texto.split("\n").length,
    },
    imports,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Censo
// ─────────────────────────────────────────────────────────────────────────────

type Llamantes = { app: Set<string>; test: Set<string>; script: Set<string> };
const nuevoLlamantes = (): Llamantes => ({ app: new Set(), test: new Set(), script: new Set() });

function censar() {
  const ficheros = listarFicheros(RAIZ);
  const modulos: Modulo[] = [];
  const todosImports: Import[] = [];

  for (const abs of ficheros) {
    const { modulo, imports } = analizar(abs);
    if (modulo) modulos.push(modulo);
    todosImports.push(...imports);
  }
  modulos.sort((a, b) => a.rel.localeCompare(b.rel));

  const porRel = new Map(modulos.map((m) => [m.rel, m]));

  // ── llamantes por export y por módulo ──────────────────────────────────────
  const porExport = new Map<string, Llamantes>(); // "rel#nombre"
  const porModulo = new Map<string, Llamantes>(); // "rel"
  const viaNamespace = new Map<string, Set<string>>(); // rel → ficheros que hacen import *
  const soloModulo = new Map<string, Set<string>>(); // rel → ficheros con import de efecto/dinámico

  for (const m of modulos) {
    porModulo.set(m.rel, nuevoLlamantes());
    for (const e of m.exports) porExport.set(`${m.rel}#${e.nombre}`, nuevoLlamantes());
  }

  for (const imp of todosImports) {
    const m = porRel.get(imp.hacia);
    if (!m) continue; // no es del dominio
    if (imp.desde === imp.hacia) continue; // auto-import (no debería pasar)
    const cl = claseDeLlamante(imp.desde);
    porModulo.get(imp.hacia)![cl].add(imp.desde);

    if (imp.namespace) {
      if (!viaNamespace.has(imp.hacia)) viaNamespace.set(imp.hacia, new Set());
      viaNamespace.get(imp.hacia)!.add(imp.desde);
      for (const e of m.exports) porExport.get(`${imp.hacia}#${e.nombre}`)![cl].add(imp.desde);
      continue;
    }
    if (imp.sinNombres) {
      if (!soloModulo.has(imp.hacia)) soloModulo.set(imp.hacia, new Set());
      soloModulo.get(imp.hacia)!.add(imp.desde);
      continue;
    }
    for (const n of imp.nombres) {
      // `default (foo)` se guarda con ese nombre compuesto: buscamos ambas formas
      const clave = porExport.has(`${imp.hacia}#${n}`)
        ? `${imp.hacia}#${n}`
        : [...porExport.keys()].find(
            (k) => k.startsWith(`${imp.hacia}#`) && k.endsWith(`(${n})`),
          ) ??
          (n === "default"
            ? [...porExport.keys()].find(
                (k) => k.startsWith(`${imp.hacia}#default`),
              )
            : undefined);
      if (clave) porExport.get(clave)![cl].add(imp.desde);
    }
  }

  // ── alcance desde una ruta de Next ─────────────────────────────────────────
  const grafo = new Map<string, Set<string>>();
  for (const imp of todosImports) {
    if (!grafo.has(imp.desde)) grafo.set(imp.desde, new Set());
    grafo.get(imp.desde)!.add(imp.hacia);
  }
  const entradas = ficheros
    .map(aRel)
    .filter((r) => !esTest(r) && !esScript(r) && ENTRADAS_NEXT.has(path.basename(r)));
  const alcanzables = new Set<string>();
  const cola = [...entradas];
  while (cola.length) {
    const cur = cola.pop()!;
    if (alcanzables.has(cur)) continue;
    alcanzables.add(cur);
    for (const sig of grafo.get(cur) ?? []) if (!alcanzables.has(sig)) cola.push(sig);
  }

  return {
    modulos,
    porExport,
    porModulo,
    viaNamespace,
    soloModulo,
    alcanzables,
    entradas,
    barridos: ficheros.length,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Veredictos escritos a mano (lo único que la máquina no puede decidir)
// ─────────────────────────────────────────────────────────────────────────────

type Veredicto = { clase: "doctrina" | "basura" | "entrada"; porque: string; fecha: string };

function leerVeredictos(): Record<string, Veredicto> {
  const p = path.join(RAIZ, FICHERO_VEREDICTOS);
  if (!fs.existsSync(p)) return {};
  try {
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    return (j.veredictos ?? {}) as Record<string, Veredicto>;
  } catch (e) {
    console.error(`⚠️  ${FICHERO_VEREDICTOS} no se pudo leer: ${(e as Error).message}`);
    return {};
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Redacción del documento
// ─────────────────────────────────────────────────────────────────────────────

// Dentro de una celda de tabla: la barra parte la columna y un `<algo>` se lo
// traga el renderizador como si fuera HTML (`<details>` rompía la tabla entera).
const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/\n/g, " ");
const enc = (s: string) => "`" + s + "`";

const ETIQUETA_RAIZ: Record<string, string> = {
  "lib/library": "Catálogo y piezas",
  "lib/workouts": "Modelo de entreno compartido",
  "lib/strength": "Catálogo de gimnasio",
  "components/library": "Pantallas",
  "app/(app)/library": "Rutas y server actions",
};

function generarMd(censo: ReturnType<typeof censar>, veredictos: Record<string, Veredicto>): string {
  const { modulos, porExport, porModulo, viaNamespace, soloModulo, alcanzables } = censo;

  type Fila = {
    modulo: Modulo;
    exp: Export;
    clave: string;
    app: string[];
    test: string[];
    script: string[];
  };

  const filas: Fila[] = [];
  for (const m of modulos) {
    for (const e of m.exports) {
      const clave = `${m.rel}#${e.nombre}`;
      const ll = porExport.get(clave) ?? nuevoLlamantes();
      filas.push({
        modulo: m,
        exp: e,
        clave,
        app: [...ll.app].sort(),
        test: [...ll.test].sort(),
        script: [...ll.script].sort(),
      });
    }
  }

  // Clasificación
  const entradaFramework = (f: Fila) => f.modulo.entradaNext;
  const sinNadie = (f: Fila) =>
    f.app.length === 0 && f.test.length === 0 && f.script.length === 0 && !entradaFramework(f);
  const soloTestsOScripts = (f: Fila) =>
    f.app.length === 0 && (f.test.length > 0 || f.script.length > 0) && !entradaFramework(f);

  const huerfanos = filas.filter(sinNadie);
  const sinEnchufar = filas.filter(soloTestsOScripts);

  /**
   * De los huérfanos, los que de verdad hay que mirar uno a uno: código que se
   * ejecuta (no un tipo) y que no se usa ni dentro de su propio fichero.
   *
   * Lo demás son dos ruidos conocidos que taparían la señal si se mezclaran:
   *  · tipos e interfaces — casi siempre la forma del argumento de una server
   *    action, que se usa por estructura y no se importa por su nombre;
   *  · exports que sí se usan dentro de su fichero — solo están exportados de más.
   */
  const hVivos = huerfanos.filter((f) => !f.exp.esTipo && !f.exp.usoInterno);
  const hSoloDentro = huerfanos.filter((f) => !f.exp.esTipo && f.exp.usoInterno);
  const hTipos = huerfanos.filter((f) => f.exp.esTipo);

  const clasificados = (lista: Fila[], clase: Veredicto["clase"]) =>
    lista.filter((f) => veredictos[f.clave]?.clase === clase);
  const sinClasificar = (lista: Fila[]) => lista.filter((f) => !veredictos[f.clave]);

  const hDoctrina = clasificados(hVivos, "doctrina");
  const hBasura = clasificados(hVivos, "basura");
  const hEntrada = clasificados(hVivos, "entrada");
  const hSinClasificar = sinClasificar(hVivos);

  const conDoc = filas.filter((f) => f.exp.doc !== null).length;
  const modsSinAlcance = modulos.filter((m) => !alcanzables.has(m.rel) && !m.entradaNext);

  const L: string[] = [];
  const hoy = new Date().toISOString().slice(0, 10);

  L.push("<!-- GENERADO — NO EDITAR A MANO.");
  L.push(`     Lo produce scripts/eval/inventario-biblioteca.ts.`);
  L.push(`     Para regenerarlo:  npm run inventario:biblioteca`);
  L.push("     Cualquier edición manual se pierde en la siguiente pasada. -->");
  L.push("");
  L.push("# Inventario del dominio de biblioteca");
  L.push("");
  L.push(
    `> **Documento generado.** Lo escribe \`scripts/eval/inventario-biblioteca.ts\` leyendo el código, no una persona recordando. Última pasada: ${marcaFecha(hoy)}.`,
  );
  L.push(">");
  L.push(
    "> El «qué es» de cada export sale de **su propio docblock**. Si el export no tiene docblock, aquí pone *sin documentar* — no se inventa una descripción.",
  );
  L.push(">");
  L.push(
    "> El «por qué» —las decisiones de doctrina y su procedencia— vive en [`README.md`](./README.md), que sí está escrito a mano y es corto a propósito.",
  );
  L.push("");
  L.push("> [!IMPORTANT]");
  L.push(
    `> **Un «sin llamante» CADUCA.** Todo lo que dice este documento es cierto ${marcaFecha(hoy, true)} y puede dejar de serlo mañana, porque basta con que alguien enchufe la pieza.`,
  );
  L.push(">");
  L.push(
    "> No es hipotético: `lib/ai/cell-matrix-generator.ts` figuraba sin llamante y se enchufó el 2026-08-19 (lo importó `cell-matrix-write-actions.ts`). Si se hubiera borrado entonces por «no lo usa nadie», se habría tirado el generador de la rejilla de entonces; se retiró con ella el 2026-10-15, por decisión suya y con su sustituta montada.",
  );
  L.push(">");
  L.push(
    "> **Y este censo NO VE LOS IMPORTS DINÁMICOS.** Una pieza cargada con `await import(...)` sale aquí como «sin llamante» aunque sea código vivo. Pasó el 2026-08-24 con `requestAiProgressionProposal`: figuraba sin enchufar y lo llaman dos sitios de `new-piece-actions.ts`. **Un borrado guiado SOLO por esta tabla es peligroso** — comprueba cada pieza a mano, incluidos los `import()` diferidos.",
  );
  L.push(">");
  L.push(
    "> **Antes de actuar sobre cualquier fila de aquí, vuelve a correrlo:** `npm run inventario:biblioteca`. Tarda segundos y no toca nada. Si la fecha de arriba no es la de hoy, esta lista es una foto vieja, no un diagnóstico.",
  );
  L.push("");

  // ── Resumen ────────────────────────────────────────────────────────────────
  L.push("## Las cifras");
  L.push("");
  L.push("| | |");
  L.push("|---|---:|");
  L.push(`| Módulos (sin contar ficheros de test) | **${modulos.length}** |`);
  L.push(`| Exports públicos | **${filas.length}** |`);
  L.push(
    `| Con docblock propio | ${conDoc} (${Math.round((conDoc / Math.max(filas.length, 1)) * 100)} %) |`,
  );
  L.push(`| Sin ningún llamante (bruto) | ${huerfanos.length} |`);
  L.push(
    `| **· de esos, código que nadie ejecuta** (ni dentro de su fichero) | **${hVivos.length}** |`,
  );
  L.push(`| · de esos, solo exportados de más (se usan dentro) | ${hSoloDentro.length} |`);
  L.push(`| · de esos, tipos e interfaces que nadie importa | ${hTipos.length} |`);
  L.push(`| **Solo los llaman tests o \`scripts/\`** | **${sinEnchufar.length}** |`);
  // El número de ficheros barridos NO va en el documento: sube y baja con
  // cualquier fichero suelto del repo, y haría que este documento cambiara por
  // motivos que no tienen nada que ver con biblioteca. Se imprime por consola.
  L.push(`| Módulos que no alcanza ninguna ruta de Next | ${modsSinAlcance.length} |`);
  L.push("");
  L.push("Por carpeta:");
  L.push("");
  L.push(
    "| Carpeta | Qué guarda | Módulos | Exports | Nadie lo ejecuta | Solo tests/scripts |",
  );
  L.push("|---|---|---:|---:|---:|---:|");
  for (const raiz of RAICES_DOMINIO) {
    const ms = modulos.filter((m) => m.raiz === raiz);
    const fs_ = filas.filter((f) => f.modulo.raiz === raiz);
    L.push(
      `| ${enc(raiz)} | ${ETIQUETA_RAIZ[raiz]} | ${ms.length} | ${fs_.length} | ${fs_.filter((f) => hVivos.includes(f)).length} | ${fs_.filter(soloTestsOScripts).length} |`,
    );
  }
  L.push("");
  L.push(
    "> **El censo excluye `.claude/worktrees/`**, que guarda una copia completa del repo. Sin excluirla los llamantes se cuentan por duplicado y los huérfanos desaparecen.",
  );
  L.push("");

  // ── CERO LLAMANTES ─────────────────────────────────────────────────────────
  L.push("---");
  L.push("");
  L.push("## Cero llamantes");
  L.push("");
  L.push(
    "«Sin llamante» **no** quiere decir «basura». `tocaZonaDeActivacion` estuvo meses sin que ninguna pantalla la llamara, era doctrina correcta del entrenador, y hoy está en producción. Borrarla habría sido tirar su método.",
  );
  L.push("");
  L.push(
    `Por eso van separados en clases. El censo lo cuenta la máquina; la clase la pone una persona en [\`${FICHERO_VEREDICTOS}\`](${ENLACE_VEREDICTOS}). **Lo que nadie ha clasificado sale como *sin clasificar*** — no se rellena con una suposición.`,
  );
  L.push("");
  L.push(
    `Esta sección solo trata los **${hVivos.length} exports que nadie ejecuta**: código de verdad (no tipos) que tampoco se usa dentro de su propio fichero. Los otros dos grupos de huérfanos —tipos sin importar y exports de más— están más abajo, aparte, porque son ruido conocido y taparían lo importante.`,
  );
  L.push("");

  const tablaHuerfanos = (lista: Fila[], conPorque: boolean) => {
    if (lista.length === 0) {
      L.push("*Ninguno.*");
      L.push("");
      return;
    }
    L.push(
      conPorque
        ? "| Export | Módulo | Qué es (su docblock) | Por qué está clasificado así |"
        : "| Export | Módulo | Qué es (su docblock) | ¿Tiene test? |",
    );
    L.push(conPorque ? "|---|---|---|---|" : "|---|---|---|---|");
    for (const f of lista.sort((a, b) => a.clave.localeCompare(b.clave))) {
      const doc = f.exp.doc ? esc(f.exp.doc) : "*sin documentar*";
      const v = veredictos[f.clave];
      const ultima = conPorque
        ? v
          ? `${esc(v.porque)} *(${v.fecha})*`
          : "—"
        : f.test.length > 0
          ? "sí"
          : "no";
      L.push(
        `| ${enc(f.exp.nombre)} | ${enc(f.modulo.rel)}:${f.exp.linea} | ${doc} | ${ultima} |`,
      );
    }
    L.push("");
  };

  L.push(`### 1. Sin llamante, y es doctrina del entrenador — trabajo pendiente, no basura (${hDoctrina.length})`);
  L.push("");
  tablaHuerfanos(hDoctrina, true);

  L.push(`### 2. Sin llamante y candidato a borrar (${hBasura.length})`);
  L.push("");
  tablaHuerfanos(hBasura, true);

  L.push(`### 3. Sin llamante, sin clasificar todavía (${hSinClasificar.length})`);
  L.push("");
  L.push(
    "Nadie los ha mirado uno a uno. **No dan permiso para borrar**: hasta que alguien decida, son desconocidos, no basura.",
  );
  L.push("");
  tablaHuerfanos(hSinClasificar, false);

  if (hEntrada.length > 0) {
    L.push(`### 4. Sin llamante a propósito — puntos de entrada declarados (${hEntrada.length})`);
    L.push("");
    tablaHuerfanos(hEntrada, true);
  }

  // ── El ruido conocido, aparte ──────────────────────────────────────────────
  L.push("### El ruido conocido (aquí abajo para que no tape lo de arriba)");
  L.push("");
  L.push(
    `**Exportados de más (${hSoloDentro.length}).** Nadie los importa, pero sí se usan dentro de su propio fichero: quitarles el \`export\` no cambia nada de lo que hace la app. Limpieza cosmética, no hallazgo.`,
  );
  L.push("");
  if (hSoloDentro.length > 0) {
    L.push(
      hSoloDentro
        .map((f) => `${enc(f.exp.nombre)} <sub>${f.modulo.rel}</sub>`)
        .sort()
        .join(" · "),
    );
    L.push("");
  }
  L.push(
    `**Tipos e interfaces que nadie importa (${hTipos.length}).** En su mayoría son la forma del argumento o del resultado de una server action: TypeScript los comprueba por estructura, así que no hace falta importarlos por su nombre para que sirvan. No son código muerto.`,
  );
  L.push("");

  // ── Solo tests/scripts ─────────────────────────────────────────────────────
  L.push("---");
  L.push("");
  // Módulos ENTEROS a los que la app nunca llama: la unidad que de verdad
  // importa aquí. Un export suelto puede estar exportado solo para que el test
  // lo alcance; un módulo entero sin llamante de app es una pieza sin enchufar.
  const modsSinEnchufar = modulos.filter((m) => {
    const ll = porModulo.get(m.rel)!;
    return !m.entradaNext && ll.app.size === 0 && ll.test.size + ll.script.size > 0;
  });
  // Exports sueltos, en módulos que la app SÍ usa, que solo tocan tests/scripts
  // y que tampoco se usan dentro de su fichero.
  const sueltosSinEnchufar = sinEnchufar.filter(
    (f) => !f.exp.esTipo && !f.exp.usoInterno && !modsSinEnchufar.includes(f.modulo),
  );
  const ayudantesDeTest = sinEnchufar.length - sueltosSinEnchufar.length;

  L.push("## Construido y sin enchufar");
  L.push("");
  L.push(
    "Esto es exactamente *«códigos que dejamos hechos pero no se conectan»*: código escrito, probado, y que ninguna pantalla ni acción de la app llega a usar.",
  );
  L.push("");
  L.push(
    `### Módulos enteros que la app nunca importa (${modsSinEnchufar.length})`,
  );
  L.push("");
  L.push(
    "Ningún fichero de `app/`, `components/` ni `lib/` los importa: solo los tocan sus tests o algún script de `scripts/`. Son ficheros completos, no exports sueltos.",
  );
  L.push("");
  if (modsSinEnchufar.length === 0) {
    L.push("*Ninguno.*");
    L.push("");
  } else {
    L.push("| Módulo | Qué es (cabecera del fichero) | Exports | Quién lo importa |");
    L.push("|---|---|---:|---|");
    for (const m of modsSinEnchufar) {
      const ll = porModulo.get(m.rel)!;
      const quien = [
        ll.test.size ? `${ll.test.size} test${ll.test.size > 1 ? "s" : ""}` : null,
        ll.script.size ? `${ll.script.size} script${ll.script.size > 1 ? "s" : ""}` : null,
      ]
        .filter(Boolean)
        .join(" + ");
      L.push(
        `| ${enc(m.rel)} | ${m.cabecera ? esc(m.cabecera) : "*sin documentar*"} | ${m.exports.length} | ${quien} |`,
      );
    }
    L.push("");
  }

  L.push(`### Exports sueltos sin enchufar (${sueltosSinEnchufar.length})`);
  L.push("");
  L.push(
    "Viven en módulos que la app **sí** usa, pero a estos en concreto no llega nadie — ni siquiera el resto de su propio fichero.",
  );
  L.push("");
  if (sueltosSinEnchufar.length === 0) {
    L.push("*Ninguno.*");
    L.push("");
  } else {
    L.push("| Export | Módulo | Qué es (su docblock) | Quién lo llama |");
    L.push("|---|---|---|---|");
    for (const f of sueltosSinEnchufar.sort((a, b) => a.clave.localeCompare(b.clave))) {
      const doc = f.exp.doc ? esc(f.exp.doc) : "*sin documentar*";
      const quien = [
        f.test.length ? `${f.test.length} test${f.test.length > 1 ? "s" : ""}` : null,
        f.script.length ? `${f.script.length} script${f.script.length > 1 ? "s" : ""}` : null,
      ]
        .filter(Boolean)
        .join(" + ");
      L.push(`| ${enc(f.exp.nombre)} | ${enc(f.modulo.rel)}:${f.exp.linea} | ${doc} | ${quien} |`);
    }
    L.push("");
  }
  L.push(
    `<sub>Los otros ${ayudantesDeTest} exports que solo tocan tests o scripts **no** son un hallazgo: o están en los módulos de arriba, o son ayudantes que su propio fichero usa y que se exportan para que el test los alcance. Patrón normal.</sub>`,
  );
  L.push("");

  // ── Módulos fuera de alcance ───────────────────────────────────────────────
  L.push("---");
  L.push("");
  L.push(`## Módulos que ninguna ruta de Next alcanza (${modsSinAlcance.length})`);
  L.push("");
  L.push(
    "Comprobación distinta de la de arriba, y más dura: un módulo puede tener llamantes de app y aun así no ejecutarse nunca, si a quien lo llama tampoco lo alcanza nadie. Se calcula recorriendo el grafo de imports desde cada `page.tsx` / `layout.tsx` / `route.ts` del repo.",
  );
  L.push("");
  const extraSinAlcance = modsSinAlcance.filter((m) => !modsSinEnchufar.includes(m));
  if (modsSinAlcance.length === 0) {
    L.push("*Ninguno: todo el dominio cuelga de alguna ruta.*");
    L.push("");
  } else if (extraSinAlcance.length === 0) {
    L.push(
      `Los ${modsSinAlcance.length} son **exactamente los mismos** de «módulos enteros que la app nunca importa». No hay ninguna isla de segundo orden: no existe hoy código de biblioteca que llame a otro código de biblioteca y que a su vez no alcance nadie.`,
    );
    L.push("");
  } else {
    L.push(
      `${modsSinAlcance.length - extraSinAlcance.length} ya salen arriba. Los **${extraSinAlcance.length}** que añade esta comprobación, y solo esta:`,
    );
    L.push("");
    L.push("| Módulo | Qué es (cabecera del fichero) | Exports | Llamantes de app |");
    L.push("|---|---|---:|---:|");
    for (const m of extraSinAlcance) {
      const ll = porModulo.get(m.rel)!;
      L.push(
        `| ${enc(m.rel)} | ${m.cabecera ? esc(m.cabecera) : "*sin documentar*"} | ${m.exports.length} | ${ll.app.size} |`,
      );
    }
    L.push("");
  }

  // ── Sin documentar ─────────────────────────────────────────────────────────
  const modsSinCabecera = modulos.filter((m) => !m.cabecera);
  L.push("---");
  L.push("");
  L.push(`## Módulos sin docblock de cabecera (${modsSinCabecera.length} de ${modulos.length})`);
  L.push("");
  L.push(
    "Nadie puede saber para qué son sin leerlos enteros. Aquí no se rellena la descripción: se marca el hueco.",
  );
  L.push("");
  L.push(modsSinCabecera.map((m) => enc(m.rel)).join(" · ") || "*Ninguno.*");
  L.push("");

  // ── Detalle por módulo ─────────────────────────────────────────────────────
  L.push("---");
  L.push("");
  L.push("## Detalle, módulo a módulo");
  L.push("");
  L.push(
    "Las tres últimas columnas cuentan **ficheros distintos** que importan ese export, no veces. Junto al nombre: **⚠️** = no lo llama nadie y tampoco se usa dentro de su fichero; **·** = no lo importa nadie, pero es un tipo o se usa aquí dentro.",
  );
  L.push("");
  for (const raiz of RAICES_DOMINIO) {
    const ms = modulos.filter((m) => m.raiz === raiz);
    L.push(`### ${enc(raiz)} — ${ETIQUETA_RAIZ[raiz]}`);
    L.push("");
    for (const m of ms) {
      const ll = porModulo.get(m.rel)!;
      const banderas = [
        m.useServer ? "`use server`" : null,
        m.useClient ? "`use client`" : null,
        m.entradaNext ? "entrada de Next" : null,
        alcanzables.has(m.rel) || m.entradaNext ? null : "**no lo alcanza ninguna ruta**",
        viaNamespace.has(m.rel) ? "importado con `import *`" : null,
        soloModulo.has(m.rel) ? "importado dinámicamente" : null,
      ].filter(Boolean);
      L.push(`#### ${enc(m.rel)}`);
      L.push("");
      L.push(m.cabecera ? `${m.cabecera}` : "*Sin docblock de cabecera.*");
      L.push("");
      L.push(
        `<sub>${m.lineas} líneas · ${m.exports.length} export${m.exports.length === 1 ? "" : "s"} · llamantes: ${ll.app.size} de app, ${ll.test.size} de test, ${ll.script.size} de script${banderas.length ? " · " + banderas.join(" · ") : ""}</sub>`,
      );
      L.push("");
      if (m.exports.length === 0) {
        L.push("*Sin exports públicos.*");
        L.push("");
        continue;
      }
      L.push("| Export | Tipo | Qué es (su docblock) | App | Test | Script |");
      L.push("|---|---|---|---:|---:|---:|");
      for (const e of m.exports) {
        const clave = `${m.rel}#${e.nombre}`;
        const l = porExport.get(clave) ?? nuevoLlamantes();
        const cero = l.app.size === 0 && l.test.size === 0 && l.script.size === 0;
        // ⚠️ = nadie lo ejecuta. «·» = exportado de más, pero se usa aquí dentro.
        const marca = !cero || m.entradaNext ? "" : e.esTipo || e.usoInterno ? " ·" : " ⚠️";
        L.push(
          `| ${enc(e.nombre)}${marca} | ${e.clase} | ${e.doc ? esc(e.doc) : "*sin documentar*"} | ${l.app.size} | ${l.test.size} | ${l.script.size} |`,
        );
      }
      L.push("");
    }
  }

  // ── Cómo se regenera ───────────────────────────────────────────────────────
  L.push("---");
  L.push("");
  L.push("## Cómo se vuelve a generar");
  L.push("");
  L.push("```bash");
  L.push("npm run inventario:biblioteca          # reescribe este fichero");
  L.push("npm run inventario:biblioteca:check    # no escribe; falla si está desactualizado");
  L.push("```");
  L.push("");
  L.push("**Cuándo hay que correrlo:**");
  L.push("");
  L.push(
    "- Antes de borrar cualquier cosa de biblioteca por «parece que no se usa» — el censo es la prueba, la impresión no.",
  );
  L.push("- Al cerrar un trabajo que añada o quite módulos en las carpetas del dominio.");
  L.push(
    "- Cuando un export salga en *sin clasificar*: mirarlo y anotar el veredicto en " +
      enc(FICHERO_VEREDICTOS) +
      ". Eso es lo único que se escribe a mano aquí.",
  );
  L.push("");
  L.push(
    "No hace falta `.env`, no toca la base de datos y no llama a ningún LLM: es lectura de código.",
  );
  L.push("");

  return L.join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);
  const censo = censar();

  if (args.includes("--json")) {
    const salida = censo.modulos.map((m) => ({
      modulo: m.rel,
      cabecera: m.cabecera,
      exports: m.exports.map((e) => {
        const ll = censo.porExport.get(`${m.rel}#${e.nombre}`)!;
        return {
          nombre: e.nombre,
          clase: e.clase,
          linea: e.linea,
          doc: e.doc,
          // Las dos que separan «nadie lo ejecuta» de «ruido conocido»: sin
          // ellas, quien lea este JSON cuenta 383 huérfanos donde hay 9. Las
          // usa `lib/salud/comprobaciones/deriva-inventario.ts`.
          esTipo: e.esTipo,
          usoInterno: e.usoInterno,
          llamantes: { app: [...ll.app], test: [...ll.test], script: [...ll.script] },
        };
      }),
      alcanzable: censo.alcanzables.has(m.rel) || m.entradaNext,
      // Next arranca estos ficheros por su cuenta: son ENTRADAS, no huérfanos.
      // Va suelto además de en `alcanzable` porque quien cuenta huérfanos
      // necesita justo esta distinción y no la otra.
      entradaNext: m.entradaNext,
    }));
    process.stdout.write(JSON.stringify(salida, null, 2) + "\n");
    return;
  }

  const md = generarMd(censo, leerVeredictos());
  const destino = path.join(RAIZ, SALIDA_MD);

  if (args.includes("--check")) {
    const actual = fs.existsSync(destino) ? fs.readFileSync(destino, "utf8") : "";
    // La fecha cambia cada día y no es contenido: se compara sin ella (censo-fecha.ts).
    if (sinFechaDelCenso(actual) !== sinFechaDelCenso(md)) {
      console.error(
        `✗ ${SALIDA_MD} está desactualizado. Corre: npm run inventario:biblioteca`,
      );
      process.exit(1);
    }
    console.log(`✓ ${SALIDA_MD} está al día.`);
    return;
  }

  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, md, "utf8");

  const filas = censo.modulos.flatMap((m) =>
    m.exports.map((e) => ({ m, e, ll: censo.porExport.get(`${m.rel}#${e.nombre}`)! })),
  );
  const huerfanos = filas.filter(
    (f) => f.ll.app.size === 0 && f.ll.test.size === 0 && f.ll.script.size === 0 && !f.m.entradaNext,
  );
  const sinEnchufar = filas.filter(
    (f) => f.ll.app.size === 0 && (f.ll.test.size > 0 || f.ll.script.size > 0) && !f.m.entradaNext,
  );
  console.log(`✓ ${SALIDA_MD}`);
  console.log(
    `  ${censo.modulos.length} módulos · ${filas.length} exports · ${huerfanos.length} sin ningún llamante · ${sinEnchufar.length} solo tests/scripts`,
  );
  console.log(
    `  (barridos ${censo.barridos} ficheros del repo, sin .claude/worktrees/)`,
  );
}

main();
