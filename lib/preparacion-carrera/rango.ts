/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/rango.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta).
 *
 * UN RANGO TAL COMO SE LEE, en un sitio: «12:30–12:45», «5:11–5:26 /km»,
 * «30–60 g/h». Si los dos extremos salen IGUALES ya escritos (después de
 * redondear: 12:45 y 12:45, «4,0» y «4»), uno solo: «llegada 12:45», nunca
 * «12:45–12:45» (QA 29-nov). Sin el segundo extremo, el primero.
 *
 * Lo usan los formatos del informe (`informe.ts`: `fmtRango`,
 * `fmtRangoDeRitmo`, el tiempo final), las horas del día D (`dia-d.ts`), el
 * horario de la logística (`logistica.ts`), los pasos del ritmo
 * (`estrategia-de-ritmo.ts`, `fmtReloj`) y los pintores del informe en las
 * dos apps. Puro, sin dependencias (para que `dia-d.ts` no tenga que importar
 * `informe.ts`, que ya lo importa a él).
 *
 * Y LA PIEZA QUE UNE UNA CIFRA CON SU UNIDAD (QA 4-dic: «5:36» en una línea y «/km» en la
 * siguiente, «21,1» y «km», «12» y «°C»): con un ESPACIO DURO (U+00A0), que se ve como un
 * espacio y no deja partir la línea. SOLO AL PINTAR (`unidadesPegadas` en un texto,
 * `unidadesPegadasEnElHtml` en un HTML ya pintado): los textos guardados, los marcadores del
 * motor y lo que se compara con ellos (las enmiendas) siguen con el espacio de siempre.
 */

/** El espacio entre una cifra y su unidad: se ve igual que uno normal, pero no parte la línea. */
export const ESPACIO_DURO = "\u00a0";

/**
 * Las unidades que se pegan a su cifra en un texto ya escrito. La más larga primero
 * («km/h» antes que «km», «min» antes que «m»); detrás, ni una letra ni una cifra (que
 * «12 mañanas» o «3 metros» no cuenten).
 */
const UNIDAD_DETRAS = /(\d)[ \u202f](?=(?:\/km|km\/h|km|min|mg|ml|kg|g\/h|g\/kg|kcal|°C|ºC|°|%|h|s|m|g|W|lpm)(?![\p{L}\d]))/gu;

/** Un texto con cada espacio entre una cifra y su unidad cambiado por el duro («a 600 m», «±15 min», «12 °C»). Idempotente. */
export function unidadesPegadas(texto: string): string {
  return texto.replace(UNIDAD_DETRAS, `$1${ESPACIO_DURO}`);
}

/**
 * Lo mismo en un HTML ya pintado (`renderToStaticMarkup`: el A4 del informe, la guía): solo
 * en el texto, nunca dentro de una etiqueta, de un `<style>` ni de un `<script>`.
 */
export function unidadesPegadasEnElHtml(html: string): string {
  return html.replace(/<(style|script)\b[\s\S]*?<\/\1>|<[^>]*>|[^<]+/gi, (trozo) => (trozo.startsWith("<") ? trozo : unidadesPegadas(trozo)));
}

/** «a–b»; «a» si `b` falta o se escribe igual. `unidad`, detrás y separada por un espacio. */
export function fmtEntre(desde: string, hasta: string | null | undefined, unidad?: string): string {
  const a = desde.trim();
  const b = hasta?.trim() ?? "";
  const rango = b === "" || a === b ? a : `${a}–${b}`;
  return unidad ? `${rango} ${unidad}` : rango;
}

/** Una hora de reloj: «1:05:30» o «45:10». */
export function fmtReloj(segundos: number): string {
  const s = Math.round(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}

/**
 * EL TIEMPO FINAL, en UN sitio (QA 4-dic, la media de Sevilla: «2:59:00–3:01:00» con «±1 min»
 * debajo). Lo usan el resumen y la columna de la web (`datos-clave-del-informe.ts`), el
 * informe personal (`informe-carrera.tsx`), el marcador `{{tiempo_previsto}}` (`informe.ts`), la fila de meta
 * de los pasos y la pulsera. El rango ya dice el margen: no se le pone un «±» al lado.
 *   · Sin los «:00»: con una banda de al menos un minuto, cada extremo redondeado al minuto
 *     (una marca por Riegel no da segundos de verdad): «2:59–3:01», «3:39–3:41».
 *   · Menos de una hora, en minutos y con su unidad: «45–47 min» (nunca «45–47», que se
 *     leería como un reloj).
 *   · Una banda de menos de un minuto (`R7.banda_objetivo_s` lo deja bajar) conserva los
 *     segundos, que entonces sí dicen algo: «2:59:30–3:00:30».
 */
export function fmtTiempoFinal(t: { rapido: number; lento: number }): string {
  const [rapido, lento] = [Math.round(t.rapido), Math.round(t.lento)];
  const enMinutos = (rapido % 60 === 0 && lento % 60 === 0) || lento - rapido >= 120;
  if (!enMinutos) return fmtEntre(fmtReloj(rapido), fmtReloj(lento));
  const [a, b] = [Math.round(rapido / 60), Math.round(lento / 60)];
  const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
  return b >= 60 ? fmtEntre(hm(a), hm(b)) : fmtEntre(String(a), String(b), "min");
}

/**
 * UNA DISTANCIA OFICIAL, sin precisión falsa (QA 4-dic: «21,098 km»). En metros exactos, tal
 * cual se publica («42,195 km», «10 km», «1,9 km»); si no son metros exactos (la media:
 * 21 097,5 m), a un decimal: «21,1 km». Lo usan la distancia de la redacción y de la guía
 * (`distanciaDeLaCarrera`, motor/redaccion.ts) y la ficha del catálogo.
 */
export function fmtDistanciaOficial(metros: number): string {
  const dec = Number.isInteger(metros) ? 3 : 1;
  return `${(metros / 1000).toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: dec })} km`;
}
