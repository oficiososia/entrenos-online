// ESPEJO de entrenos-atleta/lib/meteo/open-meteo.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import "server-only";

import type { CondicionMeteo } from "./tipos";

/**
 * Cliente de la API de previsión de Open-Meteo (https://open-meteo.com).
 *
 * ═══════════════════════════════════════════════════════════════════════
 * LICENCIA — LEER ANTES DE TOCAR ESTE FICHERO
 * ═══════════════════════════════════════════════════════════════════════
 * El plan gratuito es SOLO PARA USO NO COMERCIAL. Su texto (Términos de
 * Uso, `open-meteo.com/en/terms`, comprobado el 2026-08-15) da ejemplos
 * explícitos de qué cuenta como comercial:
 *
 *   "Operating websites or apps that have subscriptions or display
 *   advertisements" → USO COMERCIAL.
 *
 * La app tiene suscripción (25-oct-2026): con `OPEN_METEO_API_KEY` puesta
 * se llama a `customer-api.open-meteo.com` con la clave (`?apikey=...`), que
 * es la MISMA sintaxis, solo cambia el dominio y el parámetro de clave
 * (`claveOpenMeteo`, `hostOpenMeteo`) (confirmado en `open-meteo.com/en/pricing`, FAQ
 * "What sets apart the free API from the customer API?"). El encargo de
 * este módulo menciona un precio de referencia de 29 $/mes; NO he podido
 * verificarlo en vivo — la página de precios de hoy no muestra un número
 * fijo, solo tramos por volumen de llamadas ("Standard: 1M calls/month",
 * sin cifra en €/$ visible en el HTML) — así que ese número queda SIN
 * CONFIRMAR, a comprobar contra `open-meteo.com/en/pricing` en el momento
 * de migrar.
 *
 * Por eso el cliente vive detrás de esta interfaz: cambiar de plan tiene
 * que ser cambiar el host (y la clave), no reescribir a quien llama a
 * `obtenerPrevisionHoraria`/`obtenerCondicionEn`.
 *
 * La API HISTÓRICA (`archive-api`, más allá de los 92 días que cubre
 * `past_hours`) NO está incluida ni en el plan gratuito ni en el de pago
 * básico: según la tabla de `open-meteo.com/en/pricing`, hace falta el plan
 * "Professional" o superior. La usa `historico.ts` (el clima de una
 * actividad pasada) solo para lo que tiene más de 92 días.
 *
 * Atribución CC BY 4.0 (`open-meteo.com/en/licence`): nombrar la fuente,
 * enlazar a https://open-meteo.com/ y decir la licencia, con el texto de
 * `ATRIBUCION_OPEN_METEO`, en cualquier pantalla que muestre estos datos. En
 * CASTELLANO desde el 1-nov-2026 (decisión del entrenador): la licencia exige
 * citar la fuente, no el idioma de la frase.
 */
export const ATRIBUCION_OPEN_METEO = "Datos: Open-Meteo.com (https://open-meteo.com/) · CC BY 4.0";

/**
 * La MISMA atribución para cuando el texto ya es un enlace a open-meteo.com.
 *
 * La CC BY exige nombrar la fuente, enlazarla y decir la licencia. Metido
 * dentro de un `<a href="https://open-meteo.com/">`, el enlace ya está, y
 * repetir la URL entre paréntesis la deja escrita dos veces en pantalla.
 * `ATRIBUCION_OPEN_METEO` (con la URL dentro) se queda para donde NO se pueda
 * enlazar: texto plano, una exportación, un pie de gráfico.
 */
export const ATRIBUCION_OPEN_METEO_ENLACE = "Datos: Open-Meteo.com · CC BY 4.0";

/**
 * La clave del plan de pago (`OPEN_METEO_API_KEY`, la suscripción de la app).
 * Con ella se llama a `customer-api.open-meteo.com` con `apikey=`; sin ella
 * (desarrollo, una rama sin la variable, y hoy también producción), al plan
 * gratuito, que es NO comercial. Riesgo aceptado por el dueño el 29-nov (M-6,
 * VALIDACION-SALUD-CONSUMO.md §6.1): sin clave se sigue llamando al gratuito; se
 * cambiará a la clave o a una alternativa
 * (docs/specs/meteo/ALTERNATIVA-OPEN-METEO.md) si hace falta.
 */
export function claveOpenMeteo(): string | null {
  const k = typeof process !== "undefined" ? process.env.OPEN_METEO_API_KEY?.trim() : undefined;
  return k ? k : null;
}

/**
 * El host de una API de Open-Meteo (`api`, `archive-api`, `geocoding-api`) con
 * o sin la suscripción. `customer-geocoding-api.open-meteo.com` existe y
 * contesta igual que el gratuito (comprobado el 2026-10-31 con una petición
 * real: 200 y los mismos resultados).
 */
export function hostOpenMeteo(api: "api" | "archive-api" | "geocoding-api", clave: string | null = claveOpenMeteo()): string {
  return `https://${clave ? `customer-${api}` : api}.open-meteo.com`;
}

/**
 * Qué modelo pedimos. `best_match` es la mezcla automática de Open-Meteo por
 * país/resolución — no hay forma de saber, LEYENDO LA RESPUESTA, cuál de sus
 * ~30 modelos contestó de verdad (verificado con una petición real: el JSON
 * no trae ese dato). `modelo` en `CondicionMeteo` guarda por tanto lo que
 * PEDIMOS, no un hecho confirmado por el servidor.
 */
const MODELO_SOLICITADO = "best_match";

/**
 * Nombres verificados contra `open-meteo.com/en/docs` y contra una petición
 * real el 2026-08-15 (unidades por defecto: °C, %, km/h, W/m², hPa — las
 * que espera el resto de `lib/meteo`, sin conversión).
 */
export const VARIABLES_HORARIAS = [
  "temperature_2m",
  "relative_humidity_2m",
  "dew_point_2m",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "shortwave_radiation",
  "direct_radiation",
  "diffuse_radiation",
  "surface_pressure",
  "cloud_cover",
  // Lluvia (2026-10-31, el tiempo de la sesión en Nexo): `precipitation` y
  // `precipitation_probability` son de la hora ANTERIOR; `weather_code`, del
  // instante. Ver `CondicionMeteo` en `tipos.ts`.
  "precipitation",
  "precipitation_probability",
  "weather_code",
  // La sensación térmica de Open-Meteo (temperatura, humedad, viento y sol): la
  // guía de carrera la pinta por horas (QA 30-nov). Solo si viene (`sensacionC`).
  "apparent_temperature",
] as const;

/** Cuántas horas por delante se piden si no se indica lo contrario. */
const HORAS_POR_DEFECTO = 24;

/** Límites documentados de la API (`open-meteo.com/en/docs`): `forecast_days`
 * llega hasta 16 y `past_days` hasta 92 — aquí en horas. */
const MAX_FORECAST_HOURS = 16 * 24;
const MAX_PAST_HOURS = 92 * 24;

const TIMEOUT_MS = 15_000;

/**
 * Redondea a 2 decimales (~1,1 km en el ecuador, bastante por debajo de la
 * rejilla de ~7 km del modelo).
 *
 * DOS decimales y ni uno más, por dos razones medidas, no por costumbre:
 *  - Con 2 decimales YA se cae dentro de la misma celda de rejilla que con 4:
 *    mandar más precisión no cambia el dato que responde el modelo, así que
 *    sería coste de privacidad sin ningún beneficio.
 *  - Redondear más (p. ej. a 1 decimal, ~11 km) SÍ cambia el dato: a esa
 *    distancia la dirección del viento puede desviarse ~29°, y es justo el
 *    campo que otro consumidor de `CondicionMeteo` necesita fino.
 */
export function redondearCoordenada(grado: number): number {
  return Math.round(grado * 100) / 100;
}

function construirUrl(lat: number, lon: number, pastHours: number, forecastHours: number): string {
  const params = new URLSearchParams({
    latitude: redondearCoordenada(lat).toFixed(2),
    longitude: redondearCoordenada(lon).toFixed(2),
    hourly: VARIABLES_HORARIAS.join(","),
    // UTC evita el lío de que `hourly.time` cambie de convención según dónde
    // esté el atleta; el resto del módulo ya trabaja en ISO/UTC.
    timezone: "UTC",
    models: MODELO_SOLICITADO,
    past_hours: String(pastHours),
    forecast_hours: String(forecastHours),
  });
  const clave = claveOpenMeteo();
  if (clave) params.set("apikey", clave);
  return `${hostOpenMeteo("api", clave)}/v1/forecast?${params.toString()}`;
}

type ArrayHorario = readonly (number | null)[] | undefined;

interface RespuestaOpenMeteo {
  hourly?: {
    time?: unknown;
    temperature_2m?: ArrayHorario;
    relative_humidity_2m?: ArrayHorario;
    dew_point_2m?: ArrayHorario;
    wind_speed_10m?: ArrayHorario;
    wind_direction_10m?: ArrayHorario;
    wind_gusts_10m?: ArrayHorario;
    apparent_temperature?: ArrayHorario;
    shortwave_radiation?: ArrayHorario;
    direct_radiation?: ArrayHorario;
    diffuse_radiation?: ArrayHorario;
    surface_pressure?: ArrayHorario;
    cloud_cover?: ArrayHorario;
    precipitation?: ArrayHorario;
    precipitation_probability?: ArrayHorario;
    weather_code?: ArrayHorario;
  };
}

function numeroEn(arr: ArrayHorario, i: number): number | null {
  if (!arr) return null;
  const v = arr[i];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * JSON crudo → `CondicionMeteo[]`, con las horas ISO en paralelo (para poder
 * localizar un instante concreto sin meter esa hora dentro del tipo público
 * — ver la nota grande en `tipos.ts`).
 *
 * `null` cuando la forma de la respuesta no es la esperada: eso es un FALLO
 * de la petición, no "no hay datos", y quien llama lo trata como tal.
 */
export function mapearRespuesta(
  json: unknown,
  capturadoEn: string,
): { horas: string[]; condiciones: CondicionMeteo[] } | null {
  if (typeof json !== "object" || json === null) return null;
  const hourly = (json as RespuestaOpenMeteo).hourly;
  if (!hourly || !Array.isArray(hourly.time)) return null;

  const horas: string[] = [];
  const condiciones: CondicionMeteo[] = [];

  for (let i = 0; i < hourly.time.length; i++) {
    const horaIso = hourly.time[i];
    if (typeof horaIso !== "string") continue;

    const temperaturaC = numeroEn(hourly.temperature_2m, i);
    const humedadPct = numeroEn(hourly.relative_humidity_2m, i);
    const puntoRocioC = numeroEn(hourly.dew_point_2m, i);
    const vientoKmh = numeroEn(hourly.wind_speed_10m, i);
    const vientoDirGrados = numeroEn(hourly.wind_direction_10m, i);
    const presionHpa = numeroEn(hourly.surface_pressure, i);

    // Estos seis son la base física del propio dato: si falta alguno, esa
    // hora concreta no es utilizable — se descarta la hora en vez de
    // rellenar con un 0 que parecería una lectura real.
    if (
      temperaturaC === null ||
      humedadPct === null ||
      puntoRocioC === null ||
      vientoKmh === null ||
      vientoDirGrados === null ||
      presionHpa === null
    ) {
      continue;
    }

    const sensacionC = numeroEn(hourly.apparent_temperature, i);
    horas.push(horaIso);
    condiciones.push({
      temperaturaC,
      humedadPct,
      puntoRocioC,
      vientoKmh,
      vientoDirGrados,
      rachaKmh: numeroEn(hourly.wind_gusts_10m, i),
      radiacionGlobalWm2: numeroEn(hourly.shortwave_radiation, i),
      radiacionDirectaWm2: numeroEn(hourly.direct_radiation, i),
      radiacionDifusaWm2: numeroEn(hourly.diffuse_radiation, i),
      presionHpa,
      nubosidadPct: numeroEn(hourly.cloud_cover, i),
      precipitacionMm: numeroEn(hourly.precipitation, i),
      probPrecipitacionPct: numeroEn(hourly.precipitation_probability, i),
      codigoTiempo: numeroEn(hourly.weather_code, i),
      ...(sensacionC !== null ? { sensacionC } : {}),
      capturadoEn,
      modelo: MODELO_SOLICITADO,
    });
  }

  return { horas, condiciones };
}

/**
 * Cuántas horas pedir hacia atrás/adelante para cubrir `instanteIso` desde
 * `ahoraIso`. Pura y testeada aparte de la red, igual que
 * `construirConsulta`/`mapearElemento` en `lib/instalaciones/overpass.ts`.
 */
export function calcularVentana(
  ahoraIso: string,
  instanteIso: string,
): { ok: true; pastHours: number; forecastHours: number } | { ok: false; motivo: string } {
  const ahora = new Date(ahoraIso);
  const instante = new Date(instanteIso);
  if (Number.isNaN(ahora.getTime()) || Number.isNaN(instante.getTime())) {
    return { ok: false, motivo: "Fecha ilegible." };
  }

  const diffHoras = (instante.getTime() - ahora.getTime()) / 3_600_000;

  if (diffHoras >= 0) {
    const forecastHours = Math.ceil(diffHoras) + 1; // +1 de margen por redondeo de hora
    if (forecastHours > MAX_FORECAST_HOURS) {
      return {
        ok: false,
        motivo:
          "El instante pedido está a más de 16 días vista: fuera del alcance del pronóstico " +
          "gratuito de Open-Meteo.",
      };
    }
    return { ok: true, pastHours: 0, forecastHours };
  }

  const pastHours = Math.ceil(-diffHoras) + 1;
  if (pastHours > MAX_PAST_HOURS) {
    return {
      ok: false,
      motivo:
        "El instante pedido está a más de 92 días en el pasado: fuera del alcance del " +
        "pronóstico gratuito de Open-Meteo. Más atrás hace falta la API Histórica, que " +
        "requiere el plan de pago Professional (no incluida aquí).",
    };
  }
  // Se pide igualmente 1 hora de margen hacia delante: la API exige un
  // rango válido y así cubrimos el caso de que `instanteIso` caiga justo en
  // el límite entre pasado y futuro.
  return { ok: true, pastHours, forecastHours: 1 };
}

async function pedirPrevision(
  lat: number,
  lon: number,
  pastHours: number,
  forecastHours: number,
  capturadoEn: string,
): Promise<{ ok: true; horas: string[]; condiciones: CondicionMeteo[] } | { ok: false; error: string }> {
  const url = construirUrl(lat, lon, pastHours, forecastHours);

  let respuesta: Response;
  try {
    // GET y no POST: `next.revalidate` solo cachea GET (mismo motivo que en
    // `lib/instalaciones/overpass.ts`). Las coordenadas ya van redondeadas a
    // 2 decimales por `construirUrl`, así que la URL no lleva la posición
    // exacta del atleta y una hora de caché no le sirve un dato pasado de
    // hora a nadie: el pronóstico horario no cambia tan rápido.
    respuesta = await fetch(url, {
      headers: {
        "User-Agent": "entrenos-atleta/0.1 (app de entrenamiento; contacto vía github)",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: 3600 },
    });
  } catch (error) {
    const motivo =
      error instanceof Error && error.name === "TimeoutError"
        ? "El servicio meteorológico ha tardado demasiado en responder."
        : "No se ha podido contactar con el servicio meteorológico.";
    return { ok: false, error: motivo };
  }

  if (!respuesta.ok) {
    return { ok: false, error: `El servicio meteorológico ha respondido ${respuesta.status}.` };
  }

  let json: unknown;
  try {
    json = await respuesta.json();
  } catch {
    return { ok: false, error: "El servicio meteorológico ha devuelto algo ilegible." };
  }

  const mapeado = mapearRespuesta(json, capturadoEn);
  if (mapeado === null) {
    return { ok: false, error: "El servicio meteorológico ha devuelto una forma inesperada." };
  }

  return { ok: true, ...mapeado };
}

/**
 * Previsión horaria para las próximas `horas` horas (24 por defecto) desde
 * ahora. El orden es cronológico ascendente, empezando en la hora actual.
 */
export async function obtenerPrevisionHoraria(
  lat: number,
  lon: number,
  horas: number = HORAS_POR_DEFECTO,
): Promise<{ ok: true; condiciones: CondicionMeteo[] } | { ok: false; error: string }> {
  const resultado = await pedirPrevision(lat, lon, 0, horas, new Date().toISOString());
  if (!resultado.ok) return resultado;
  return { ok: true, condiciones: resultado.condiciones };
}

/**
 * La condición meteorológica para UN instante concreto (p. ej. la hora
 * prevista de una sesión). `condicion: null` significa "la petición
 * funcionó pero no hay dato para esa hora exacta" (p. ej. cae fuera de la
 * rejilla horaria por algún motivo de la API) — DISTINTO de `ok: false`,
 * que es "la petición ha fallado". Si el instante está fuera del alcance
 * del plan gratuito (>16 días vista o >92 días atrás), se devuelve
 * `ok: false` con el motivo, no un `null` silencioso.
 */
export async function obtenerCondicionEn(
  lat: number,
  lon: number,
  instanteIso: string,
): Promise<{ ok: true; condicion: CondicionMeteo | null } | { ok: false; error: string }> {
  const ahoraIso = new Date().toISOString();
  const ventana = calcularVentana(ahoraIso, instanteIso);
  if (!ventana.ok) return { ok: false, error: ventana.motivo };

  const resultado = await pedirPrevision(lat, lon, ventana.pastHours, ventana.forecastHours, ahoraIso);
  if (!resultado.ok) return resultado;

  const objetivo = new Date(instanteIso);
  const objetivoHoraMs = Date.UTC(
    objetivo.getUTCFullYear(),
    objetivo.getUTCMonth(),
    objetivo.getUTCDate(),
    objetivo.getUTCHours(),
  );
  // `hourly.time` llega como "2026-08-15T10:00" (sin "Z") cuando se pide
  // `timezone=UTC"; se completa para poder parsearlo sin ambigüedad.
  const indice = resultado.horas.findIndex(
    (h) => new Date(`${h}:00Z`).getTime() === objetivoHoraMs,
  );

  return { ok: true, condicion: indice === -1 ? null : resultado.condiciones[indice] };
}
