/**
 * pieza-de-la-zona.ts — A QUÉ TROZO DEL TEXTO le cambia la zona el selector de
 * zona de una copia (los retoques rápidos de «Duplicar semana» del grupo):
 * comparando el texto con el que deja otra zona (`zonasDelTexto`,
 * progresar-texto.ts, cambia la única que escribe —todas— o la de su pieza
 * principal), «30"Z7» o «8x400 Z4»; «todo» si cambia más de una. Lo pinta
 * `components/grupos/plan-del-grupo/duplicar-semana-del-grupo.tsx` junto a
 * los chips Z1–Z8. PURO.
 */

export function piezaQueCambiaDeZona(texto: string, otro: string): string | null {
  const cambian = [...texto.matchAll(/Z\d/gi)].filter((m) => otro.slice(m.index!, m.index! + m[0].length).toUpperCase() !== m[0].toUpperCase());
  if (cambian.length === 0) return null;
  if (cambian.length > 1) return "todo";
  const i = cambian[0]!.index!;
  const corte = /[\s/]/;
  let ini = i;
  while (ini > 0 && !corte.test(texto[ini - 1]!)) ini -= 1;
  // «8x400 Z4»: la zona suelta va con la dosis de delante (en su misma línea).
  if (ini === i) {
    while (ini > 0 && /[ \t]/.test(texto[ini - 1]!)) ini -= 1;
    while (ini > 0 && !corte.test(texto[ini - 1]!)) ini -= 1;
  }
  let fin = i + cambian[0]![0].length;
  while (fin < texto.length && !corte.test(texto[fin]!)) fin += 1;
  return texto.slice(ini, fin);
}
