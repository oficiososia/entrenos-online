/**
 * aviso-de-dia.ts — EL AVISO DE UN HUECO MOVIDO DE DÍA, en una línea que se
 * lee al derecho («mié → jue · no entrena el mié · el mar pasaría de 2
 * sesiones») para la vista previa de «Aplicar»
 * (`components/grupos/plan-del-grupo/aplicar-dialogo.tsx`). La frase de
 * `elegirDiaDelHueco` (dia-del-hueco.ts) decía el día al que va y luego por
 * qué NO va a otro, y se leía al revés. Lee SU forma; la frase entera sigue
 * a un toque. Lo que no tiene esa forma sale tal cual. PURO.
 */

const DIA_CORTO: Record<string, string> = {
  lunes: "lun",
  martes: "mar",
  miércoles: "mié",
  jueves: "jue",
  viernes: "vie",
  sábado: "sáb",
  domingo: "dom",
};
const corto = (t: string) => t.replace(/\b(lunes|martes|miércoles|jueves|viernes|sábado|domingo)\b/g, (d) => DIA_CORTO[d] ?? d);

export function avisoDeDiaCorto(aviso: string): string {
  const m = /^El grupo lo tiene el (\S+) y (no entrena ese día|ese día no se puede[^.]*?)\. Va al (\S+?)([,:][^.]*)?\.(?:\s+([\s\S]*))?$/.exec(aviso.trim());
  if (!m) return aviso;
  const [, desde = "", motivo = "", hasta = "", cola = "", nota] = m;
  const partes = [`${corto(desde)} → ${corto(hasta)}`, motivo.startsWith("no entrena") ? `no entrena el ${corto(desde)}` : `el ${corto(desde)} no se puede`];
  const choca = /^, el que menos choca de sus días \((.*)\): revísalo$/.exec(cola);
  if (choca) partes.push(`revísalo: ${corto(choca[1]!)}`);
  else if (cola.startsWith(": ") && !/^: (es su día disponible más libre|no choca con lo que ya tiene)/.test(cola)) partes.push(corto(cola.slice(2)));
  if (nota) partes.push(nota);
  return partes.join(" · ");
}
