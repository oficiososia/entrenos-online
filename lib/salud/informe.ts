/**
 * EL INFORME — el mismo contenido para la consola y para el fichero.
 *
 * La pantalla es la que él va a mirar (*«él revisa en la interfaz, no en el
 * diff»*), pero un informe que SOLO salga por consola no le sirve de nada y uno
 * que solo esté en la pantalla no sirve para un fallo de la tarea programada.
 * Por eso el texto se genera una vez, aquí, y se usa en los dos sitios.
 *
 * Tres cosas que nunca faltan en una línea de este informe:
 *   · la POBLACIÓN (el denominador y de qué está hecho),
 *   · la FECHA de la medida,
 *   · y si algo NO se pudo medir, dicho como fallo y no como cero.
 *
 * Módulo PURO.
 */
import type { Cambio } from "./comparar";
import { porGravedad, resumen } from "./comparar";
import type { Pasada, Resultado } from "./tipos";
import { proporcion } from "./tipos";

const MARCA: Record<Cambio["direccion"], string> = {
  rota: "✗ ROTA",
  empeora: "▲ EMPEORA",
  nueva: "· nueva",
  cambia: "~ se mueve",
  "se-arregla": "↺ vuelve",
  mejora: "▼ mejora",
  igual: "= igual",
};

function fecha(iso: string): string {
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

/** El informe para la consola. Devuelve las líneas ya montadas. */
export function informeDeConsola(pasada: Pasada, cambios: readonly Cambio[]): string {
  const L: string[] = [];
  const r = resumen(cambios);
  L.push("");
  L.push("=".repeat(96));
  L.push(`SALUD · ${fecha(pasada.cuando)} · ${pasada.donde}${pasada.commit ? ` · ${pasada.commit}` : ""}`);
  L.push("=".repeat(96));
  L.push(
    `${r.empeora} empeoran · ${r.rota} sin poder medir · ${r.mejora} mejoran · ` +
      `${r.cambia} se mueven (no se juzgan) · ${r.igual} igual · ${r.nueva} nuevas`,
  );
  L.push("");

  for (const c of porGravedad(cambios)) {
    L.push(`${MARCA[c.direccion].padEnd(11)} ${c.titulo}`);
    L.push(`            ${c.frase}`);
    // `cambia` también enseña sus muestras. No es un adorno: las 4 piezas de
    // doctrina sin enchufar dejaron de ser `empeora` el 2026-09-21 —era el
    // suelo el que se movía, no ellas— y perder aquí sus nombres sería taparlas.
    // Dejan de tumbar el build; NO dejan de estar señaladas.
    if (c.direccion !== "mejora" && c.direccion !== "igual" && c.direccion !== "se-arregla") {
      for (const m of (c.ahora?.muestras ?? []).slice(0, 5)) L.push(`              · ${m}`);
    }
  }

  const rotas = pasada.resultados.filter((x) => x.estado === "rota");
  if (rotas.length > 0) {
    L.push("");
    L.push("NO SE PUDO MEDIR (que no es lo mismo que estar bien):");
    for (const x of rotas) L.push(`  ✗ ${x.titulo} — ${x.fallo}`);
  }
  L.push("");
  return L.join("\n");
}

function filaDeMedida(c: Cambio): string {
  const m = c.ahora;
  if (!m) return `| ${MARCA[c.direccion]} | ${c.titulo} | — | — | ${c.frase} |`;
  const p = proporcion(m);
  const ahora = `**${m.n}** de ${m.poblacion.n}${p === null ? "" : ` (${(p * 100).toFixed(1)}%)`}`;
  const antes = c.antes
    ? `${c.antes.n} de ${c.antes.poblacion.n}`
    : c.direccion === "nueva"
      ? "—"
      : "?";
  return `| ${MARCA[c.direccion]} | ${c.titulo} | ${ahora} | ${antes} | ${m.poblacion.que} |`;
}

/** Lo que existe pero NO se ha medido en esta pasada. */
export interface SinCorrer {
  titulo: string;
  clase: string;
  porQueNo: string;
}

/**
 * El informe legible que se guarda en `docs/salud/SALUD.md`.
 *
 * `sinCorrer` no es decorativo: una comprobación que existe y no se ha lanzado
 * tiene que verse, o el informe daría a entender que se comprobó todo.
 */
export function informeMd(
  pasada: Pasada,
  cambios: readonly Cambio[],
  sinCorrer: readonly SinCorrer[] = [],
): string {
  const L: string[] = [];
  const r = resumen(cambios);
  L.push("# Salud de la app — última pasada");
  L.push("");
  L.push("> **Generado. No lo edites a mano.** Lo escribe `npm run salud`.");
  L.push(">");
  L.push(
    `> Pasada del **${fecha(pasada.cuando)}**, lanzada desde **${pasada.donde}**` +
      `${pasada.commit ? `, sobre el commit \`${pasada.commit}\`` : ""}.`,
  );
  L.push("");
  L.push(
    "La señal no es el número: es que **empeore**. Cada fila se compara con la pasada " +
      "anterior, no con un objetivo. Y cada número lleva su población, porque una cifra " +
      "sin denominador no es una medida.",
  );
  L.push("");
  L.push(
    `**${r.empeora} empeoran · ${r.rota} no se pudieron medir · ${r.mejora} mejoran · ` +
      `${r.cambia} se mueven (no se juzgan) · ${r.igual} siguen igual · ${r.nueva} nuevas.**`,
  );
  L.push("");

  const ordenados = porGravedad(cambios);
  L.push("| | qué se mide | ahora | antes | sobre qué población |");
  L.push("|---|---|---|---|---|");
  for (const c of ordenados) L.push(filaDeMedida(c));
  L.push("");

  const dignosDeMirar = ordenados.filter(
    (c) => c.direccion === "empeora" || c.direccion === "rota",
  );
  if (dignosDeMirar.length > 0) {
    L.push("## Lo que hay que mirar");
    L.push("");
    for (const c of dignosDeMirar) {
      L.push(`### ${c.titulo}`);
      L.push("");
      L.push(c.frase);
      L.push("");
      for (const m of (c.ahora?.muestras ?? []).slice(0, 10)) L.push(`- \`${m}\``);
      if ((c.ahora?.muestras ?? []).length > 0) L.push("");
    }
  }

  // SEÑALADO NO ES LO MISMO QUE ROTO, y las dos cosas tienen que verse.
  //
  // Las 4 piezas de doctrina escrita y sin enchufar llevaban desde el 29-ago
  // tumbando el build sin que hubiera aparecido ni una quinta: lo que se movía
  // era el censo. Al dejar de ser `empeora` corrían el riesgo de desaparecer
  // del informe, que es justo cómo un problema conocido se convierte en un
  // problema olvidado. Aquí siguen, con nombre y apellidos, sin poner nada rojo.
  const señalados = ordenados.filter(
    (c) => c.direccion === "cambia" && (c.ahora?.muestras ?? []).length > 0,
  );
  if (señalados.length > 0) {
    L.push("## Sigue señalado, aunque no sea una regresión");
    L.push("");
    L.push(
      "Se mueve el porcentaje y **no** la cuenta de lo que está mal — o las dos lecturas " +
        "se contradicen. Se enseña para que no se olvide; no hace fallar nada.",
    );
    L.push("");
    for (const c of señalados) {
      L.push(`### ${c.titulo}`);
      L.push("");
      L.push(c.frase);
      L.push("");
      for (const m of (c.ahora?.muestras ?? []).slice(0, 10)) L.push(`- \`${m}\``);
      L.push("");
    }
  }

  L.push("## Qué corre, de qué clase y qué cuesta");
  L.push("");
  L.push("| comprobación | clase | tardó | estado |");
  L.push("|---|---|---|---|");
  for (const x of pasada.resultados) L.push(filaDeComprobacion(x));
  for (const s of sinCorrer) {
    L.push(`| ${s.titulo} | \`${s.clase}\` | — | ⏸ **no se ha lanzado** — ${s.porQueNo} |`);
  }
  L.push("");
  L.push(
    "Las tres clases **no se pueden tratar igual**: `codigo` es gratis y corre cuando " +
      "quieras; `lectura` cuesta tiempo y por eso corre periódicamente y se guarda con su " +
      "fecha; `modelo` cuesta **dinero** y solo corre si se le pide a ella sola, diciendo " +
      "antes lo que va a costar.",
  );
  L.push("");
  return L.join("\n");
}

function filaDeComprobacion(x: Resultado): string {
  const n = x.medidas.length;
  const estado =
    x.estado === "rota"
      ? `✗ **no se pudo medir** — ${x.fallo}`
      : `✓ ${n} ${n === 1 ? "medida" : "medidas"}`;
  return `| ${x.titulo} | \`${x.clase}\` | ${(x.duracionMs / 1000).toFixed(1)} s | ${estado} |`;
}
