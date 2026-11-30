/**
 * SEPARAR LOS PINES DEL MAPA DE «ALREDEDORES» (GUIA-CARRERA.md §6): en una ciudad, los
 * sitios cerca de la salida se amontonan (QA 30-nov, Valencia: dos hoteles a 170 y 190 m
 * quedaban debajo de una farmacia y la etiqueta SALIDA, tapada). Con las posiciones ya en
 * píxeles de la imagen, aparta cada pin numerado de los demás y de las etiquetas de la
 * salida y la meta (que no se mueven), lo justo y sin salirse del lienzo; quien pinta une
 * el pin con su sitio real con una raya (`movido`).
 *
 * Puro y determinista: lo llama `scripts/guia-carrera/mapa.ts` entre medir (MapLibre
 * proyecta) y marcar (los pines con su desplazamiento).
 */

export interface ElementoDelMapa {
  x: number;
  y: number;
  /** Un pin numerado (se mueve) o la etiqueta de la salida o la meta (fija: la de la salida va encima del punto; la de la meta, debajo). */
  tipo: "pin" | "salida" | "meta";
}

export interface PinColocado {
  x: number;
  y: number;
  /** Se apartó de su sitio lo bastante como para pintar la raya que lo une. */
  movido: boolean;
}

/** Las medidas de lo que pinta `mapa.ts` (px CSS): el pin (26 px + 2,5 de borde) y las etiquetas. */
export const MEDIDAS_DE_LOS_PINES = {
  radio: 16,
  hueco: 3,
  etiqueta: { salida: { ancho: 84, alto: 30 }, meta: { ancho: 72, alto: 30 }, separacion: 6 },
  /** Por debajo de esto no se pinta raya: el pin sigue encima de su sitio. */
  minimoParaRaya: 7,
} as const;

interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** La caja de la etiqueta de la salida (encima del punto) o de la meta (debajo). */
export function cajaDeLaEtiqueta(e: ElementoDelMapa): Caja {
  const M = MEDIDAS_DE_LOS_PINES.etiqueta;
  const m = e.tipo === "meta" ? M.meta : M.salida;
  return { x: e.x - m.ancho / 2, y: e.tipo === "meta" ? e.y + M.separacion : e.y - M.separacion - m.alto, ancho: m.ancho, alto: m.alto };
}

/**
 * Las posiciones de los elementos (en el mismo orden): las etiquetas, donde están; los
 * pines, apartados hasta que ninguno pise a otro ni a una etiqueta (o tras
 * `vueltas`), con un tirón suave hacia su sitio para no irse lejos.
 */
export function separarPines(elementos: readonly ElementoDelMapa[], lienzo: { ancho: number; alto: number }, vueltas = 240): PinColocado[] {
  const { radio: R, hueco } = MEDIDAS_DE_LOS_PINES;
  const minimo = 2 * R + hueco;
  const pos = elementos.map((e) => ({ x: e.x, y: e.y }));
  const cajas = elementos.map((e) => (e.tipo === "pin" ? null : cajaDeLaEtiqueta(e)));
  const pines = elementos.map((e, i) => (e.tipo === "pin" ? i : -1)).filter((i) => i >= 0);
  const dentro = (v: number, max: number) => Math.min(max - R - 2, Math.max(R + 2, v));

  for (let vuelta = 0; vuelta < vueltas; vuelta++) {
    // Primero un tirón suave hacia su sitio (para no irse lejos) y dentro del lienzo; luego,
    // apartar: lo último de cada vuelta es separar, así que si nada se pisa, se acaba.
    if (vuelta > 0)
      for (const i of pines) {
        const p = pos[i]!;
        const o = elementos[i]!;
        p.x = dentro(p.x + (o.x - p.x) * 0.02, lienzo.ancho);
        p.y = dentro(p.y + (o.y - p.y) * 0.02, lienzo.alto);
      }
    let algo = false;
    for (const i of pines) {
      const p = pos[i]!;
      // Contra los otros pines: los dos se apartan la mitad.
      for (const j of pines) {
        if (j <= i) continue;
        const q = pos[j]!;
        let dx = q.x - p.x;
        let dy = q.y - p.y;
        let d = Math.hypot(dx, dy);
        if (d >= minimo) continue;
        if (d < 1e-6) {
          // Encima del todo: un ángulo fijo por pareja (determinista).
          const a = ((i * 7 + j * 13) % 12) * (Math.PI / 6);
          [dx, dy, d] = [Math.cos(a), Math.sin(a), 1];
        }
        // Un poco de más (0,5 px): con tres o más juntos, lo justo no acaba de converger.
        const empuje = (minimo - d) / 2 + 0.25;
        p.x -= (dx / d) * empuje;
        p.y -= (dy / d) * empuje;
        q.x += (dx / d) * empuje;
        q.y += (dy / d) * empuje;
        algo = true;
      }
      // Contra las etiquetas: solo se mueve el pin.
      for (const c of cajas) {
        if (!c) continue;
        const cx = Math.min(Math.max(p.x, c.x), c.x + c.ancho);
        const cy = Math.min(Math.max(p.y, c.y), c.y + c.alto);
        const dx = p.x - cx;
        const dy = p.y - cy;
        const d = Math.hypot(dx, dy);
        if (d >= R + hueco) continue;
        if (d < 1e-6) {
          // El centro del pin cae dentro de la caja: hacia fuera por el lado más cercano.
          const izq = p.x - c.x;
          const der = c.x + c.ancho - p.x;
          const arr = p.y - c.y;
          const aba = c.y + c.alto - p.y;
          const menor = Math.min(izq, der, arr, aba);
          const [sx, sy] = menor === arr ? [0, -1] : menor === aba ? [0, 1] : menor === izq ? [-1, 0] : [1, 0];
          p.x += sx * (menor + R + hueco);
          p.y += sy * (menor + R + hueco);
        } else {
          p.x += (dx / d) * (R + hueco - d + 0.5);
          p.y += (dy / d) * (R + hueco - d + 0.5);
        }
        algo = true;
      }
    }
    for (const i of pines) {
      const p = pos[i]!;
      p.x = dentro(p.x, lienzo.ancho);
      p.y = dentro(p.y, lienzo.alto);
    }
    if (!algo) break;
  }
  return elementos.map((e, i) => {
    const p = pos[i]!;
    const x = Math.round(p.x * 10) / 10;
    const y = Math.round(p.y * 10) / 10;
    return { x, y, movido: e.tipo === "pin" && Math.hypot(x - e.x, y - e.y) >= MEDIDAS_DE_LOS_PINES.minimoParaRaya };
  });
}
