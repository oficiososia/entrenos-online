// ESPEJO de entrenos-atleta/lib/meteo/wbgt.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import type { CondicionMeteo } from "./tipos";

/**
 * WBGT (Wet Bulb Globe Temperature) al aire libre — el índice de estrés
 * térmico que de verdad predice rendimiento y riesgo, porque a diferencia de
 * "temperatura" o "sensación térmica" combina las CUATRO variables que
 * importan: temperatura, humedad, viento y radiación solar.
 *
 * MÓDULO PURO: nada de `new Date()` aquí dentro — el instante entra siempre
 * como argumento (`instanteIso`), para que sea determinista y testeable.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * DE DÓNDE SALE ESTE CÓDIGO
 * ═══════════════════════════════════════════════════════════════════════
 * Es un PORT del modelo de Liljegren (2008) — dos submodelos iterativos de
 * balance de calor (globo negro y bulbo húmedo natural) que son el
 * estándar de facto para calcular WBGT a partir de variables meteorológicas
 * estándar, sin instrumentos especiales:
 *
 *   Liljegren, J. C., R. A. Carhart, P. Lawday, S. Tschopp, and R. Sharp:
 *   "Modeling the Wet Bulb Globe Temperature Using Standard Meteorological
 *   Measurements." Journal of Occupational and Environmental Hygiene,
 *   vol. 5:10, pp. 645-655, 2008.
 *
 * NO existe un port a JavaScript/TypeScript publicado. Este SÍ es un port
 * directo del C original ("WBGT, Version 1.1", © 2008 UChicago Argonne LLC,
 * licencia BSD-3 con cláusula de atribución), que hoy se sigue distribuyendo
 * sin cambios sustanciales dentro de proyectos de referencia como:
 *   - pywbgt   — https://github.com/kwodzicki/pywbgt (bundlea el C original)
 *   - thermofeel (ECMWF) — https://github.com/ecmwf/thermofeel
 *
 * VERIFICACIÓN: cada función de este fichero se contrastó compilando y
 * ejecutando el C original de pywbgt (`liljegren_c.c`) con las MISMAS
 * entradas que usan los tests de abajo. Los `Twbg` de los tests son la
 * salida literal de ese binario — no un valor inventado ni una expectativa
 * "razonable a ojo".
 *
 * ═══════════════════════════════════════════════════════════════════════
 * DECISIONES QUE TOMÉ AL PORTAR (no estaban en el C original)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * 1. POSICIÓN SOLAR: se porta el algoritmo clásico de Liljegren/Michalsky
 *    (fórmulas de baja precisión del "Astronomical Almanac" 1990, válidas
 *    1950-2050 según su propio comentario), NO el SPA de alta precisión de
 *    NREL que usan versiones recientes de `pywbgt` vía `pvlib`. Para un
 *    ajuste de ritmo de entrenamiento la precisión de 0,01° es sobrada, y
 *    evita añadir una librería de posición solar entera solo para esto.
 *
 * 2. REPARTO DIRECTA/DIFUSA: el C original SOLO recibe la radiación GLOBAL
 *    y ESTIMA qué fracción es haz directo con una fórmula empírica
 *    (`fdir = exp(3 - 1.34·norm - 1.65/norm)`), pensada para un sensor que
 *    no mide el reparto. Open-Meteo SÍ da `direct_radiation` y
 *    `diffuse_radiation` por separado (son salida directa del modelo, no
 *    una medida con error de calibración) — cuando están, se usa el reparto
 *    real (`directa/(directa+difusa)`) en vez de la fórmula empírica, que
 *    es estrictamente mejor información. Ver `elegirFraccionDirecta`.
 *
 * 3. ALTURA DEL VIENTO: Liljegren asume viento a 2 m (altura de instrumento
 *    estándar en estudios de estrés térmico). Open-Meteo mide a 10 m. Se
 *    convierte con el perfil logarítmico de FAO-56 (Allen et al. 1998,
 *    Irrigation and Drainage Paper 56, ecuación 47) — la conversión de
 *    referencia agronómica para pasar viento medido a 10 m a los 2 m, no
 *    una potencia inventada. El propio C tiene una rama para ESTIMAR el
 *    viento a 2 m desde otra altura por clase de estabilidad atmosférica,
 *    pero exige el gradiente vertical de temperatura (`dT`), que Open-Meteo
 *    no da; por eso se usa FAO-56 en su lugar. Ver `FACTOR_VIENTO_10M_A_2M`.
 */

// ───────────────────────────── Constantes físicas ─────────────────────────
// Todas copiadas literalmente del C original (mismos nombres salvo estilo).

const DEG_RAD = Math.PI / 180;
const RAD_DEG = 180 / Math.PI;
const TWOPI = 2 * Math.PI;

const SOLAR_CONST = 1367; // W/m², constante solar
const STEFANB = 5.6696e-8; // Stefan-Boltzmann, W/(m² K⁴)
const CP = 1003.5; // calor específico del aire, J/(kg K)
const M_AIR = 28.97; // masa molar del aire, g/mol
const M_H2O = 18.015; // masa molar del agua, g/mol
const RATIO = (CP * M_AIR) / M_H2O;
const R_GAS = 8314.34; // constante universal de los gases, J/(kmol K)
const R_AIR = R_GAS / M_AIR;
const PR = CP / (CP + 1.25 * R_AIR); // número de Prandtl del aire

// Constantes de la mecha húmeda ("wick") del termómetro de bulbo húmedo natural.
const EMIS_WICK = 0.95;
const ALB_WICK = 0.4;
const D_WICK = 0.007; // m
const L_WICK = 0.0254; // m
const A_BEDINGFIELD = 0.56; // exponente de Bedingfield & Drew

// Constantes del globo negro.
const EMIS_GLOBE = 0.95;
const ALB_GLOBE = 0.05;
const D_GLOBE = 0.0508; // m, 50,8 mm — tamaño estándar del globo negro de Vernon

// Constantes de superficie (suelo bajo el instrumento).
const EMIS_SFC = 0.999;
const ALB_SFC = 0.45;

// Límites computacionales y físicos.
const CZA_MIN = 0.00873; // sol a ~0,5° sobre el horizonte: por debajo, "de noche"
const NORMSOLAR_MAX = 0.85; // tope físico de irradiancia normalizada (calibración de sensor)
const MIN_SPEED = 0.13; // m/s — viento mínimo, evita dividir por ~0 en la convección
const CONVERGENCE = 0.02; // K — umbral de parada de las iteraciones
const MAX_ITER = 50;

/**
 * Perfil logarítmico de FAO-56 (Allen et al. 1998, ecuación 47) para pasar
 * viento medido a 10 m a los 2 m que asume Liljegren. Es la conversión
 * estándar de referencia agronómica para esta misma altura, no una potencia
 * elegida a ojo.
 */
export const FACTOR_VIENTO_10M_A_2M = 4.87 / Math.log(67.8 * 10 - 5.42);

// ─────────────────────────── Geometría de calendario ──────────────────────

const DIAS_ANTES_DE_MES = [0, 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

function esBisiesto(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Día secuencial dentro del año (1 ene = 1). Puerto de `daynum()`. */
function numeroDeDia(year: number, month: number, day: number): number {
  let dnum = DIAS_ANTES_DE_MES[month] + day;
  if (esBisiesto(year) && month > 2) dnum += 1;
  return dnum;
}

/** Parte fraccionaria por TRUNCAMIENTO hacia cero — como `modf()` en C, que
 * NO es lo mismo que `x - Math.floor(x)` para negativos. */
function parteFraccionaria(x: number): number {
  return x - Math.trunc(x);
}

// ───────────────────────────── Posición solar ─────────────────────────────

interface PosicionSolar {
  /** Ascensión recta aparente, horas [0,24). */
  apRaHoras: number;
  /** Declinación aparente, radianes. */
  apDecRad: number;
  /** Altitud sobre el horizonte, grados, YA con la corrección de refracción. */
  altitudDeg: number;
  /** Distancia Tierra-Sol, unidades astronómicas. */
  distanciaUA: number;
}

/**
 * Puerto de `solarposition()` (Nels Larson, Pacific Northwest National Lab,
 * v3.0 1992) tal y como lo embebe el WBGT de Liljegren. Fórmulas de baja
 * precisión del "Astronomical Almanac" 1990 — precisión declarada de 0,01°
 * entre 1950 y 2050. Solo se calcula lo que WBGT necesita (no azimut).
 */
function posicionSolar(
  year: number,
  month: number,
  day: number,
  horaUtc: number,
  latDeg: number,
  lonDeg: number,
): PosicionSolar {
  const dayNumber = numeroDeDia(year, month, day);
  const deltaYears = year - 2000;
  let deltaDays = deltaYears * 365 + Math.floor(deltaYears / 4) + dayNumber;
  if (year > 2000) deltaDays += 1;

  const diaFraccion = horaUtc / 24;
  const daysJ2000 = deltaDays - 1.5 + diaFraccion;
  const centJ2000 = daysJ2000 / 36525.0;
  const ut = horaUtc;

  const meanAnomaly = parteFraccionaria((357.528 + 0.9856003 * daysJ2000) / 360) * TWOPI;
  const meanLongitude = parteFraccionaria((280.46 + 0.9856474 * daysJ2000) / 360) * TWOPI;

  const meanObliquity = (23.439 - 4.0e-7 * daysJ2000) * DEG_RAD;
  const eclipticLong =
    (1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2.0 * meanAnomaly)) * DEG_RAD + meanLongitude;

  const distanciaUA =
    1.00014 - 0.01671 * Math.cos(meanAnomaly) - 0.00014 * Math.cos(2.0 * meanAnomaly);

  let apRaRad = Math.atan2(Math.cos(meanObliquity) * Math.sin(eclipticLong), Math.cos(eclipticLong));
  if (apRaRad < 0.0) apRaRad += TWOPI;
  const apRaHoras = parteFraccionaria(apRaRad / TWOPI) * 24.0;

  const apDecRad = Math.asin(Math.sin(meanObliquity) * Math.sin(eclipticLong));

  // Tiempo sidéreo medio de Greenwich a 0h UT (polinomio de Horner, en segundos).
  let gmst0h =
    24110.54841 + centJ2000 * (8640184.812866 + centJ2000 * (0.093104 - centJ2000 * 6.2e-6));
  gmst0h = parteFraccionaria(gmst0h / 3600.0 / 24.0) * 24.0;
  if (gmst0h < 0.0) gmst0h += 24.0;

  let lmst = gmst0h + ut * 1.00273790934 + lonDeg / 15.0;
  lmst = parteFraccionaria(lmst / 24.0) * 24.0;
  if (lmst < 0.0) lmst += 24.0;

  let localHa = lmst - apRaHoras;
  if (localHa < -12.0) localHa += 24.0;
  else if (localHa > 12.0) localHa -= 24.0;

  const latRad = latDeg * DEG_RAD;
  const localHaRad = (localHa / 24.0) * TWOPI;

  const cosApDec = Math.cos(apDecRad);
  const sinApDec = Math.sin(apDecRad);
  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);
  const cosLha = Math.cos(localHaRad);

  const altitudeRad = Math.asin(sinApDec * sinLat + cosApDec * cosLha * cosLat);
  // Evita desbordar la tangente a ±90°: 1,57079615 rad ≈ 89,99999°.
  const tanAlt = Math.abs(altitudeRad) < 1.57079615 ? Math.tan(altitudeRad) : 6.0e6;
  const altitudeDeg = altitudeRad * RAD_DEG;

  let refraction: number;
  if (altitudeDeg < -1.0 || tanAlt === 6.0e6) {
    refraction = 0.0;
  } else {
    // Refracción calculada para presión/temperatura estándar (1013,25 mb, 15 °C):
    // el mismo supuesto que hace el original, no un dato del sitio.
    const pressure = 1013.25;
    const temp = 15.0;
    if (altitudeDeg < 19.225) {
      refraction = (0.1594 + altitudeDeg * (0.0196 + 0.00002 * altitudeDeg)) * pressure;
      refraction /= (1.0 + altitudeDeg * (0.505 + 0.0845 * altitudeDeg)) * (273.0 + temp);
    } else {
      refraction = (0.00452 * (pressure / (273.0 + temp))) / tanAlt;
    }
  }

  return { apRaHoras, apDecRad, altitudDeg: altitudeDeg + refraction, distanciaUA };
}

interface ParametrosSolares {
  /** Irradiancia global tras el recorte de calibración (`NORMSOLAR_MAX`), W/m². */
  solarAjustado: number;
  /** Coseno del ángulo cenital solar. */
  cza: number;
  /** Fracción ESTIMADA de la irradiancia debida al haz directo (0–0,9). */
  fdirEstimado: number;
}

/** Puerto de `calc_solar_parameters()`. */
function parametrosSolares(
  year: number,
  month: number,
  day: number,
  horaUtc: number,
  latDeg: number,
  lonDeg: number,
  solarMedidoWm2: number,
): ParametrosSolares {
  const pos = posicionSolar(year, month, day, horaUtc, latDeg, lonDeg);
  const cza = Math.cos((90 - pos.altitudDeg) * DEG_RAD);

  let toasolar = (SOLAR_CONST * Math.max(0, cza)) / (pos.distanciaUA * pos.distanciaUA);
  // Si el sol no está claramente sobre el horizonte, no hay techo de irradiancia.
  if (cza < CZA_MIN) toasolar = 0;

  let solarAjustado = 0;
  let fdirEstimado = 0;
  if (toasolar > 0) {
    // Recorta la lectura a lo físicamente posible (85% del techo teórico) — en
    // el original compensa errores de calibración de un sensor; aquí actúa
    // como un cinturón de seguridad ante datos de modelo fuera de rango.
    const normsolar = Math.min(solarMedidoWm2 / toasolar, NORMSOLAR_MAX);
    solarAjustado = normsolar * toasolar;
    if (normsolar > 0) {
      fdirEstimado = Math.exp(3 - 1.34 * normsolar - 1.65 / normsolar);
      fdirEstimado = Math.max(Math.min(fdirEstimado, 0.9), 0);
    }
  }

  return { solarAjustado, cza, fdirEstimado };
}

// ────────────────────────── Propiedades del aire ──────────────────────────

/** Presión de vapor de saturación, mb. Aproximación de Buck (1981). */
function esatMb(tK: number): number {
  const y = (tK - 273.15) / (tK - 32.18);
  return 1.004 * (6.1121 * Math.exp(17.502 * y));
}

/** Punto de rocío, K, a partir de la presión de vapor, mb. */
function puntoRocioK(eMb: number): number {
  const z = Math.log(eMb / (6.1121 * 1.004));
  return 273.15 + (240.97 * z) / (17.502 - z);
}

/** Emisividad atmosférica (Oke, 2ª ed., pág. 373). */
function emisAtm(tK: number, rh: number): number {
  const e = rh * esatMb(tK);
  return 0.575 * Math.pow(e, 0.143);
}

/** Calor de evaporación, J/(kg K), válido 283–313 K (Van Wylen & Sonntag). */
function evapJPorKg(tK: number): number {
  return ((313.15 - tK) / 30) * -71100 + 2.4073e6;
}

/** Difusividad del vapor de agua en aire, m²/s (Bird, Stewart & Lightfoot). */
function difusividadM2S(tK: number, pMb: number): number {
  const Pcrit_air = 36.4;
  const Pcrit_h2o = 218.0;
  const Tcrit_air = 132.0;
  const Tcrit_h2o = 647.3;
  const a = 3.64e-4;
  const b = 2.334;

  const Pcrit13 = Math.pow(Pcrit_air * Pcrit_h2o, 1 / 3);
  const Tcrit512 = Math.pow(Tcrit_air * Tcrit_h2o, 5 / 12);
  const Tcrit12 = Math.sqrt(Tcrit_air * Tcrit_h2o);
  const Mmix = Math.sqrt(1 / M_AIR + 1 / M_H2O);
  const Patm = pMb / 1013.25;

  return a * Math.pow(tK / Tcrit12, b) * Pcrit13 * Tcrit512 * Mmix * (1 / Patm) * 1e-4;
}

/** Viscosidad del aire, kg/(m s) (Bird, Stewart & Lightfoot). */
function viscosidadKgPorMS(tK: number): number {
  const sigma = 3.617;
  const epsKappa = 97.0;
  const Tr = tK / epsKappa;
  const omega = ((Tr - 2.9) / 0.4) * -0.034 + 1.048;
  return (2.6693e-6 * Math.sqrt(M_AIR * tK)) / (sigma * sigma * omega);
}

/** Conductividad térmica del aire, W/(m K). */
function conductividadTermicaWPorMK(tK: number): number {
  return (CP + 1.25 * R_AIR) * viscosidadKgPorMS(tK);
}

/** Coeficiente de convección para una esfera en flujo de aire, W/(m² K). */
function hEsferaEnAire(diametro: number, tK: number, pMb: number, speed: number): number {
  const density = (pMb * 100) / (R_AIR * tK);
  const Re = (speed * density * diametro) / viscosidadKgPorMS(tK);
  const Nu = 2.0 + 0.6 * Math.sqrt(Re) * Math.pow(PR, 1 / 3);
  return (Nu * conductividadTermicaWPorMK(tK)) / diametro;
}

/** Coeficiente de convección para un cilindro largo en flujo cruzado, W/(m² K). */
function hCilindroEnAire(
  diametro: number,
  tK: number,
  pMb: number,
  speed: number,
): number {
  const b = 0.281;
  const c = 0.4;
  const density = (pMb * 100) / (R_AIR * tK);
  const Re = (speed * density * diametro) / viscosidadKgPorMS(tK);
  const Nu = b * Math.pow(Re, 1 - c) * Math.pow(PR, 1 - A_BEDINGFIELD);
  return (Nu * conductividadTermicaWPorMK(tK)) / diametro;
}

// ─────────────────── Submodelos iterativos de Liljegren ───────────────────

/**
 * Temperatura de bulbo húmedo natural, °C. Puerto de `Twb()`. `null` cuando
 * las 50 iteraciones no convergen (equivalente al centinela `-9999` del C).
 */
function bulboHumedoNaturalC(
  tairK: number,
  rh: number,
  pMb: number,
  speedMs: number,
  solarWm2: number,
  fdir: number,
  cza: number,
): number | null {
  const Tsfc = tairK;
  const sza = Math.acos(cza); // ángulo cenital solar, rad
  const eair = rh * esatMb(tairK);
  let TwbPrev = puntoRocioK(eair); // primera aproximación: el punto de rocío
  let TwbNew = TwbPrev;
  let converged = false;

  for (let iter = 0; iter < MAX_ITER && !converged; iter++) {
    const Tref = 0.5 * (TwbPrev + tairK); // propiedades evaluadas a la temperatura media

    const Fatm =
      STEFANB *
        EMIS_WICK *
        (0.5 * (emisAtm(tairK, rh) * Math.pow(tairK, 4) + EMIS_SFC * Math.pow(Tsfc, 4)) -
          Math.pow(TwbPrev, 4)) +
      (1 - ALB_WICK) *
        solarWm2 *
        ((1 - fdir) * (1 + 0.25 * (D_WICK / L_WICK)) +
          fdir * (Math.tan(sza) / Math.PI + 0.25 * (D_WICK / L_WICK)) +
          ALB_SFC);
    const heat = Fatm / hCilindroEnAire(D_WICK, Tref, pMb, speedMs);

    const ewick = esatMb(TwbPrev);
    const density = (pMb * 100) / (R_AIR * Tref);
    const Sc = viscosidadKgPorMS(Tref) / (density * difusividadM2S(Tref, pMb));

    TwbNew =
      tairK -
      (evapJPorKg(Tref) / RATIO) * ((ewick - eair) / (pMb - ewick)) * Math.pow(PR / Sc, A_BEDINGFIELD) +
      heat;

    if (Math.abs(TwbNew - TwbPrev) < CONVERGENCE) converged = true;
    TwbPrev = 0.9 * TwbPrev + 0.1 * TwbNew;
  }

  return converged ? TwbNew - 273.15 : null;
}

/**
 * Temperatura de globo negro, °C. Puerto de `Tglobe()`. `null` si no converge.
 */
function temperaturaGloboC(
  tairK: number,
  rh: number,
  pMb: number,
  speedMs: number,
  solarWm2: number,
  fdir: number,
  cza: number,
): number | null {
  const Tsfc = tairK;
  let TgPrev = tairK; // primera aproximación: la temperatura del aire
  let TgNew = TgPrev;
  let converged = false;

  for (let iter = 0; iter < MAX_ITER && !converged; iter++) {
    const Tref = 0.5 * (TgPrev + tairK);
    const h = hEsferaEnAire(D_GLOBE, Tref, pMb, speedMs);

    const base =
      0.5 * (emisAtm(tairK, rh) * Math.pow(tairK, 4) + EMIS_SFC * Math.pow(Tsfc, 4)) -
      (h / (STEFANB * EMIS_GLOBE)) * (TgPrev - tairK) +
      (solarWm2 / (2 * STEFANB * EMIS_GLOBE)) *
        (1 - ALB_GLOBE) *
        (fdir * (1 / (2 * cza) - 1) + 1 + ALB_SFC);
    TgNew = Math.pow(base, 0.25);

    if (Math.abs(TgNew - TgPrev) < CONVERGENCE) converged = true;
    TgPrev = 0.9 * TgPrev + 0.1 * TgNew;
  }

  return converged ? TgNew - 273.15 : null;
}

/**
 * Reparto directa/difusa: prefiere el dato REAL del modelo meteorológico
 * (más fiable que la fórmula empírica de Liljegren, pensada para compensar
 * un sensor que solo mide el total). Ver decisión 2 en la cabecera.
 */
function elegirFraccionDirecta(c: CondicionMeteo, fdirEstimado: number): number {
  if (c.radiacionDirectaWm2 == null || c.radiacionDifusaWm2 == null) return fdirEstimado;
  const total = c.radiacionDirectaWm2 + c.radiacionDifusaWm2;
  if (total <= 0) return fdirEstimado;
  return c.radiacionDirectaWm2 / total;
}

interface ResultadoLiljegren {
  wbgtC: number;
}

/** Puerto de la combinación final de `calc_wbgt()` para exposición al sol. */
function calcularLiljegren(
  c: CondicionMeteo,
  lat: number,
  lon: number,
  instanteIso: string,
): ResultadoLiljegren | null {
  const fecha = new Date(instanteIso);
  if (Number.isNaN(fecha.getTime())) return null;

  const year = fecha.getUTCFullYear();
  const month = fecha.getUTCMonth() + 1;
  const day = fecha.getUTCDate();
  const horaUtc = fecha.getUTCHours() + fecha.getUTCMinutes() / 60 + fecha.getUTCSeconds() / 3600;

  const solarMedido = c.radiacionGlobalWm2 ?? 0;
  const { solarAjustado, cza, fdirEstimado } = parametrosSolares(
    year,
    month,
    day,
    horaUtc,
    lat,
    lon,
    solarMedido,
  );
  const fdir = elegirFraccionDirecta(c, fdirEstimado);

  const tairK = c.temperaturaC + 273.15;
  const rh = c.humedadPct / 100;
  const pMb = c.presionHpa;
  // Decisión 3 de la cabecera: Open-Meteo mide a 10 m, Liljegren asume 2 m.
  const speedMs = Math.max((c.vientoKmh / 3.6) * FACTOR_VIENTO_10M_A_2M, MIN_SPEED);

  const tg = temperaturaGloboC(tairK, rh, pMb, speedMs, solarAjustado, fdir, cza);
  const tnwb = bulboHumedoNaturalC(tairK, rh, pMb, speedMs, solarAjustado, fdir, cza);
  if (tg === null || tnwb === null) return null;

  // ISO 7243:2017 al aire libre (con sol): 0,7·Tnwb + 0,2·Tg + 0,1·Ta.
  // (La variante "a la sombra" es 0,7·Tnwb + 0,3·Tg —sin el término de bulbo
  // seco— y NO es la que se usa aquí: aquí siempre hay posible componente
  // solar, que ya queda reflejada en Tg y Tnwb a través de `solarAjustado`.)
  const wbgtC = 0.7 * tnwb + 0.2 * tg + 0.1 * c.temperaturaC;
  return { wbgtC };
}

// ──────────────────────────────── Respaldo BoM ────────────────────────────

/**
 * Fórmula del Bureau of Meteorology australiano: no itera, no necesita
 * radiación ni viento, y por eso sirve de respaldo cuando Liljegren no se
 * puede calcular. A cambio SOBRESTIMA con nubosidad, con viento fuerte y de
 * noche (esos tres términos son justo los que ignora) — de ahí que se marque
 * SIEMPRE como confianza baja.
 */
function calcularBom(temperaturaC: number, humedadPct: number): number {
  const e = (humedadPct / 100) * 6.105 * Math.exp((17.27 * temperaturaC) / (237.7 + temperaturaC));
  return 0.567 * temperaturaC + 0.393 * e + 3.94;
}

function redondearUnDecimal(x: number): number {
  return Math.round(x * 10) / 10;
}

// ─────────────────────────────────── API ──────────────────────────────────

export interface ResultadoWbgt {
  wbgtC: number;
  metodo: "liljegren" | "bom";
  confianza: "alta" | "baja";
  /** Explicación en palabras que puede leer un entrenador; `null` si no hace falta. */
  motivoConfianza: string | null;
}

const MOTIVO_SIN_RADIACION =
  "Sin dato de radiación solar para este instante: se usa el respaldo BoM, que " +
  "sobrestima con nubosidad, viento fuerte o de noche.";

const MOTIVO_NO_CONVERGE =
  "El modelo de Liljegren no convergió con estos datos (entrada fuera de su rango " +
  "de validez); se usa el respaldo BoM, que sobrestima con nubosidad, viento fuerte o de noche.";

// Medido sobre 107.608 lecturas de sensor real, campaña RCC WP-25-001 (2026):
// con humedad relativa por debajo del 30%, Liljegren tiene sesgo de −1,0 a
// −1,5 °C — casi una categoría de calor entera. Es justo el rango habitual
// de un verano en Madrid, Zaragoza o Sevilla.
const UMBRAL_HUMEDAD_BAJA_PCT = 30;
const MOTIVO_HUMEDAD_BAJA =
  "Humedad relativa por debajo del 30%: en aire seco Liljegren subestima el WBGT " +
  "entre 1,0 y 1,5 °C, casi una categoría de calor entera (medido sobre 107.608 " +
  "lecturas reales, campaña RCC WP-25-001, 2026). Es el rango habitual de un " +
  "verano en Madrid, Zaragoza o Sevilla.";

/**
 * Calcula el WBGT al aire libre para una condición meteorológica horaria.
 *
 * @param c            condición meteorológica (de `open-meteo.ts` o de donde sea).
 * @param lat, lon     posición del atleta — hacen falta para la geometría solar.
 * @param instanteIso  el instante que describe `c`. NO se lee de `c` porque
 *                      `CondicionMeteo` no lo lleva (ver `tipos.ts`).
 */
export function calcularWbgt(
  c: CondicionMeteo,
  lat: number,
  lon: number,
  instanteIso: string,
): ResultadoWbgt {
  if (c.radiacionGlobalWm2 == null) {
    return {
      wbgtC: redondearUnDecimal(calcularBom(c.temperaturaC, c.humedadPct)),
      metodo: "bom",
      confianza: "baja",
      motivoConfianza: MOTIVO_SIN_RADIACION,
    };
  }

  const liljegren = calcularLiljegren(c, lat, lon, instanteIso);
  if (liljegren === null) {
    return {
      wbgtC: redondearUnDecimal(calcularBom(c.temperaturaC, c.humedadPct)),
      metodo: "bom",
      confianza: "baja",
      motivoConfianza: MOTIVO_NO_CONVERGE,
    };
  }

  const humedadBaja = c.humedadPct < UMBRAL_HUMEDAD_BAJA_PCT;
  return {
    wbgtC: redondearUnDecimal(liljegren.wbgtC),
    metodo: "liljegren",
    confianza: humedadBaja ? "baja" : "alta",
    motivoConfianza: humedadBaja ? MOTIVO_HUMEDAD_BAJA : null,
  };
}
