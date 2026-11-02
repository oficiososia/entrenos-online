/**
 * marcas-del-porque.ts — LAS MARCAS CORTAS del porqué de una sesión «por
 * lesión» («rodilla derecha · vuelta progresiva · ≤Z2»), leídas de su frase
 * (`porque` de lib/athletes/lesiones/adaptar.ts: «por lesión: <zona> · <etapa>
 * · <sesión> → <qué sale> (<marco>)»). Lo que no reconoce no sale: la frase
 * entera sigue a un toque (`PorqueAlTocar`). Vive fuera de
 * lib/athletes/lesiones/ porque solo lee su texto para pintarlo; si el motor
 * llega a dar estos datos sueltos, esto sobra. Lo pinta
 * `components/athletes/lesiones/fila-por-lesion.tsx`. PURO.
 */

export function marcasDelPorque(porque: string): string[] {
  const [antes = "", despues = ""] = porque.split("→");
  const partes = antes
    .replace(/^\s*por lesión:\s*/i, "")
    .split("·")
    .map((x) => x.trim())
    .filter(Boolean);
  const marcas = partes.slice(0, 2);
  const tope = /pasa de (Z\d)/i.exec(despues) ?? /por encima de (Z\d)/i.exec(despues);
  if (tope) marcas.push(`≤${tope[1]!.toUpperCase()}`);
  const minutos = /(\d+)′ como máximo/.exec(despues);
  if (minutos) marcas.push(`≤${minutos[1]}′`);
  return marcas;
}
