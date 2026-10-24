// ESPEJO de entrenos-atleta/lib/carga/ejes-de-grafica.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LOS EJES DE LAS GRÁFICAS DE CARGA — lo puro: escalas con números redondos y
 * las marcas de fecha del eje X. Lo usan `components/carga/pmc-chart.tsx`,
 * `components/carga/grafica-de-picos.tsx` (y su eje de ritmo, `marcasDeRitmo`)
 * y `components/carga/barras-semanales.tsx`.
 *
 * Puro, sin reloj: las fechas son `AAAA-MM-DD` y se leen en UTC.
 */

/** El paso «redondo» (1, 2, 2,5 o 5 × 10^n) para que `max` quepa en unas `marcas` divisiones. */
export function pasoRedondo(max: number, marcas = 4): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const bruto = max / marcas;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pot >= bruto) return m * pot;
  return 10 * pot;
}

/** Las marcas del eje, de 0 al primer múltiplo del paso que cubre `max`. */
export function marcasDelEje(max: number, marcas = 4): { paso: number; tope: number; valores: number[] } {
  const paso = pasoRedondo(max, marcas);
  const tope = Math.max(paso, Math.ceil(max / paso) * paso);
  const valores: number[] = [];
  for (let v = 0; v <= tope + 1e-9; v += paso) valores.push(Math.round(v * 1000) / 1000);
  return { paso, tope, valores };
}

/**
 * Las marcas de un eje de RITMO (segundos por km) que cubre `[min, max]`: un
 * paso redondo de reloj (10 s, 15 s, 30 s, 1 min, 2 min, 5 min) para unas
 * `marcas` divisiones, con los extremos en múltiplos del paso.
 */
export function marcasDeRitmo(min: number, max: number, marcas = 4): { desde: number; hasta: number; valores: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    const base = Number.isFinite(min) ? Math.floor(min / 30) * 30 : 0;
    return { desde: base, hasta: base + 60, valores: [base, base + 30, base + 60] };
  }
  const bruto = (max - min) / marcas;
  const paso = [10, 15, 30, 60, 120, 300].find((p) => p >= bruto) ?? 600;
  const desde = Math.floor(min / paso) * paso;
  const hasta = Math.ceil(max / paso) * paso;
  const valores: number[] = [];
  for (let v = desde; v <= hasta; v += paso) valores.push(v);
  return { desde, hasta, valores };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** «mié 14 mar 2026». */
export function fechaLarga(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Las marcas del eje X de una serie diaria: el día 1 de cada mes si la serie
 * pasa de ~10 semanas (de cada 2 o 3 meses si es muy larga), si no cada lunes.
 * La etiqueta lleva el año («ene 26») en enero y en la primera marca.
 */
export function marcasDeFechas(dias: readonly string[], maximo = 8): Array<{ i: number; etiqueta: string }> {
  if (dias.length === 0) return [];
  const mensual = dias.length > 70;
  const candidatas: number[] = [];
  dias.forEach((d, i) => {
    const f = new Date(`${d}T00:00:00Z`);
    if (mensual ? f.getUTCDate() === 1 : f.getUTCDay() === 1) candidatas.push(i);
  });
  const cada = Math.max(1, Math.ceil(candidatas.length / maximo));
  const elegidas = candidatas.filter((_, k) => k % cada === 0);
  return elegidas.map((i, k) => {
    const f = new Date(`${dias[i]}T00:00:00Z`);
    const mes = MESES[f.getUTCMonth()];
    const conAnio = k === 0 || f.getUTCMonth() === 0;
    const etiqueta = mensual
      ? `${mes}${conAnio ? ` ${String(f.getUTCFullYear()).slice(2)}` : ""}`
      : `${f.getUTCDate()} ${mes}`;
    return { i, etiqueta };
  });
}
