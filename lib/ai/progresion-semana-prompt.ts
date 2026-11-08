/**
 * progresion-semana-prompt.ts — EL PROMPT de «proponer la semana N+1 del plan
 * del grupo», el ÚNICO: lo usan el banco de pruebas
 * (`scripts/eval/progresion-semana-bucle.ts`, que escribe `prompt-K.md` y
 * `prompt-K-hibrido.md` con él) y producción («Revisar con IA» de «Duplicar
 * semana» con «Progresar», `lib/ai/progresion-semana-revision.ts` y
 * `lib/grupos/duplicar-huecos-escritura.ts`). Lo que se midió es lo que corre:
 * decisión del entrenador, 2-nov-2026 (engram `arquitectura/progresion-con-ia`),
 * con el juez ciego «¿lo aceptaría él?» 0-10: código 5,0 · código + modelo de
 * gama media 6,3 · su semana real 6,6.
 *
 * Contiene la doctrina (sus palabras y sus datos medidos, con los números
 * leídos de las constantes del código, no copiados), su notación de
 * TrainingPeaks, hasta 2 semanas anteriores, la N, el tipo y el bloque de la
 * N+1, el objetivo de horas (`objetivoDeLaSemana`), la propuesta del código si
 * la hay (la variante «híbrida») y el esquema JSON estricto de la respuesta.
 *
 * PURO: sin BD, sin reloj, sin LLM.
 */

import { MICROCYCLE_TYPE_FACTORS } from "@/lib/periodization/microcycle-type-factors";
import { SUBIDA_POR_SEMANA_POR_DEFECTO } from "@/lib/periodization/rampa-del-ciclo";
import { PARAMETROS_DE_TENDENCIA, TECHO_MEDIDO } from "@/lib/periodization/progresar-por-tendencia";
import { RODAJE_LARGO_DESDE_S, SUBIDA_DEL_RODAJE_LARGO } from "@/lib/periodization/progresar-texto";
import { horasDeResistencia, type SesionDelBanco } from "@/lib/periodization/evaluar-progresion-semana";
import { objetivoDelBloqueNuevo, PARAMETROS_DEL_VOLUMEN, type DisciplinaDelVolumen, type HorasPorDisciplina } from "@/lib/grupos/volumen-de-la-semana";
import { PARAMETROS_DE_FORMA } from "@/lib/grupos/forma-nueva";

/* -------------------------------------------------------------------------- */
/* La entrada                                                                  */
/* -------------------------------------------------------------------------- */

/** Una sesión tal como entra en el prompt (con el título propio de TP, si lo trae). */
export type SesionDelPrompt = SesionDelBanco & { titulo_tp?: string | null };

/** Una semana tal como entra en el prompt. */
export interface SemanaDelPrompt {
  lunes: string;
  /** CARGA / IMPACTO / REC… (el `microcycle_type`). */
  tipo: string;
  horasResistencia: number;
  sesiones: readonly SesionDelPrompt[];
}

/** El objetivo de horas de resistencia de la N+1. */
export interface ObjetivoDeLaSemana {
  total: number;
  porDisciplina: Partial<Record<DisciplinaDelVolumen, number>>;
  fuente: "mapa" | "estimado" | "punto_medio";
  explicacion: string;
  /** Lo que recibe el motor (`volumen.horasOrigen` / `horasPorSemana`): solo cuenta su proporción. */
  horasOrigen: HorasPorDisciplina;
  horasDestino: HorasPorDisciplina;
}

export interface EntradaDelPrompt {
  /** El número de caso del banco (solo en el título); ausente en producción. */
  caso?: number;
  /** Las semanas de carga anteriores a la N, de la más antigua a la más reciente (hasta 2). */
  historia: readonly SemanaDelPrompt[];
  n: SemanaDelPrompt;
  siguiente: { lunes: string; tipo: string; mismoBloque: boolean; objetivo: Pick<ObjetivoDeLaSemana, "total" | "porDisciplina" | "explicacion"> };
}

/** ⚠️ Cuántas semanas de carga anteriores a la N ve el prompt (las medidas en el banco). */
export const SEMANAS_DE_HISTORIA = 2;

/* -------------------------------------------------------------------------- */
/* Utilidades de texto                                                         */
/* -------------------------------------------------------------------------- */

export const NOMBRE_DIA = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;

/** Horas en su forma corta: 12,2 → «12h12». */
export const hm = (h: number) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

const r2 = (x: number) => Math.round(x * 100) / 100;

const DISCIPLINAS: DisciplinaDelVolumen[] = ["natacion", "ciclismo", "carrera"];

/* -------------------------------------------------------------------------- */
/* El objetivo de horas                                                        */
/* -------------------------------------------------------------------------- */

/**
 * El objetivo de horas de la N+1: lo que puso él en la N, por disciplina, por
 * la razón del mapa del grupo (N+1 / N) si el mapa cubre las dos semanas; si
 * no, ESTIMADO con la rampa (el factor de su tipo, `MICROCYCLE_TYPE_FACTORS`,
 * y +4 % en el mismo bloque, `SUBIDA_POR_SEMANA_POR_DEFECTO`). En la primera
 * semana de un bloque nuevo con su bloque anterior conocido (`puntoMedio`, lo
 * que duraron su base y su impacto), el total es su PUNTO MEDIO
 * (`objetivoDelBloqueNuevo`, el mismo del motor), repartido como el de arriba. PURA.
 */
export function objetivoDeLaSemana(args: {
  sesionesDeN: readonly SesionDelBanco[];
  mapaN?: HorasPorDisciplina | null;
  mapaS?: HorasPorDisciplina | null;
  tipoN: string;
  tipoS: string;
  mismoBloque: boolean;
  puntoMedio?: { baseS: number; impactoS: number } | null;
}): ObjetivoDeLaSemana {
  const o = objetivoSinBloque(args);
  const b = args.puntoMedio;
  if (!b || !(b.baseS > 0) || !(b.impactoS > 0) || !(o.total > 0)) return o;
  const total = r2(objetivoDelBloqueNuevo(b) / 3600);
  const porDisciplina: Partial<Record<DisciplinaDelVolumen, number>> = {};
  for (const d of DISCIPLINAS) porDisciplina[d] = r2((o.porDisciplina[d] ?? 0) * (total / o.total));
  return {
    ...o,
    total,
    porDisciplina,
    fuente: "punto_medio",
    explicacion: `bloque nuevo: el punto medio entre la base del bloque anterior (${hm(b.baseS / 3600)}) y su impacto (${hm(b.impactoS / 3600)})`,
  };
}

function objetivoSinBloque(args: Parameters<typeof objetivoDeLaSemana>[0]): ObjetivoDeLaSemana {
  const realN: Partial<Record<DisciplinaDelVolumen, number>> = {};
  for (const d of DISCIPLINAS) realN[d] = horasDeResistencia(args.sesionesDeN.filter((x) => x.disciplina === d));
  const mN = args.mapaN;
  const mS = args.mapaS;
  if (mN && mS && DISCIPLINAS.every((d) => (mN[d] ?? 0) > 0)) {
    const por: Partial<Record<DisciplinaDelVolumen, number>> = {};
    for (const d of DISCIPLINAS) por[d] = r2(realN[d]! * ((mS[d] ?? 0) / (mN[d] ?? 1)));
    const total = DISCIPLINAS.reduce((a, d) => a + por[d]!, 0);
    const razon = DISCIPLINAS.reduce((a, d) => a + (mS[d] ?? 0), 0) / DISCIPLINAS.reduce((a, d) => a + (mN[d] ?? 0), 0);
    return {
      total: r2(total),
      porDisciplina: por,
      fuente: "mapa",
      explicacion: `el mapa de temporada del grupo pide ×${razon.toFixed(3).replace(".", ",")} sobre lo que puso él en la semana N`,
      horasOrigen: mN,
      horasDestino: mS,
    };
  }
  const f = (t: string) => MICROCYCLE_TYPE_FACTORS[t] ?? 1;
  const razon = (f(args.tipoS) / f(args.tipoN)) * (args.mismoBloque ? 1 + SUBIDA_POR_SEMANA_POR_DEFECTO : 1);
  const por: Partial<Record<DisciplinaDelVolumen, number>> = {};
  for (const d of DISCIPLINAS) por[d] = r2(realN[d]! * razon);
  return {
    total: r2(DISCIPLINAS.reduce((a, d) => a + por[d]!, 0)),
    porDisciplina: por,
    fuente: "estimado",
    explicacion: `estimado con la rampa del plan: ×${razon.toFixed(3).replace(".", ",")} (${args.tipoN}→${args.tipoS}${args.mismoBloque ? ", +4 % de rampa en el mismo bloque" : ", bloque nuevo"})`,
    horasOrigen: Object.fromEntries(DISCIPLINAS.map((d) => [d, 1])),
    horasDestino: Object.fromEntries(DISCIPLINAS.map((d) => [d, razon])),
  };
}

/* -------------------------------------------------------------------------- */
/* El prompt                                                                   */
/* -------------------------------------------------------------------------- */

export const DOCTRINA = `## La doctrina del entrenador (sus palabras y sus datos medidos)

1. **Progresar es aumentar la CONTINUIDAD** (piezas más largas), **el TIEMPO EN ZONA** (más volumen de trabajo en la zona) **o las dos a la vez.** El nivel del atleta NO es un eje: no se progresa «subiendo de nivel».
2. **P1: estímulo fijo, la dosis progresa.** La sesión sigue siendo la misma (misma función, misma zona, mismo día); lo que se mueve es la dosis.
3. **El paso: ~+10 % por sesión sobre la sesión ENTERA** (medido en sus dos años: P50 +6-11 %). El bloque principal sube más (P50 +25 %: \`8x150\`→\`10x150\`, \`4'\`→\`6'\`).
4. **Sus techos por sesión de una semana de carga a la siguiente** (P75 de sus subidas, medido): bici **+${TECHO_MEDIDO.ciclismo.corta * 100} %** las cortas (< ${RODAJE_LARGO_DESDE_S.ciclismo! / 60}') y **+${TECHO_MEDIDO.ciclismo.larga * 100} %** las largas; carrera **+${TECHO_MEDIDO.carrera.corta * 100} %** las cortas (< ${RODAJE_LARGO_DESDE_S.carrera! / 60}') y **+${TECHO_MEDIDO.carrera.larga * 100} %** las largas; natación **+${TECHO_MEDIDO.natacion.corta * 100} %** (en metros). No los pases.
5. **La palanca depende del deporte:** en natación, sobre todo MÁS REPETICIONES (\`8x150\`→\`10x150\`→\`12x150\`); en bici y carrera, sobre todo ALARGAR LA PIEZA (\`3x16'\`→\`3x18'\`→\`3x20'\`). El descanso casi nunca es el mando de una semana a otra. Consolidar (menos piezas y más largas) es raro.
6. **Rodajes: hay muchos tipos y varios NO progresan.** El regenerativo y el de después de un día duro se repiten igual. El LARGO de la semana (bici ≥ ${RODAJE_LARGO_DESDE_S.ciclismo! / 60}', carrera ≥ ${RODAJE_LARGO_DESDE_S.carrera! / 60}') sube ~+${SUBIDA_DEL_RODAJE_LARGO.porFase.base * 100} % en su grano (bici +${SUBIDA_DEL_RODAJE_LARGO.granoS.ciclismo / 60}', carrera +${SUBIDA_DEL_RODAJE_LARGO.granoS.carrera / 60}'). El rodaje base sube poco y a saltos; el de progresivos rota. La natación no sube por duración.
7. **Su serie manda:** mira cómo movió cada sesión en las semanas anteriores. Si la dejó igual la semana pasada, lo habitual (76 %) es dejarla igual; si subió el mismo número ${PARAMETROS_DE_TENDENCIA.rachaParaSubir} semanas seguidas (aunque no lo mismo: \`4x17'\`→\`4x20'\`→\`4x22'\`), es su tendencia: repite el paso MENOR (\`4x24'\`), sin pasar su techo; tras una subida suelta, no.
8. **El volumen de la semana tiene un objetivo de horas, y CADA DISCIPLINA el suyo** (abajo). Si la semana se queda corta, súbela primero con los **rodajes Z1 cortos de bici y carrera en su grano** (bici ${PARAMETROS_DEL_VOLUMEN.granoS.ciclismo / 60}', carrera ${PARAMETROS_DEL_VOLUMEN.granoS.carrera / 60}'; **${PARAMETROS_DEL_VOLUMEN.granosPorSesion === 1 ? "un grano" : `${PARAMETROS_DEL_VOLUMEN.granosPorSesion} granos`} por sesión**) sin pasar sus techos, y el nado con una repetición más en la serie principal de sus nados; **cada disciplina contra lo SUYO** (sube la que no llega aunque otra se pase; no subas la que ya llega); si falta mucho, UNA sesión más de la disciplina que más falte (como una hermana de esa semana). Su rampa típica es +4 % por semana de carga.
9. **IMPACTO** (el pico del bloque, la última semana de carga antes de la descarga): **la calidad sube un paso por su palanca**, también las series sin zona (\`6x40" Progresivos\`→\`7x40" Progresivos\`); los rodajes siguen su serie.
10. **Bloque nuevo tras una descarga** (la N+1 empieza otro bloque y la semana de antes fue de descarga): ni vuelve a la base del bloque anterior ni sigue al nivel de su impacto: va al **punto medio** (el ${PARAMETROS_DE_TENDENCIA.fraccionDelBloqueNuevo * 100} % del camino de la base al impacto), en las horas de la semana y en cada sesión que viene de su base (\`4x15'\` en la base y \`4x20'\` en el impacto → \`4x17'\`); lo que no se movió en el bloque se queda como está. **Bici y carrera vuelven a la ESTRUCTURA de su bloque** (las sesiones y los días de su impacto, cada una a su punto medio: el largo, la calidad): las de recuperar de la descarga («paseo», «3x3'Z4») dejan su sitio a las del bloque; lo que solo estuvo al final del bloque (sin su base ni su semana del medio) es de su pico y no entra. **El nado sigue desde la descarga**, que ya trae los nados del bloque nuevo; solo el nado que es la MISMA sesión que uno del bloque va a su punto medio. Sin descarga entre medias, la N+1 progresa como una semana de carga normal desde la N.
11. **Las zonas de una sesión suave no se tocan** (un rodaje en Z1 sigue en Z1).
12. **No copies a ciegas, varía:** él repite literal ~1 de cada 5 sesiones (en natación ~1 de cada 4) y reescribe muchos nados con piezas nuevas de su repertorio. Separa lo innegociable (deporte, día, función, zona) de lo que varía (la forma, las piezas, la técnica). Un nado que lleva ${PARAMETROS_DE_FORMA.semanasIgualParaRotarElNado} semanas idéntico se reescribe con otras piezas, a sus mismos metros, su zona y su función (no el que sube por su racha ni la calidad de un IMPACTO, que suben).
13. **La fuerza** mantiene su esquema dentro del bloque: cópiala salvo que haya razón para cambiarla.
14. **La pieza principal** de una sesión es la de más VOLUMEN en zona de calidad (desde Z3), no la de zona más alta; las zancadas y los sprints (menos de 1' o de 200 m) nunca lo son: \`2x(1000/1' Z6 800/1' Z6 600/1' Z6) 6x30"Z8\` progresa por la de 1000, no por las zancadas.
15. **Los metros y la duración que declaras son los del texto que escribes**, con sus vueltas (\`3x\` + \`5x100\` en su línea son +300 m). La duración: lo escrito de más, sumado a la sesión (\`10x1'Z6/2'\`→\`12x1'Z6/2'\` son +6'); «\`18' tras cada bloque\`» crece por cada bloque. Un rodaje nuevo o alargado se escribe limpio (\`60'Z1\`), nunca con los segundos de un registro (\`58'46"Z1\`).

## Su notación (TrainingPeaks)

\`8x100/10"\` = 8 de 100 m con 10" de descanso · \`'\` minutos, \`"\` segundos · zonas \`Z1\`…\`Z8\` · \`PROG 1-4\` progresivo · \`AL\` aletas, \`pa\` palas, \`PN\` piernas, \`br\` pull, \`tubo\` · \`-----\` separa bloques · \`2x( … )\` vueltas · \`R=5'\` recuperación entre series · los rodajes sin más texto se escriben \`90'Z1\`. **Escribe exactamente como él**, sin explicaciones dentro del texto.`;

export const ESQUEMA = `## Formato de la respuesta (estricto)

Responde **SOLO** con un array JSON (sin texto antes ni después, sin \`\`\`), una entrada por sesión de la semana N+1 (también la fuerza):

\`\`\`json
[
  {
    "dia": 1,
    "disciplina": "carrera",
    "texto": "45'Z1",
    "duracion_s": 2700,
    "distancia_m": 8710,
    "cambio": "rodaje corto +5' para llegar al objetivo"
  }
]
\`\`\`

- \`dia\`: 1 = lunes … 7 = domingo.
- \`disciplina\`: \`"natacion"\`, \`"ciclismo"\`, \`"carrera"\` o \`"fuerza"\`.
- \`texto\`: la sesión en SU notación (sin la cabecera «Carrera»/«Natación»; varias líneas con \`\\n\`).
- \`duracion_s\`: segundos (entero) o \`null\`; en bici y carrera es obligatoria.
- \`distancia_m\`: metros (entero) o \`null\`; en natación, los metros del nado.
- \`cambio\`: por qué, en una frase corta (≤ 15 palabras): «igual», «+2 reps en la principal», «nado nuevo, misma función»…`;

export function sesionEnPrompt(s: SesionDelPrompt): string {
  const datos = [
    s.duracion_s != null ? `duracion_s ${s.duracion_s} (${Math.round(s.duracion_s / 60)}')` : "duracion_s null",
    `distancia_m ${s.distancia_m ?? "null"}`,
    ...(s.titulo_tp ? [`título en TP «${s.titulo_tp}»`] : []),
    ...(s.cambio ? [`cambio: ${s.cambio}`] : []),
  ].join(" · ");
  return `- **dia ${s.dia} (${NOMBRE_DIA[s.dia]}) · ${s.disciplina}** · ${datos}\n\n  \`\`\`\n${s.texto
    .split(/\r?\n/)
    .map((l) => `  ${l}`)
    .join("\n")}\n  \`\`\``;
}

export function semanaEnPrompt(titulo: string, s: SemanaDelPrompt): string {
  return `### ${titulo} — lunes ${s.lunes} · ${s.tipo} · ${hm(s.horasResistencia)} de resistencia (${s.sesiones.length} sesiones)\n\n${s.sesiones.map(sesionEnPrompt).join("\n")}`;
}

/**
 * El prompt entero. Con `codigo` (la propuesta del motor), la variante
 * HÍBRIDA: el modelo la revisa y devuelve la semana entera. Con `fijas`, las
 * sesiones de la N+1 que ya están y no se tocan (huecos con cambios
 * individuales de algún atleta): cuentan para las horas, no se proponen. PURA.
 */
export function promptDeLaProgresion(
  c: EntradaDelPrompt,
  codigo?: readonly SesionDelBanco[],
  fijas: readonly SesionDelPrompt[] = [],
): string {
  const o = c.siguiente.objetivo;
  const por = Object.entries(o.porDisciplina)
    .map(([d, h]) => `${d} ${hm(h!)}`)
    .join(" · ");
  const partes = [
    `# Propón la semana siguiente del plan del grupo${c.caso != null ? ` (caso ${c.caso})` : ""}`,
    `Eres el ayudante de un entrenador de triatlón. Te doy las semanas que ÉL escribió a su grupo (en su notación de TrainingPeaks) y tienes que proponer la semana siguiente (N+1) como la escribiría él, siguiendo su doctrina. Lo que propongas se le enseña para que lo acepte o lo cambie.`,
    DOCTRINA,
    `## Las semanas anteriores (de la más antigua a la N)`,
    ...c.historia.map((h, i) => semanaEnPrompt(`Semana N−${c.historia.length - i}`, h)),
    semanaEnPrompt("Semana N (la que se progresa)", c.n),
    `## La semana N+1 que tienes que proponer`,
    [
      `- Lunes **${c.siguiente.lunes}**, tipo **${c.siguiente.tipo}**${c.siguiente.tipo === "IMPACTO" ? " (el pico del bloque: la calidad sube un paso)" : ""}.`,
      `- ${c.siguiente.mismoBloque ? "**Mismo bloque** que la N: se sigue progresando." : "**Bloque nuevo**: tras una descarga, al punto medio entre la base del bloque anterior y su impacto; sin descarga entre medias, como una carga normal desde la N (doctrina #10)."}`,
      `- **Objetivo de horas de resistencia (nado + bici + carrera): ${hm(o.total)}** (${por}); la N tuvo ${hm(c.n.horasResistencia)}. Origen: ${o.explicacion}.`,
    ].join("\n"),
  ];
  if (codigo) {
    partes.push(
      `## La propuesta del motor (código)`,
      `El motor de la app ya ha propuesto esta N+1 con sus reglas (\`cambio\` = qué regla decidió: «meseta» = la serie la dejó igual, «racha» = repite su paso (el menor de sus dos últimas subidas), «punto medio» = la primera de un bloque nuevo, entre su base y su impacto, «regla» = reglas fijas, «volumen» = para llegar al objetivo, «forma» = otra forma de su repertorio). **Revísala: quédate con lo que esté bien y corrige lo que no siga su doctrina.** Devuelve la semana ENTERA (también lo que no cambies), y en \`cambio\` di si la mantienes o qué corriges.`,
      codigo.map(sesionEnPrompt).join("\n"),
    );
  }
  if (fijas.length > 0) {
    partes.push(
      `## Sesiones de la N+1 que ya están fijadas`,
      `Estas ya están en la semana y **no se tocan** (tienen cambios individuales de algún atleta). Suman ${hm(horasDeResistencia(fijas))} al objetivo de horas. **No las incluyas en tu respuesta** ni pongas otra sesión de su mismo día y deporte.`,
      fijas.map(sesionEnPrompt).join("\n"),
    );
  }
  partes.push(ESQUEMA);
  return partes.join("\n\n") + "\n";
}
