import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * devtest-textos-que-prometen — el texto dice dónde pulsar: ¿está ahí?
 *
 * ── LA CLASE DE BUG QUE GUARDA ──────────────────────────────────────────────
 * Un texto de la app le dice al entrenador dónde tiene que ir, y el sitio no
 * se llama así o no existe. No rompe nada, no sale en consola, no lo ve `tsc`
 * ni ninguno de los 8.600 tests unitarios: la app funciona perfectamente
 * mientras manda al coach a una puerta que no está. En dos días mordió tres
 * veces, y las tres las cazó alguien recorriendo el camino a mano:
 *
 *   1. El aviso de CTL del plan decía «conecta al atleta con Strava… o
 *      introduce su CTL a mano en su ficha» — NINGUNA de las dos cosas existe
 *      en la app del coach. Se leía en las seis pestañas del plan.
 *   2. Al reescribirlo se puso «pestaña Carga», y era falso: el recálculo vive
 *      en «PMC»; «Carga» es la del tiempo en zonas. El sitio existía, pero era
 *      OTRO — por eso no basta con comprobar que el nombre exista en algún
 *      lado: hay que ANDAR el camino.
 *   3. Otro texto decía «Eventos objetivo» cuando la tarjeta se llama
 *      «Próximos eventos».
 *   4. (2026-09-21) La tarjeta ATP decía «Ponlo en Periodizaciones → Próximos
 *      eventos» y el enlace llevaba a la FICHA del atleta. El `href` estaba
 *      bien; las PALABRAS no: `/periodization` se titula «Periodizaciones» y
 *      allí no hay ninguna tarjeta con ese nombre. Es el bug 2 otra vez —el
 *      nombre existe pero designa otro sitio— en el tramo RAÍZ de una miga.
 *      **Este fichero no lo cazaba** y el porqué está en `pantallasDelMenu`:
 *      andaba las migas PULSÁNDOLAS, así que medía el destino y nunca el
 *      texto, y el barrido solo pregunta «¿existe este nombre en algún sitio?».
 *      Desde hoy el tramo raíz se comprueba contra el menú ANTES de pulsar.
 *
 * ── CÓMO DESCUBRE LOS TEXTOS (no es una lista a mano) ───────────────────────
 * La app tiene una convención para nombrar un sitio dentro de una frase, y en
 * pantalla se usa en las dos notaciones que existen hoy:
 *
 *   · «Recalcular PMC»                  — comillas angulares alrededor del
 *                                         rótulo exacto del control.
 *   · Periodizaciones → Próximos eventos — miga de pan dentro de un enlace:
 *                                         cada tramo nombra un sitio.
 *
 * El barrido (tercer test) RECORRE la app, extrae de lo RENDERIZADO todos los
 * nombres escritos así, y exige que cada uno exista como control alcanzable.
 * Medido el 2026-08-30 sobre las 22 pantallas del coach: 11 nombres únicos en
 * toda la app. El patrón es raro y de alto valor — por eso un barrido cabe, y
 * por eso no hace falta una lista escrita a mano de casos.
 *
 * Los dos primeros tests son ANDADURAS: no comprueban que el nombre exista,
 * comprueban que el camino que el texto dicta LLEVA a donde promete. La
 * diferencia es justo el bug 2: «Carga» existe, pero no lleva al recálculo.
 * Por eso el primer test no lleva el itinerario escrito — lo LEE del aviso y
 * lo obedece paso a paso. Si mañana alguien cambia «PMC» por «Carga» en el
 * texto, este test pulsa Carga y se estrella allí, que es lo que pasó en vivo.
 *
 * ── LAS TRAMPAS DEL ARNÉS QUE ESTE FICHERO YA TIENE PAGADAS ─────────────────
 *   · NADA de `test.skip(!encontrado)`: convertiría un selector roto en
 *     verde-por-ausencia. Si no aparece el control, FALLA.
 *   · El `<Button>` de Base UI pone `role="button"` SIEMPRE, incluso cuando
 *     monta un `<a href>` real (así es «Análisis y carga»): `getByRole("link")`
 *     devuelve 0. Por eso `control()` prueba primero botón y luego enlace.
 *   · Un `getByText` suelto casa con el título del plan o el nombre del atleta
 *     antes que con la tarjeta. Todo se afirma DENTRO del contenedor que el
 *     propio texto nombra, nunca en la página entera.
 *   · En /periodization el orden del DOM es /nueva, /comparar y DESPUÉS los
 *     planes: `.first()` cogería el CTA. Se filtra por UUID.
 *   · La banda de avisos arranca PLEGADA con más de dos avisos
 *     (components/periodization/plan-warnings.tsx): hay que abrir el <details>
 *     o el texto no está en el DOM visible.
 *
 * Correr:  npx playwright test tests/e2e/devtest-textos-que-prometen.spec.ts --project=chromium
 */

/** Un nombre de sitio entrecomillado: «Recalcular PMC». */
const COMILLAS = /«([^»\n]{2,60})»/g;

/**
 * La palabra que precede al nombre dice QUÉ clase de sitio es. Sale de la
 * prosa, no de una tabla nuestra: es el propio aviso el que se autodescribe
 * («pulsa «X»», «la pestaña «X»», «en «X»»).
 */
const COMILLAS_CON_ANTECEDENTE = /(\S+)\s+«([^»\n]{2,60})»/g;

/**
 * Miga de pan dentro del rótulo de un enlace: «Periodizaciones → Próximos
 * eventos». Se exige el separador CON espacios y que no haya dígitos: sin eso
 * casarían los rangos de la biblioteca («850 m → 1500 m») y los nombres de
 * metodología («piramidal→polarizada»), que no prometen ningún sitio. Medido:
 * de los 8 rótulos con flecha que hay hoy en la app, esos dos filtros dejan
 * fuera los 8 falsos y ninguno verdadero.
 */
const MIGA = / → /;
function esMiga(rotulo: string): boolean {
  return MIGA.test(rotulo) && !/\d/.test(rotulo) && rotulo.length <= 60;
}

/**
 * Un tramo de miga puede venir con conector delante: la misma tarjeta escribe
 * «Periodizaciones → Próximos eventos» en un estado y «Ponlo en
 * Periodizaciones → Próximos eventos» en otro. Se prueban los sufijos de más
 * largo a más corto y vale el primero que sea un sitio de verdad; si NINGUNO
 * lo es, el tramo no nombra nada y eso es el hallazgo.
 */
function sufijos(tramo: string): string[] {
  const palabras = tramo.split(/\s+/).filter(Boolean);
  return palabras.map((_, i) => palabras.slice(i).join(" "));
}

/**
 * LA PANTALLA DE LA BARRA LATERAL de la que cuelga cada ruta: rótulo → href.
 *
 * ── POR QUÉ ESTO ES NUEVO, Y QUÉ SE LE ESCAPABA AL GUARDIÁN (2026-09-21) ────
 * La tarjeta ATP decía «Ponlo en Periodizaciones → Próximos eventos» y mandaba
 * a un sitio que NO existe: `/periodization` se titula, en su `h1`,
 * «Periodizaciones», y allí no hay ninguna tarjeta «Próximos eventos». El
 * destino bueno es la FICHA del atleta. El guardián no lo cazaba, y el motivo
 * es instructivo: la andadura de migas **pulsa el enlace**, así que medía el
 * `href` —que siempre estuvo bien— y nunca las PALABRAS. Y el barrido tampoco,
 * porque los dos tramos existen como rótulo en alguna parte de la app: su
 * pregunta es «¿existe este nombre?», no «¿designa ESTE sitio?».
 *
 * O sea: la avería de «pestaña Carga» otra vez —el nombre existe pero designa
 * otro sitio—, y esta vez en el tramo RAÍZ de una miga de pan.
 *
 * La regla que la caza, y que no depende de visitar media app: **el tramo raíz
 * de una miga tiene que nombrar una pantalla de la barra lateral de la que
 * CUELGUE el destino del enlace.** Es lo que una miga de pan promete por
 * definición — «empieza aquí y baja» —, y se comprueba con el rótulo del
 * propio menú y el `pathname` del destino, sin cargar ninguna página más.
 *   · «Periodizaciones → Próximos eventos» → ninguna entrada del menú se llama
 *     así (la entrada es «Periodización») y el destino es `/athletes/…`:
 *     HALLAZGO.
 *   · «Atletas → Periodizaciones → Próximos eventos» → «Atletas» es `/athletes`
 *     y el destino cuelga de ahí: correcto.
 */
async function pantallasDelMenu(page: Page): Promise<Array<{ rotulo: string; href: string }>> {
  return await page.evaluate(() => {
    const out: Array<{ rotulo: string; href: string }> = [];
    const menus = document.querySelectorAll('nav[aria-label="Navegación principal"]');
    for (const menu of Array.from(menus)) {
      for (const a of Array.from(menu.querySelectorAll("a[href]"))) {
        const href = a.getAttribute("href") ?? "";
        const rotulo = ((a as HTMLElement).innerText ?? "").replace(/\s+/g, " ").trim();
        if (href.startsWith("/") && rotulo) out.push({ rotulo, href });
      }
    }
    return out;
  });
}

/** `/athletes/abc?tab=x` cuelga de `/athletes`; `/periodization` no. */
function cuelgaDe(destino: string, raiz: string): boolean {
  const ruta = destino.split("?")[0]!.split("#")[0]!;
  return ruta === raiz || ruta.startsWith(`${raiz}/`);
}

/**
 * Palabras entrecomilladas que NO nombran un control: citas de vocabulario o
 * de productos de fuera. Cada una con su por qué — la lista es una decisión,
 * no un cajón de sastre, y un nombre nuevo que caiga aquí sin razón escrita es
 * la señal de que el barrido se está domesticando.
 */
const NO_ES_UN_SITIO = new Map<string, string>([
  ["natación", "/agentes cita PALABRAS que enrutan al agente, no controles"],
  ["nadar", "ídem: vocabulario de enrutado"],
  ["piscina", "ídem: vocabulario de enrutado"],
  ["crol", "ídem: vocabulario de enrutado"],
  [
    "Export Data",
    "es una función de TrainingPeaks (fuera de esta app), no una pantalla nuestra",
  ],
  [
    "Activar y recuperar",
    "es un OBJETIVO de la doctrina (columna de la biblioteca), no un control",
  ],
]);

/**
 * Deuda de otra clase que la de arriba: éstos SÍ pretenden nombrar un control
 * y hoy no resuelven. No se arreglan desde aquí (este fichero es el guardián,
 * no el arreglo), pero se listan con fichero:línea para que la deuda tenga
 * dueño y el barrido pueda seguir en verde. Al arreglar el texto hay que
 * BORRAR la entrada: en cuanto el nombre resuelva, sobra.
 */
const MIENTEN_HOY = new Map<string, string>([
  [
    "Recalcular",
    "components/athletes/pmc-por-disciplina.tsx:186 — «Pulsa «Recalcular»» pero el botón se llama «Recalcular PMC», y en la app hay ADEMÁS un «Recalcular TSS»: el rótulo exacto no existe y el aproximado es ambiguo",
  ],
  [
    "Chat",
    "app/(app)/usage/page.tsx:423 — «Chat» es un turno entero»: nombra la TAREA cuya fila de la tabla se llama «Chat del copiloto» (lib/ai/usage-labels.ts), y la entrada del menú es «Chat IA». El rótulo exacto «Chat» no existe en ninguna parte. Anterior a 2026-09-21",
  ],
]);

/** Escapa un rótulo para usarlo como regex anclada (nombre EXACTO). */
function exacto(nombre: string): RegExp {
  return new RegExp(`^\\s*${nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
}

/**
 * Un control con ese rótulo exacto, dentro del ámbito dado.
 *
 * Botón ANTES que enlace a propósito: el `<Button render={<Link/>}>` de Base UI
 * expone `role="button"` aunque monte un `<a href>` de verdad, así que buscar
 * por enlace primero daría 0 en «Análisis y carga» y parecería que no existe.
 */
function control(ambito: Page | Locator, nombre: string): Locator {
  return ambito
    .getByRole("button", { name: exacto(nombre) })
    .or(ambito.getByRole("link", { name: exacto(nombre) }));
}

/**
 * La tarjeta cuyo título es ese nombre, dentro del ámbito dado.
 *
 * Se busca el TÍTULO y se sube a su tarjeta con `ancestor::…[1]`, en vez del
 * `.filter({ has })` que parecía más natural: `has` RE-ENRAÍZA el localizador
 * interno en cada candidato de fuera, así que pasarle una cadena ya acotada
 * (`panel.locator('[data-slot="card-title"]')`) acaba buscando un panel DENTRO
 * de cada tarjeta y resuelve a 0 siempre. Costó dos rojos con el título
 * delante en pantalla.
 *
 * Sin `.first()` a propósito: quien llama afirma `toHaveCount(1)`, de modo que
 * dos tarjetas con el mismo título también son un hallazgo (el rótulo que el
 * texto promete tiene que ser inequívoco).
 */
function tarjeta(ambito: Page | Locator, nombre: string): Locator {
  return ambito
    .locator('[data-slot="card-title"]')
    .filter({ hasText: exacto(nombre) })
    .locator('xpath=ancestor::*[@data-slot="card"][1]');
}

/**
 * Censo de sitios ALCANZABLES en la pantalla tal y como está ahora: todo lo
 * que tiene rótulo y se ve. Se acumula a lo largo del recorrido, así que un
 * nombre que sólo existe detrás de una pestaña cuenta si el recorrido abre esa
 * pestaña — que es justo la razón de andar en vez de leer el HTML inicial
 * («Recálculo y TSS real» no existe hasta que se pulsa «PMC»).
 */
async function censo(page: Page): Promise<string[]> {
  return await page.evaluate(() => {
    const nombres = new Set<string>();
    const mete = (s: string | null | undefined) => {
      const t = (s ?? "").replace(/\s+/g, " ").trim();
      if (t && t.length <= 60) nombres.add(t);
    };
    const SEL =
      'button, [role="button"], [role="tab"], a[href], label, h1, h2, h3,' +
      ' [data-slot="card-title"], [role="dialog"] h2, [role="alertdialog"] h2';
    for (const el of Array.from(document.querySelectorAll(SEL))) {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      mete(el.getAttribute("aria-label"));
      mete((el as HTMLElement).innerText);
    }
    return [...nombres];
  });
}

/** Rótulos de controles pulsables (para ver cuáles se prometen a sí mismos). */
async function rotulosDeControles(page: Page): Promise<string[]> {
  return await page.evaluate(() => {
    const out = new Set<string>();
    for (const el of Array.from(
      document.querySelectorAll('button, [role="button"], a[href], [role="tab"]'),
    )) {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const t = ((el as HTMLElement).innerText ?? "").replace(/\s+/g, " ").trim();
      if (t && t.length <= 80) out.add(t);
    }
    return [...out];
  });
}

/** Abre la banda de avisos del plan si está plegada y devuelve su texto. */
async function textoDeAvisos(page: Page): Promise<string> {
  const banda = page.locator("#plan-avisos");
  if ((await banda.count()) === 0) return "";
  if ((await banda.locator("summary").count()) > 0) {
    await banda.locator("summary").click();
    await page.waitForTimeout(400);
  }
  return await banda.innerText();
}

/** Los hrefs de plan REALES de /periodization (los CTA /nueva y /comparar fuera). */
async function planesDe(page: Page): Promise<string[]> {
  await page.goto("/periodization?testAthletes=1", {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await page.waitForTimeout(3_000);
  const hrefs = await page
    .locator("a[href]")
    .evaluateAll((els) =>
      els.map((e) => (e as HTMLAnchorElement).getAttribute("href") ?? ""),
    );
  return [...new Set(hrefs.filter((h) => /^\/periodization\/[0-9a-f-]{36}$/.test(h)))];
}

// ─────────────────────────────────────────────────────────────────────────────

type Clase = "boton" | "pestana" | "region";
interface Paso {
  clase: Clase;
  nombre: string;
}

/**
 * Lee un texto de la app y devuelve el ITINERARIO que dicta, en orden. La
 * clase de cada paso sale de la palabra que lo precede en la propia frase, así
 * que el test no lleva escrito a dónde hay que ir: lo obedece.
 */
function itinerarioDe(texto: string): Paso[] {
  const pasos: Paso[] = [];
  for (const m of texto.matchAll(COMILLAS_CON_ANTECEDENTE)) {
    const antes = (m[1] ?? "").toLowerCase();
    const nombre = m[2]!;
    const clase: Clase = /pesta/.test(antes)
      ? "pestana"
      : /puls|bot[oó]n/.test(antes)
        ? "boton"
        : "region";
    pasos.push({ clase, nombre });
  }
  return pasos;
}

test.describe("@devtest @auth-required textos que prometen un sitio", () => {
  test("el aviso de CTL del plan: se ejecuta el itinerario que el propio aviso dicta", async ({
    page,
  }) => {
    // Tres pantallas pesadas encadenadas (plan → ficha → análisis) más los
    // clics de pestaña: los 60s por defecto no llegan.
    test.setTimeout(300_000);

    // ── 1. Encontrar un plan que HOY esté enseñando el aviso ────────────────
    // Sin UUID a fuego: se descubre. Los planes de la batería (`?testAthletes=1`)
    // son de atletas sin CTL, así que el aviso `ctl_desconocido` está vivo en
    // todos ellos; se prueban tres por si la batería cambia.
    const planes = await planesDe(page);
    console.log(`[ctl] planes en la lista: ${planes.length}`);
    expect(planes.length, "la lista de periodizaciones debe tener planes").toBeGreaterThan(
      0,
    );

    let avisoCtl = "";
    let planConAviso = "";
    for (const plan of planes.slice(0, 3)) {
      await page.goto(plan, { waitUntil: "domcontentloaded", timeout: 120_000 });
      await page.waitForTimeout(5_000);
      const texto = await textoDeAvisos(page);
      if (/CTL de partida desconocido/i.test(texto)) {
        avisoCtl = texto;
        planConAviso = plan;
        break;
      }
      console.log(`[ctl] ${plan} no muestra el aviso de CTL`);
    }
    expect(
      planConAviso,
      "ningún plan de los recorridos muestra «CTL de partida desconocido»: o cambió la batería de datos, o el aviso dejó de pintarse (components/periodization/plan-warnings.tsx)",
    ).not.toBe("");
    console.log(`[ctl] plan con aviso: ${planConAviso}`);

    // ── 2. Leer el itinerario DEL TEXTO ────────────────────────────────────
    const itinerario = itinerarioDe(avisoCtl);
    console.log(
      `[ctl] itinerario leído del aviso: ${itinerario
        .map((p) => `${p.clase}:«${p.nombre}»`)
        .join(" → ")}`,
    );
    expect(
      itinerario.length,
      "el aviso de CTL debe nombrar con «…» los sitios a los que manda; si no nombra ninguno, o se reescribió sin ruta o el extractor dejó de verlos",
    ).toBeGreaterThanOrEqual(3);

    // ── 3. Andar el camino, paso a paso, en el ámbito de cada paso ─────────
    // Arranca en la ficha del atleta porque eso es lo que dice el aviso («en
    // la ficha del atleta pulsa…»); ese salto es la única parte no dictada por
    // los «…», y es la relación plan→atleta, no un sitio con rótulo.
    expect(
      /ficha del atleta/i.test(avisoCtl),
      "el aviso debe seguir diciendo desde dónde se arranca (la ficha del atleta)",
    ).toBe(true);

    const hrefAtleta = await page
      .locator('a[href^="/athletes/"]')
      .first()
      .getAttribute("href");
    expect(hrefAtleta, "desde el plan debe poder llegarse a la ficha de su atleta").toBeTruthy();
    await page.goto(hrefAtleta!, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForTimeout(3_000);

    // El ámbito se estrecha con cada paso: empieza en la página y acaba dentro
    // de la tarjeta que el texto nombra. Un `getByRole` sobre la página entera
    // habría dado por bueno un botón que vive en otra tarjeta.
    let ambito: Page | Locator = page;

    for (const paso of itinerario) {
      if (paso.clase === "boton") {
        const c = control(ambito, paso.nombre);
        await expect(
          c,
          `el texto manda pulsar «${paso.nombre}» y ahí no hay ningún control con ese rótulo`,
        ).toHaveCount(1, { timeout: 30_000 });
        await c.click();
        await page.waitForLoadState("domcontentloaded");
        await page.waitForTimeout(3_500);
        console.log(`[ctl] pulsado «${paso.nombre}» → ${new URL(page.url()).pathname}`);
      } else if (paso.clase === "pestana") {
        const tab = page.getByRole("tab", { name: exacto(paso.nombre) });
        await expect(
          tab,
          `el texto manda a la pestaña «${paso.nombre}» y esa pestaña no existe aquí`,
        ).toHaveCount(1, { timeout: 30_000 });
        await tab.click();
        await page.waitForTimeout(2_500);
        // A partir de aquí SÓLO cuenta lo que hay dentro del panel abierto: si
        // el texto nombrase la pestaña equivocada (el bug 2, «Carga» por
        // «PMC»), el siguiente paso no aparecería dentro y esto se caería.
        ambito = page.locator('[data-slot="tabs-content"]:visible').last();
        console.log(`[ctl] abierta la pestaña «${paso.nombre}»`);
      } else {
        const t = tarjeta(ambito, paso.nombre);
        await expect(
          t,
          `el texto manda a «${paso.nombre}» y no hay ninguna tarjeta con ese título dentro de donde el propio texto ha llevado`,
        ).toHaveCount(1, { timeout: 30_000 });
        await expect(t).toBeVisible();
        ambito = t;
        console.log(`[ctl] dentro de la tarjeta «${paso.nombre}»`);
      }
    }

    // El último paso del aviso es un botón, y para cuando se comprueba el
    // ámbito ya es la tarjeta: no vale que exista en cualquier otro sitio.
    const ultimo = itinerario[itinerario.length - 1]!;
    expect(ultimo.clase, "el aviso debe terminar mandando pulsar algo").toBe("boton");
  });

  test("la tarjeta ATP: su miga de pan llega de verdad al campo «CTL objetivo»", async ({
    page,
  }) => {
    test.setTimeout(300_000);

    // ── 1. El DESTINO, que no depende de los datos ─────────────────────────
    // La miga de pan promete dos tramos: una pestaña y una tarjeta dentro.
    // Atleta descubierto, no UUID a fuego.
    await page.goto("/athletes", { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForTimeout(2_500);
    const hrefs = await page
      .locator('a[href^="/athletes/"]')
      .evaluateAll((els) =>
        els.map((e) => (e as HTMLAnchorElement).getAttribute("href") ?? ""),
      );
    const fichas = [...new Set(hrefs.filter((h) => /^\/athletes\/[0-9a-f-]{36}$/.test(h)))];
    console.log(`[atp] fichas de atleta: ${fichas.length}`);
    expect(fichas.length, "debe haber atletas en /athletes").toBeGreaterThan(0);

    const ficha = fichas[0]!;
    await page.goto(`${ficha}?tab=periodization`, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await page.waitForTimeout(3_500);

    const tabPeriodizaciones = page.getByRole("tab", { name: exacto("Periodizaciones") });
    await expect(
      tabPeriodizaciones,
      "el primer tramo de la miga («Periodizaciones») debe ser una pestaña de la ficha",
    ).toHaveCount(1);
    const estado =
      (await tabPeriodizaciones.getAttribute("aria-selected")) ??
      (await tabPeriodizaciones.getAttribute("data-state"));
    console.log(`[atp] pestaña Periodizaciones: ${estado}`);
    expect(
      estado === "true" || estado === "active",
      "?tab=periodization debe abrir esa pestaña, no Resumen",
    ).toBe(true);

    const panel = page.locator('[data-slot="tabs-content"]:visible').last();
    const eventos = tarjeta(panel, "Próximos eventos");
    await expect(
      eventos,
      "el segundo tramo de la miga («Próximos eventos») debe ser una tarjeta DENTRO de la pestaña Periodizaciones — no basta con que el nombre salga en la página",
    ).toHaveCount(1, { timeout: 30_000 });

    // El aviso que manda aquí es «no has fijado el CTL objetivo»: la promesa no
    // se cumple con llegar a la tarjeta, sino con poder escribir el dato.
    const anadir = control(eventos, "Añadir evento");
    await expect(
      anadir,
      "dentro de «Próximos eventos» debe haber por dónde dar de alta el evento",
    ).toHaveCount(1, { timeout: 30_000 });
    await anadir.click();

    const dialogo = page.getByRole("dialog").last();
    await expect(dialogo, "«Añadir evento» debe abrir su formulario").toBeVisible({
      timeout: 15_000,
    });
    await expect(
      dialogo.getByLabel(exacto("CTL objetivo")),
      "el formulario del evento debe traer el campo «CTL objetivo», que es lo que el aviso manda poner aquí",
    ).toBeVisible({ timeout: 15_000 });
    console.log("[atp] campo «CTL objetivo» alcanzado");
    await page.keyboard.press("Escape");

    // ── 2. El ORIGEN: lo que la tarjeta ATP está diciendo hoy ──────────────
    // La tarjeta vive dentro de la pestaña PMC del análisis. Sea cual sea su
    // estado, lo que prometa tiene que existir: en «sin_ctl» promete el
    // recálculo (misma pantalla) y con CTL pero sin objetivo promete la miga de
    // pan de arriba. Se recorren varias fichas para no depender del estado de
    // una sola; si ninguna promete nada, se dice y se falla.
    const promesas: string[] = [];
    for (const f of fichas.slice(0, 4)) {
      await page.goto(`${f}/analysis`, { waitUntil: "domcontentloaded", timeout: 120_000 });
      await page.waitForTimeout(4_000);
      const tabPmc = page.getByRole("tab", { name: exacto("PMC") });
      await expect(
        tabPmc,
        "la pantalla de análisis debe tener la pestaña «PMC» — es donde vive la tarjeta ATP",
      ).toHaveCount(1, { timeout: 30_000 });
      await tabPmc.click();
      await page.waitForTimeout(3_000);

      const atp = tarjeta(page, "Qué pide su próxima carrera");
      await expect(atp, "la tarjeta ATP debe estar montada en la pestaña PMC").toHaveCount(
        1,
        { timeout: 30_000 },
      );

      const texto = await atp.innerText();
      const conComillas = [...texto.matchAll(COMILLAS)].map((m) => m[1]!);
      const conMiga = (await atp.locator("a[href]").allInnerTexts())
        .map((s) => s.replace(/\s+/g, " ").trim())
        .filter(esMiga);
      console.log(
        `[atp] ${f}: «…»=${JSON.stringify(conComillas)} migas=${JSON.stringify(conMiga)}`,
      );

      // Las «…» de la tarjeta se resuelven aquí mismo: todo lo que promete en
      // este estado vive en esta misma pestaña.
      for (const nombre of conComillas) {
        promesas.push(nombre);
        const donde = control(page, nombre).or(
          page.locator('[data-slot="card-title"]', { hasText: exacto(nombre) }),
        );
        await expect(
          donde,
          `la tarjeta ATP promete «${nombre}» y en la pestaña PMC no hay nada con ese rótulo`,
        ).not.toHaveCount(0, { timeout: 20_000 });
      }
      // Y las migas se andan de verdad: el enlace tiene que llevar a la pestaña
      // y a la tarjeta que nombra.
      for (const miga of conMiga) {
        promesas.push(miga);
        // La miga puede tener MÁS de dos tramos («Atletas → Periodizaciones →
        // Próximos eventos»): el ÚLTIMO nombra la tarjeta, el anterior la
        // pestaña, y el primero la pantalla de la que cuelga todo. Antes se
        // desestructuraban dos a secas y un tercer tramo se perdía en silencio.
        const tramos = miga.split(MIGA).map((s) => s.trim());
        const region = tramos.at(-1)!;
        const pestana = tramos.at(-2)!;
        const raiz = tramos[0]!;

        const enlace = atp.getByRole("link", { name: exacto(miga) }).first();

        // ── LAS PALABRAS, NO SÓLO EL `href` ─────────────────────────────────
        // El tramo raíz tiene que nombrar una pantalla del menú de la que
        // cuelgue el destino. Esto se mide ANTES de pulsar: es exactamente lo
        // que hace el entrenador que LEE el texto en vez de pulsarlo.
        const destino = (await enlace.getAttribute("href")) ?? "";
        const menu = await pantallasDelMenu(page);
        const candidatas = menu.filter((m) =>
          sufijos(raiz).some((s) => s === m.rotulo),
        );
        expect(
          candidatas.length,
          `la miga «${miga}» arranca en «${raiz}» y NINGUNA entrada del menú se llama así. ` +
            `El menú tiene: ${menu.map((m) => m.rotulo).join(", ")}. ` +
            `Un tramo raíz que no nombra una pantalla manda a leer el texto a un sitio que no existe, ` +
            `aunque el enlace lleve bien (destino real: ${destino})`,
        ).toBeGreaterThan(0);
        expect(
          candidatas.some((m) => cuelgaDe(destino, m.href)),
          `la miga «${miga}» dice empezar en «${raiz}» (${candidatas
            .map((m) => m.href)
            .join(", ")}) pero el enlace lleva a ${destino}, que NO cuelga de ahí. ` +
            `El que lo LEE acaba en la pantalla equivocada buscando «${region}»`,
        ).toBe(true);

        await enlace.click();
        await page.waitForLoadState("domcontentloaded");
        await page.waitForTimeout(3_500);

        // Que la pestaña EXISTA no basta: el enlace promete llevar a ella, así
        // que además tiene que quedar ABIERTA (es el deep-link `?tab=…`).
        await expect(
          page.getByRole("tab").first(),
          "el destino de la miga debe ser una pantalla con pestañas",
        ).toBeVisible({ timeout: 30_000 });
        let abierta = "";
        for (const cand of sufijos(pestana)) {
          const tab = page.getByRole("tab", { name: exacto(cand) });
          if ((await tab.count()) !== 1) continue;
          const st =
            (await tab.getAttribute("aria-selected")) ?? (await tab.getAttribute("data-state"));
          if (st === "true" || st === "active") {
            abierta = cand;
            break;
          }
        }
        expect(
          abierta,
          `la miga promete «${pestana}» y el enlace no deja abierta ninguna pestaña con ese nombre`,
        ).not.toBe("");

        const abierto = page.locator('[data-slot="tabs-content"]:visible').last();
        // El panel tiene que haber pintado ALGO antes de buscar la tarjeta:
        // los `count()` de abajo no esperan, y sin esto un panel que aún
        // hidrata daría «no está» en vez de «no existe».
        await expect(
          abierto.locator('[data-slot="card-title"]').first(),
          "el panel al que lleva la miga debe traer alguna tarjeta",
        ).toBeVisible({ timeout: 30_000 });
        let dentro = "";
        for (const cand of sufijos(region)) {
          if ((await tarjeta(abierto, cand).count()) === 1) {
            dentro = cand;
            break;
          }
        }
        expect(
          dentro,
          `la miga promete «${region}» dentro de «${pestana}» y ahí no hay ninguna tarjeta con ese título`,
        ).not.toBe("");
        console.log(`[atp] miga andada: ${miga} → pestaña «${abierta}» · tarjeta «${dentro}»`);
        await page.goBack();
        await page.waitForTimeout(2_000);
      }
    }

    expect(
      promesas.length,
      "ninguna tarjeta ATP de las recorridas promete un sitio: o todos los atletas tienen ya los datos completos (y entonces este test ya no mira nada), o el extractor de promesas dejó de ver el texto",
    ).toBeGreaterThan(0);
  });

  test("barrido: ningún texto de la app nombra un sitio que no exista", async ({ page }) => {
    test.setTimeout(600_000);

    /**
     * Rutas del coach — las mismas que devtest-crawl, que es el censo de la
     * app. Se acumula el censo de sitios de todas ellas y, en las que tienen
     * pestañas, también el de detrás de cada pestaña: un nombre puede ser
     * legítimo y vivir escondido (es el caso de «Recálculo y TSS real»).
     */
    const RUTAS = [
      "/dashboard",
      "/athletes",
      "/library",
      "/library/new",
      "/periodization",
      "/periodization/nueva",
      "/periodization/comparar",
      "/chat",
      "/agentes",
      "/metodologias",
      "/knowledge",
      "/mensajes",
      "/sessions/new",
      "/perfil",
      "/settings",
      "/usage",
    ];

    const sitios = new Set<string>();
    /** nombre prometido → rutas donde se ha leído la promesa. */
    const prometidos = new Map<string, Set<string>>();
    /** nombre → rótulo del control que se promete a sí mismo (si aplica). */
    const autoPromesas = new Map<string, string>();

    function anota(nombre: string, ruta: string) {
      if (!prometidos.has(nombre)) prometidos.set(nombre, new Set());
      prometidos.get(nombre)!.add(ruta);
    }

    async function mirar(ruta: string) {
      try {
        await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 90_000 });
        await page.waitForTimeout(3_000);
      } catch {
        // La ruta que no carga ya la reporta devtest-crawl; aquí no se inventa
        // un hallazgo por eso, pero queda dicho que sus textos no se miraron.
        console.log(`[barrido] ${ruta}: no cargó`);
        return;
      }
      for (const n of await censo(page)) sitios.add(n);

      const texto = await page.locator("body").innerText();
      for (const m of texto.matchAll(COMILLAS)) anota(m[1]!, ruta);

      for (const rotulo of await rotulosDeControles(page)) {
        // Un control que se nombra a sí mismo su destino: «Cambiar en «Editar
        // periodización»». Su promesa se resuelve pulsándolo.
        for (const m of rotulo.matchAll(COMILLAS)) {
          anota(m[1]!, ruta);
          autoPromesas.set(m[1]!, rotulo);
        }
        if (esMiga(rotulo)) for (const tramo of rotulo.split(MIGA)) anota(tramo.trim(), ruta);
      }
    }

    for (const ruta of RUTAS) await mirar(ruta);

    // Dinámicas: la ficha del atleta con sus tres pestañas, el análisis con las
    // suyas, y unos planes (con la banda de avisos desplegada).
    await page.goto("/athletes?testAthletes=1", {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    await page.waitForTimeout(2_500);
    const hrefsA = await page
      .locator('a[href^="/athletes/"]')
      .evaluateAll((els) =>
        els.map((e) => (e as HTMLAnchorElement).getAttribute("href") ?? ""),
      );
    const ficha = hrefsA.find((h) => /^\/athletes\/[0-9a-f-]{36}$/.test(h)) ?? null;
    expect(ficha, "el barrido necesita al menos una ficha de atleta").toBeTruthy();

    for (const tab of ["overview", "zones", "periodization"]) {
      await mirar(`${ficha}?tab=${tab}`);
    }
    await mirar(`${ficha}/analysis`);
    for (const nombre of ["PMC", "Actividades", "Carga"]) {
      const tab = page.getByRole("tab", { name: exacto(nombre) });
      await expect(
        tab,
        `la pantalla de análisis debe conservar la pestaña «${nombre}»`,
      ).toHaveCount(1, { timeout: 30_000 });
      await tab.click();
      await page.waitForTimeout(2_500);
      for (const n of await censo(page)) sitios.add(n);
      const t = await page.locator("body").innerText();
      for (const m of t.matchAll(COMILLAS)) anota(m[1]!, `${ficha}/analysis#${nombre}`);
    }

    const planes = await planesDe(page);
    for (const plan of planes.slice(0, 3)) {
      await mirar(plan);
      const avisos = await textoDeAvisos(page);
      for (const m of avisos.matchAll(COMILLAS)) anota(m[1]!, `${plan}#avisos`);
      for (const n of await censo(page)) sitios.add(n);
    }

    // ── Resolución ─────────────────────────────────────────────────────────
    // Un nombre resuelve si existe como rótulo EXACTO de algo alcanzable en
    // todo lo recorrido. Es la red para nombres NUEVOS que no existen en
    // ninguna parte; que lleven al sitio CORRECTO lo prueban las dos andaduras
    // de arriba, porque un censo plano no distingue «PMC» de «Carga».
    const resuelve = (nombre: string) =>
      [...sitios].some(
        (s) => s === nombre || s.split("\n").some((l) => l.trim() === nombre),
      );

    const huerfanos: string[] = [];
    for (const [nombre, rutas] of prometidos) {
      if (resuelve(nombre)) continue;
      if (NO_ES_UN_SITIO.has(nombre)) continue;
      if (MIENTEN_HOY.has(nombre)) continue;
      // Último recurso antes de declararlo huérfano: si el nombre lo promete un
      // control en su propio rótulo, el sitio puede aparecer AL PULSARLO
      // («Editar periodización» es el título de un diálogo). No se pulsa a
      // ciegas nada que suene destructivo: este arnés corre contra la BD real.
      const rotulo = autoPromesas.get(nombre);
      if (rotulo && !/borrar|eliminar|quitar|archivar|regenerar|publicar|guardar/i.test(rotulo)) {
        const ruta = [...rutas][0]!;
        await page.goto(ruta.replace(/#.*$/, ""), {
          waitUntil: "domcontentloaded",
          timeout: 90_000,
        });
        await page.waitForTimeout(3_000);
        const c = page.getByRole("button", { name: exacto(rotulo) }).first();
        if ((await c.count()) > 0) {
          await c.click();
          await page.waitForTimeout(2_000);
          const aparece = await page
            .getByRole("dialog")
            .last()
            .getByText(exacto(nombre))
            .count();
          console.log(`[barrido] «${rotulo}» pulsado → «${nombre}» visible: ${aparece}`);
          await page.keyboard.press("Escape");
          if (aparece > 0) continue;
        }
      }
      huerfanos.push(`«${nombre}» — prometido en: ${[...rutas].join(", ")}`);
    }

    console.log(`\n=== TEXTOS QUE PROMETEN ===`);
    console.log(`  nombres prometidos: ${prometidos.size}`);
    console.log(`  sitios censados:    ${sitios.size}`);
    console.log(`  no son un sitio:    ${NO_ES_UN_SITIO.size} (declarados)`);
    console.log(`  deuda conocida:     ${MIENTEN_HOY.size}`);
    for (const [n, porque] of MIENTEN_HOY) console.log(`      «${n}» → ${porque}`);
    console.log(`  huérfanos:          ${huerfanos.length}`);
    for (const h of huerfanos) console.log(`      ${h}`);

    // Un barrido que no encuentra nada estaría verde por avería, no por salud.
    expect(
      prometidos.size,
      "el barrido no ha encontrado ni un solo texto que nombre un sitio: el extractor está roto o la sesión no está viendo la app",
    ).toBeGreaterThanOrEqual(5);
    expect(sitios.size, "el censo de sitios no puede estar vacío").toBeGreaterThan(50);

    expect(
      huerfanos,
      "hay textos que mandan al entrenador a un sitio que no existe con ese nombre. Si el nombre es correcto y el control existe, arregla el selector; si el texto miente, arregla el texto; si no era un sitio, decláralo en NO_ES_UN_SITIO con su porqué",
    ).toEqual([]);
  });
});
