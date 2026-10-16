// Ensambla el paquete .design-system/ a partir de los fragmentos de parts/.
//
// Regla que manda: el CSS de cada previsualizacion lo compila el PROPIO
// Tailwind de la app sobre app/globals.css. Aqui no se escribe ni un color.
//
// Uso:  node .design-system/_build/build.mjs
import { pathToFileURL, fileURLToPath } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

// La raiz del repo se deduce de donde vive este script: .design-system/_build/ -> ../..
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const SCRATCH = HERE;
const PARTS = path.join(HERE, "parts");
const OUT = path.join(REPO, ".design-system");

const GLOBALS = path.join(REPO, "app", "globals.css");

const { compile } = await import(
  pathToFileURL(path.join(REPO, "node_modules/@tailwindcss/node/dist/index.mjs")).href
);


// Las familias reales que carga next/font/google en app/layout.tsx:10-25.
// Es LO ÚNICO del paquete que no sale de globals.css, porque allí
// --font-geist-sans/-mono los inyecta Next en runtime, no el CSS.
const FONT_SHIM = `
/* --------------------------------------------------------------------------
   Lo único que NO sale de app/globals.css.
   globals.css declara --font-sans: var(--font-geist-sans), pero esa variable
   la inyecta next/font/google en runtime (app/layout.tsx:10-25). Aquí se
   redeclara apuntando a las MISMAS familias y pesos que carga la app:
   Geist 400/500/600/700 y Geist Mono 400/500/600.
   -------------------------------------------------------------------------- */
:root {
  --font-geist-sans: "Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-geist-mono: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
}
`;

const GOOGLE_FONTS = `  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap" rel="stylesheet">`;

/**
 * Lee los bloques :root {} y .dark {} de globals.css y devuelve dos mapas
 * token → valor. Los valores que se imprimen en las fichas salen de AQUÍ, no
 * de que yo los copie a mano: si alguien recalibra un color, el paquete lo
 * refleja al regenerarse.
 */
function parseTokens(css) {
  const grab = (selector) => {
    const re = new RegExp(`(^|\\n)${selector}\\s*\\{([\\s\\S]*?)\\n\\}`, "m");
    const m = css.match(re);
    if (!m) throw new Error(`no encuentro el bloque ${selector}`);
    const map = new Map();
    // Fuera comentarios antes de leer declaraciones.
    const clean = m[2].replace(/\/\*[\s\S]*?\*\//g, "");
    for (const d of clean.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      map.set(d[1], d[2].trim());
    }
    return map;
  };
  return { light: grab(":root"), dark: grab("\\.dark") };
}

let TOKENS = null;

const LUCIDE = path.join(REPO, "node_modules", "lucide-react", "dist", "esm", "icons");

/**
 * <ds-icon name="circle-check" class="size-4"></ds-icon>
 * Emite el SVG con la geometría REAL de lucide-react 1.16.0, leída del paquete
 * instalado, y con los atributos por defecto de createLucideIcon. Aquí no se
 * dibuja ningún icono a mano.
 */
async function expandIcons(html) {
  const names = [...html.matchAll(/<ds-icon name="([^"]+)"([^>]*)><\/ds-icon>/g)];
  for (const [full, name, rest] of names) {
    let file = name;
    let src = await readFile(path.join(LUCIDE, `${file}.mjs`), "utf8");
    // Algunos nombres son alias que reexportan a otro icono (Loader2 → LoaderCircle).
    const alias = src.match(/export \{ default \} from '\.\/([^']+)\.mjs';/);
    if (alias) {
      file = alias[1];
      src = await readFile(path.join(LUCIDE, `${file}.mjs`), "utf8");
    }
    const m = src.match(/const __iconNode = (\[[\s\S]*?\]);\n/);
    if (!m) throw new Error(`no puedo leer la geometría de ${name}`);
    // El literal usa claves sin comillas; se normaliza a JSON.
    const json = m[1]
      .replace(/([{,]\s*)([a-zA-Z][a-zA-Z0-9]*)\s*:/g, '$1"$2":')
      .replace(/,(\s*[\]}])/g, "$1");
    const nodes = JSON.parse(json);
    const inner = nodes
      .map(([tag, attrs]) => {
        const a = Object.entries(attrs)
          .filter(([k]) => k !== "key")
          .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${v}"`)
          .join(" ");
        return `<${tag} ${a}/>`;
      })
      .join("");
    const cls = (rest.match(/class="([^"]*)"/) || [, "size-4"])[1];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}">${inner}</svg>`;
    html = html.replace(full, svg);
  }
  return html;
}

/* ---------------------------------------------------------------------------
 * Las tablas cva, COPIADAS LITERALMENTE de su fichero.
 *
 * Se transcriben una sola vez y el expansor compone igual que compone cva en
 * runtime (base + variante + tamaño). Escribir a mano las 48 combinaciones de
 * botón habría garantizado erratas; así, si una cadena está mal, está mal en
 * las 48 a la vez y se ve.
 * ------------------------------------------------------------------------- */

// components/ui/button.tsx:6-44
const BUTTON = {
  base: "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  variant: {
    default: "bg-primary text-primary-foreground hover:bg-primary/90",
    outline:
      "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
    secondary:
      "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
    ghost:
      "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
    destructive:
      "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
    link: "text-primary underline-offset-4 hover:underline",
  },
  size: {
    default:
      "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
    xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
    sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
    lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
    icon: "size-8",
    "icon-xs":
      "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
    "icon-sm":
      "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
    "icon-lg": "size-9",
  },
};

// components/ui/badge.tsx:7-28
const BADGE = {
  base: "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  variant: {
    default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
    secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
    destructive:
      "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
    outline:
      "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
    ghost: "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
    link: "text-primary underline-offset-4 hover:underline",
  },
};

/**
 * <ds-btn variant="ghost" size="sm">Texto</ds-btn>
 * <ds-badge variant="outline">Texto</ds-badge>
 * Componen la clase igual que cva: base + variante + tamaño.
 */
function expandCva(html) {
  html = html.replace(
    /<ds-btn(?:\s+variant="([^"]*)")?(?:\s+size="([^"]*)")?(?:\s+extra="([^"]*)")?>([\s\S]*?)<\/ds-btn>/g,
    (_, variant = "default", size = "default", extra = "", inner) => {
      const v = BUTTON.variant[variant || "default"];
      const s = BUTTON.size[size || "default"];
      if (!v) throw new Error(`variante de botón inexistente: ${variant}`);
      if (!s) throw new Error(`tamaño de botón inexistente: ${size}`);
      return `<button data-slot="button" class="${BUTTON.base} ${v} ${s}${extra ? " " + extra : ""}">${inner}</button>`;
    }
  );
  html = html.replace(
    /<ds-badge(?:\s+variant="([^"]*)")?>([\s\S]*?)<\/ds-badge>/g,
    (_, variant = "default", inner) => {
      const v = BADGE.variant[variant || "default"];
      if (!v) throw new Error(`variante de insignia inexistente: ${variant}`);
      return `<span data-slot="badge" class="${BADGE.base} ${v}">${inner}</span>`;
    }
  );
  return html;
}

/**
 * <ds-tokens prefix="bg">   (una línea por token: `nombre | para qué sirve`)
 * Pinta la muestra con la utilidad REAL del token y escribe al lado el valor
 * literal leído de globals.css, en claro y en oscuro.
 */
function expandTokens(html) {
  return html.replace(
    /<ds-tokens>([\s\S]*?)<\/ds-tokens>/g,
    (_, inner) => {
      const rows = inner
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && l.includes("|"))
        .map((line) => {
          const [name, use] = line.split("|").map((s) => s.trim());
          const light = TOKENS.light.get(name);
          const dark = TOKENS.dark.get(name) ?? light;
          if (!light) throw new Error(`token --${name} no está en :root`);
          const same = light === dark;
          const values = same
            ? `<div>${light}</div><div class="opacity-60">ambos temas</div>`
            : `<div>${light}</div><div class="opacity-60">${dark}</div>`;
          return `        <div class="flex items-center gap-3 border-b border-border py-2.5 last:border-0">
          <div class="size-9 shrink-0 rounded-md bg-${name} ring-1 ring-foreground/10"></div>
          <div class="min-w-0 flex-1">
            <code class="font-mono text-xs font-medium">--${name}</code>
            <p class="mt-0.5 text-xs text-pretty text-muted-foreground">${use}</p>
          </div>
          <div class="shrink-0 text-right font-mono text-[0.6875rem] leading-relaxed text-muted-foreground">${values}</div>
        </div>`;
        });
      return `      <div class="rounded-xl border border-border bg-card px-4 py-1">
${rows.join("\n")}
      </div>`;
    }
  );
}

/**
 * Expande los dos azúcares de autoría de los fragmentos:
 *
 *   <ds-sec name="Button" src="components/ui/button.tsx">…</ds-sec>
 *     → cabecera de sección con su procedencia.
 *
 *   <ds-both>…</ds-both>
 *     → el MISMO marcado pintado dos veces, en claro y en oscuro. Se duplica
 *       aquí y no a mano a propósito: si los dos paneles pudieran divergir,
 *       la comparación entre temas dejaría de probar nada.
 */
async function expand(html) {
  html = await expandIcons(html);
  html = expandCva(html);
  html = expandTokens(html);

  html = html.replace(
    /<ds-sec name="([^"]*)" src="([^"]*)">([\s\S]*?)<\/ds-sec>/g,
    (_, name, src, inner) => `  <section class="mb-14">
      <div class="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
        <h2 class="font-heading text-lg font-medium tracking-tight">${name}</h2>
        <code class="font-mono text-xs text-muted-foreground">${src}</code>
      </div>
${inner}
    </section>`
  );

  html = html.replace(
    /<ds-both>([\s\S]*?)<\/ds-both>/g,
    (_, inner) => `      <div class="grid gap-3 lg:grid-cols-2">
        <div class="rounded-xl border border-border bg-background p-5">
          <p class="mb-4 font-mono text-[0.6875rem] tracking-widest text-muted-foreground uppercase">Claro</p>
${inner}
        </div>
        <div class="dark">
          <div class="h-full rounded-xl border border-border bg-background p-5 text-foreground">
            <p class="mb-4 font-mono text-[0.6875rem] tracking-widest text-muted-foreground uppercase">Oscuro</p>
${inner}
          </div>
        </div>
      </div>`
  );

  return html;
}

/** Extrae los candidatos de clase de los atributos class="..." del HTML. */
function candidatesFrom(html) {
  const out = new Set();
  for (const m of html.matchAll(/class="([^"]*)"/g)) {
    for (const c of m[1].split(/\s+/)) if (c) out.add(c);
  }
  return [...out];
}

/** Envuelve un fragmento en el shell común de una tarjeta del sistema. */
function shell({ group, title, subtitle, source, body, css }) {
  return `<!-- @dsCard group="${group}" -->
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
${GOOGLE_FONTS}
  <style>
${css}
${FONT_SHIM}  </style>
</head>
<body class="bg-background text-foreground font-sans">
  <main class="mx-auto max-w-5xl px-6 py-10">
    <header class="mb-8 border-b border-border pb-6">
      <p class="mb-2 font-mono text-xs tracking-widest text-muted-foreground uppercase">${group}</p>
      <h1 class="font-heading text-2xl font-medium tracking-tight">${title}</h1>
      <p class="mt-2 max-w-2xl text-sm text-muted-foreground">${subtitle}</p>
      <p class="mt-3 font-mono text-xs text-muted-foreground">Origen: ${source}</p>
    </header>
${body}
  </main>
</body>
</html>
`;
}

const meta = JSON.parse(await readFile(path.join(SCRATCH, "meta.json"), "utf8"));

const globalsCss = await readFile(GLOBALS, "utf8");
TOKENS = parseTokens(globalsCss);
const allCandidates = new Set();
const results = [];

for (const entry of meta.files) {
  const fragPath = path.join(PARTS, entry.part);
  if (!existsSync(fragPath)) {
    console.log(`[skip] falta ${entry.part}`);
    continue;
  }
  const body = await expand(await readFile(fragPath, "utf8"));

  // 1er pase: shell sin CSS, para recoger TODOS los candidatos (los del
  // fragmento y los del propio shell).
  const dry = shell({ ...entry, body, css: "" });
  const cands = candidatesFrom(dry);
  cands.forEach((c) => allCandidates.add(c));

  const compiler = await compile(globalsCss, {
    base: path.dirname(GLOBALS),
    from: GLOBALS,
    onDependency: () => {},
  });
  const css = compiler.build(cands);

  const finalHtml = shell({ ...entry, body, css });
  const dest = path.join(OUT, entry.out);
  await writeFile(dest, finalHtml, "utf8");
  results.push({ out: entry.out, bytes: Buffer.byteLength(finalHtml), classes: cands.length, cssBytes: Buffer.byteLength(css) });
}

// styles.css del paquete: los tokens + TODAS las utilidades que usa el sistema.
const full = await compile(globalsCss, {
  base: path.dirname(GLOBALS),
  from: GLOBALS,
  onDependency: () => {},
});
const fullCss = full.build([...allCandidates]);
await writeFile(
  path.join(OUT, "styles.css"),
  `/* ---------------------------------------------------------------------------
 * styles.css — GENERADO. No editar a mano.
 *
 * Compilado por el propio Tailwind v4 de la app (@tailwindcss/node 4.3.0)
 * tomando app/globals.css como entrada, con los candidatos de clase de las
 * 11 previsualizaciones de este paquete. Cada valor de aquí es el que sirve
 * la app: ningún color, radio ni tamaño está escrito a mano.
 *
 * Regenerar: ver readme.md § Cómo se generó.
 * --------------------------------------------------------------------------- */
${fullCss}
${FONT_SHIM}`,
  "utf8"
);

/* ---------------------------------------------------------------------------
 * theme.json — se ARMA con los mapas leídos de globals.css. Ningún valor de
 * este fichero está escrito a mano.
 * ------------------------------------------------------------------------- */
const pick = (names) =>
  Object.fromEntries(
    names.map((n) => [
      n,
      { light: TOKENS.light.get(n), dark: TOKENS.dark.get(n) ?? TOKENS.light.get(n) },
    ])
  );

const shadcnTokens = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground",
  "primary", "primary-foreground", "secondary", "secondary-foreground", "muted",
  "muted-foreground", "accent", "accent-foreground", "destructive", "border", "input", "ring",
  "chart-1", "chart-2", "chart-3", "chart-4", "chart-5",
  "sidebar", "sidebar-foreground", "sidebar-primary", "sidebar-primary-foreground",
  "sidebar-accent", "sidebar-accent-foreground", "sidebar-border", "sidebar-ring",
];
const disciplines = ["discipline-natacion", "discipline-ciclismo", "discipline-carrera"];
const zones = Array.from({ length: 8 }, (_, i) => `zone-z${i + 1}`);
const phases = ["phase-base", "phase-build", "phase-peak", "phase-taper", "phase-maintenance", "phase-transition"];
const agents = Array.from({ length: 6 }, (_, i) => `agent-${i + 1}`);

const radius = TOKENS.light.get("radius");
const theme = {
  $comment:
    "GENERADO desde app/globals.css. No editar a mano: se regenera y se pierde. Ver readme.md § Cómo se generó.",
  name: "Entrenos online",
  source: {
    tokens: "app/globals.css",
    fonts: "app/layout.tsx",
    components: "components/ui/ (23 componentes, sobre @base-ui/react 1.5)",
  },
  themes: ["light", "dark"],
  darkSelector: ".dark",
  font: {
    sans: { token: "--font-sans", value: "var(--font-geist-sans)", family: "Geist", weights: [400, 500, 600, 700] },
    mono: { token: "--font-mono", value: "var(--font-geist-mono)", family: "Geist Mono", weights: [400, 500, 600] },
    heading: { token: "--font-heading", value: "var(--font-geist-sans)", family: "Geist", alias: "--font-sans" },
    usedSizes: ["text-xs", "text-[0.8rem]", "text-sm", "text-base"],
    usedWeights: ["font-medium"],
  },
  radius: {
    base: radius,
    scale: {
      sm: `calc(${radius} * 0.6)`,
      md: `calc(${radius} * 0.8)`,
      lg: radius,
      xl: `calc(${radius} * 1.4)`,
      "2xl": `calc(${radius} * 1.8)`,
      "3xl": `calc(${radius} * 2.2)`,
      "4xl": `calc(${radius} * 2.6)`,
    },
  },
  layout: {
    sidebarWidth: TOKENS.light.get("sidebar-width"),
    headerHeight: TOKENS.light.get("header-height"),
  },
  color: pick(shadcnTokens),
  domain: {
    $comment:
      "Paletas propias de esta app, no de shadcn. Zonas y fases valen igual en ambos temas salvo zone-z8.",
    discipline: pick(disciplines),
    zone: pick(zones),
    phase: pick(phases),
    agent: pick(agents),
  },
  alias: {
    "--color-brand": {
      $comment:
        "Sin valor propio: sólo existe en @theme inline como var(--primary) (globals.css:137).",
      value: "var(--primary)",
    },
  },
};
await writeFile(path.join(OUT, "theme.json"), JSON.stringify(theme, null, 2) + "\n", "utf8");

console.table(results);
console.log("styles.css:", Buffer.byteLength(fullCss), "bytes ·", allCandidates.size, "clases");
