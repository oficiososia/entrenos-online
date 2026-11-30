/**
 * EL INFORME EN DENSO, para el entrenador (antes la página
 * `/carreras/informes/[id]`): lo mismo que ve la persona, y además lo que no
 * ve: la REGLA y el GRADO de cada cifra y quién redactó cada párrafo (la IA
 * validada, las reglas o el entrenador), y lo oculto: el entrenador SÍ lo ve,
 * tachado y con la marca «oculto» (la sección, sus cifras, el calendario de
 * «Días previos» y las horas del «Día D»), porque la persona no lo verá.
 * De los bloques del 28-nov enseña lo que lleva números (día D con la regla o
 * la fuente oficial de cada hora, luz y neopreno), y del 29-nov, LAS TOMAS
 * (`TomasDelEntrenador`, regla TM, NUTRICION-TOMAS §5): la tabla, lo que
 * lleva, lo que da la carrera con su certeza y, solo para él, la columna ⚠
 * de cada producto (sin verificar, sodio derivado de la sal, la discrepancia
 * del catálogo, «probable»). Las filas de la tabla de cifras de la revisión
 * (Tomas, Cafeína, lo de la carrera) salen de `filasDeLasTomas`.
 *
 * Sin estado ni datos propios: lo pintan la revisión (`revision.tsx`, en el
 * cliente, con `pieDeSeccion` para editar en su sitio) y la vista de lo
 * entregado. El calendario y el día D (`CalendarioDelPlan`, `DiaDeLaCarrera`)
 * los reutiliza, sin trazas, la hoja A4 que se entrega en PDF
 * (`informe-a4.tsx`). Pendiente (fase 2): el pintor de Nexo
 * (`informe-impreso*.tsx`) nace aquí y Nexo lo espeja.
 */
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { avisosDeCafeina, fmtHoraDelDiaD, TEXTO_DEL_DIA_D, textoDeLaOleada } from "@/lib/preparacion-carrera/dia-d";
import { fmtDia, fmtDuracion, fmtFecha, fmtRango, fmtRangoDeRitmo, fmtReloj, textoDelEvento } from "@/lib/preparacion-carrera/informe";
import { fmtDiferencia } from "@/lib/preparacion-carrera/luz";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";
import { REGLAS_DE_NEOPRENO, TEXTO_DEL_NEOPRENO } from "@/lib/preparacion-carrera/material";
import type { CifrasDelInforme, FotoDeLaCarrera, RespuestasDelFormulario, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import {
  avisosDeNoLlega,
  cabeceraDeLasTomas,
  filasDeLaCarrera,
  filasDeLasTomas as filasDeLasTomasEnPapel,
  fmtKm,
  hayTomasQuePintar,
  loQueLleva,
  nombreDelProducto,
  tambienLleva,
  textoDeLoQueLleva,
  textoDelSodioDerivado,
  TIPO_DEL_PRODUCTO,
  TRAMO_DE_LA_TOMA,
  unidadDelProducto,
} from "@/lib/preparacion-carrera/pintar-tomas";
import type { ProductoDeNutricion, ProductoDelPlan } from "@/lib/preparacion-carrera/productos";
import { numeroDeTomas, type TomasDelPlan } from "@/lib/preparacion-carrera/tomas";
import { estaVisible, type ClaveDeSeccion } from "@/lib/preparacion-carrera/motor/secciones";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import type { Traza } from "@/lib/preparacion-carrera/reglas";
import { cn } from "@/lib/utils";

import { AVISO, AVISO_DE_LAS_TOMAS, COMPARACION, ESTADO_DE_LAS_TOMAS, MOTIVO_DE_LA_BANDA, MOTIVO_DEL_RITMO, MOTIVO_SIN_CAFEINA, ORIGEN_DEL_AGUA, TIPO_DE_HIDRATOS } from "./etiquetas";

export const GRADO: Record<string, string> = { alta: "alta", moderada: "moderada", baja: "baja", muy_baja: "muy baja", ausente: "sin estudio" };

/** La marca de lo que el entrenador ocultó: él lo ve, la persona no. */
export function MarcaDeOculto() {
  return <Badge variant="outline" className="border-dashed text-muted-foreground">oculto</Badge>;
}

export function TrazaCorta({ t }: { t: Traza }) {
  return (
    <span className="font-mono text-[11px] text-muted-foreground">
      {t.regla} · {GRADO[t.grado] ?? t.grado}
      {t.propuesta ? " · propuesta" : ""}
      {t.extrapolado ? " · extrapolado" : ""}
    </span>
  );
}

/** Qué respuesta de la persona mueve cada cifra (D2: la cifra se cambia por ahí). */
export type AccionDeCifra = { tipo: "respuesta"; clave: keyof RespuestasDelFormulario } | null;

export interface FilaDeCifra {
  clave: string;
  /** La sección de la que es la cifra: si está oculta, la cifra tampoco sale a la persona. */
  seccion: ClaveDeSeccion;
  dato: string;
  valor: string;
  /** La unidad con la que acaba `valor` («g/h», «/km»…), para pintarla aparte (las cifras grandes del informe); null = sin unidad. */
  unidad: string | null;
  traza: Traza;
  fuente: string;
  accion: AccionDeCifra;
}

/** Las cifras principales del plan, con su traza, de dónde salen y por dónde se cambian. */
export function filasDeCifras(plan: PlanDelInforme, cifras: CifrasDelInforme, respuestas: RespuestasDelFormulario): FilaDeCifra[] {
  const delTiempo = cifras.clima?.origen === "prevision" ? "previsión" : "típico del mes";
  const deLaMarca = respuestas.marca_s ? "marca" : respuestas.tiempo_objetivo_min ? "objetivo" : "—";
  return [
    { clave: "duracion", seccion: "resumen", dato: "Duración", valor: plan.duracion.min ? fmtDuracion(plan.duracion.min * 60) : "—", unidad: null, traza: plan.duracion, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "tiempo_objetivo_min" } },
    { clave: "hidratos", seccion: "nutricion", dato: "Hidratos", valor: plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : plan.hidratos.tipo, unidad: plan.hidratos.g_h ? "g/h" : null, traza: plan.hidratos, fuente: "consenso", accion: { tipo: "respuesta", clave: "hidratos_entreno_g_h" } },
    { clave: "bebida", seccion: "nutricion", dato: "Bebida", valor: plan.bebida.banda ?? plan.bebida.motivo ?? "—", unidad: null, traza: plan.bebida, fuente: delTiempo, accion: null },
    { clave: "sodio", seccion: "nutricion", dato: "Sodio", valor: plan.sodio.banda ?? plan.sodio.motivo ?? "—", unidad: null, traza: plan.sodio, fuente: delTiempo, accion: null },
    { clave: "ritmo", seccion: "gestion", dato: "Ritmo", valor: plan.ritmo.tramos[0] ? fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km) : (plan.ritmo.motivo ?? "—"), unidad: plan.ritmo.tramos[0] ? "/km" : null, traza: plan.ritmo, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "marca_s" } },
    { clave: "tiempo", seccion: "gestion", dato: "Tiempo final", valor: plan.ritmo.tiempo_s ? fmtEntre(fmtReloj(plan.ritmo.tiempo_s.rapido), fmtReloj(plan.ritmo.tiempo_s.lento)) : "—", unidad: null, traza: plan.ritmo, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "tiempo_objetivo_min" } },
    { clave: "bici", seccion: "gestion", dato: "Bici", valor: plan.bici.aplica ? (plan.bici.pct_ftp ? fmtRango(plan.bici.pct_ftp, "% FTP") : "sin fijar") : "—", unidad: plan.bici.pct_ftp ? "% FTP" : null, traza: plan.bici, fuente: "—", accion: null },
    { clave: "afinamiento", seccion: "dias_previos", dato: "Afinamiento", valor: plan.afinamiento.dias ? fmtRango(plan.afinamiento.dias, "días") : "—", unidad: plan.afinamiento.dias ? "días" : null, traza: plan.afinamiento, fuente: "—", accion: null },
  ];
}

/**
 * El valor de una cifra para el ENTRENADOR: cuando no hay número, `valor`
 * lleva la clave del motivo (`sin_marca_ni_objetivo`, `menos_de_60_min`,
 * `nada`…) y aquí pasa por su rótulo (`etiquetas.ts`). `valor` sigue siendo la
 * clave porque el papel de la persona (`cifraParaLaPersona`, informe-carrera)
 * decide con ella qué enseña.
 */
export function valorDeCifra(f: Pick<FilaDeCifra, "clave" | "valor">): string {
  const v = f.valor;
  if (f.clave === "ritmo" && v in MOTIVO_DEL_RITMO) return MOTIVO_DEL_RITMO[v as keyof typeof MOTIVO_DEL_RITMO];
  if ((f.clave === "bebida" || f.clave === "sodio") && v in MOTIVO_DE_LA_BANDA) return MOTIVO_DE_LA_BANDA[v as keyof typeof MOTIVO_DE_LA_BANDA];
  if (f.clave === "hidratos" && v in TIPO_DE_HIDRATOS) return TIPO_DE_HIDRATOS[v as keyof typeof TIPO_DE_HIDRATOS];
  return v;
}

/* ── Las tomas en la tabla de cifras de la revisión ──────────────────────── */

/** Qué respuestas mueven una fila de las tomas: los productos o las dos de la cafeína. */
export type AccionDeLasTomas = "productos" | "cafeina" | null;

/** La marca de la cafeína con calor en la revisión (el aviso `con_calor`, VALIDACION-SALUD-CONSUMO §2.3). */
export const CAFEINA_CON_CALOR = "⚠ Cafeína con calor: confírmala";

export interface FilaDeLasTomas {
  clave: string;
  dato: string;
  valor: string;
  traza: Traza;
  fuente: string;
  accion: AccionDeLasTomas;
}

const conMayuscula = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;

/**
 * Las filas de las tomas en la tabla de cifras (§5): «Tomas» (cuántas y lo que
 * sale frente a la banda, TM), «Cafeína» (desde dónde y cuánta, o por qué no,
 * R11) y una por lo que da la carrera (sus km y su certeza). Sin `plan.tomas`
 * (versiones de antes del 29-nov), nada.
 */
export function filasDeLasTomas(plan: PlanDelInforme): FilaDeLasTomas[] {
  const t = plan.tomas as TomasDelPlan | undefined;
  if (!t) return [];
  const conseguido = t.tramos.map((x) => `≈${x.conseguido_g_h} g/h (${x.banda_g_h.min}–${x.banda_g_h.max})`).join(" · ");
  const tomas: FilaDeLasTomas = {
    clave: "tomas",
    dato: "Tomas",
    valor: t.estado === "plan" ? `${numeroDeTomas(t)} · ${conseguido}` : ESTADO_DE_LAS_TOMAS[t.estado],
    traza: t,
    fuente: t.productos.length > 0 ? "productos" : "—",
    accion: "productos",
  };
  const c = t.cafeina;
  const enCarrera = c.total_mg > 0 ? `${c.desde_km !== null ? `desde km ${fmtKm(c.desde_km)}` : c.desde_min !== null ? `desde ${c.desde_min} min` : "en carrera"} · ${c.total_mg} mg` : "sin cafeína en las tomas";
  const antes = plan.cafeina.antes_mg_max ? `antes: hasta ${plan.cafeina.antes_mg_max} mg` : null;
  const cafeina: FilaDeLasTomas = {
    clave: "cafeina",
    dato: "Cafeína",
    // Con calor (banda alta) la EFSA no la evaluó: se queda, pero el entrenador la confirma (VALIDACION-SALUD-CONSUMO §2.3).
    // La marca es la del aviso `con_calor` de la fila `cafeina` del día D (`avisosDeCafeina`, el mismo criterio): también
    // con solo la de antes de la salida. Es la ÚNICA marca de la revisión para esto.
    valor: [
      c.aplica ? [enCarrera, antes].filter(Boolean).join(" · ") : `no · ${c.motivo ? MOTIVO_SIN_CAFEINA[c.motivo] : "—"}`,
      avisosDeCafeina(plan, null).includes("con_calor") ? CAFEINA_CON_CALOR : null,
    ]
      .filter(Boolean)
      .join(" · "),
    traza: plan.cafeina,
    fuente: "respuestas",
    accion: "cafeina",
  };
  const deLaCarrera = t.carrera.map(
    (x, i): FilaDeLasTomas => {
      const p = x.producto !== null ? t.productos[x.producto] : null;
      return {
        clave: `carrera_${i}`,
        dato: p ? `${conMayuscula(TIPO_DEL_PRODUCTO[p.tipo])} de carrera` : "De la carrera",
        valor: `km ${x.km.map(fmtKm).join(" · ")} · ${x.certeza} · ${COMPARACION[x.estado]}${x.cuenta ? " · cuenta" : ""}`,
        traza: t,
        fuente: x.texto_oficial,
        accion: null,
      };
    },
  );
  return [tomas, cafeina, ...deLaCarrera];
}

/** Las marcas ⚠ de un producto, solo para el entrenador (§5): sin verificar, sodio de la sal, discrepancia, probable. */
export function avisosDelProducto(p: ProductoDelPlan, catalogo: readonly ProductoDeNutricion[] = []): string[] {
  const fuera: string[] = [];
  if (!p.verificado) fuera.push("sin verificar");
  if (p.sodio_origen === "derivado_de_sal" && p.sodio_mg !== null) fuera.push("sodio de la sal");
  const ficha = p.producto_id ? catalogo.find((c) => c.id.toLowerCase() === p.producto_id!.toLowerCase()) : null;
  if (ficha?.discrepancia) fuera.push(ficha.discrepancia);
  if (p.certeza === "probable") fuera.push("probable");
  return fuera;
}

/**
 * EL BLOQUE DE LAS TOMAS para el entrenador: lo que verá la persona (las
 * mismas filas que el A4, `pintar-tomas.ts`) con la regla y el grado, los
 * productos con sus cifras por unidad y la columna ⚠, y los avisos de TM.
 */
export function TomasDelEntrenador({ tomas, catalogo = [], oculto = false }: { tomas: TomasDelPlan | null | undefined; catalogo?: readonly ProductoDeNutricion[]; oculto?: boolean }) {
  if (!hayTomasQuePintar(tomas)) return null;
  const t = tomas;
  const filas = filasDeLasTomasEnPapel(t);
  const tri = t.tramos.length > 1;
  const llevar = loQueLleva(t);
  const tambien = tambienLleva(t);
  const carrera = filasDeLaCarrera(t, "entrenador");
  const noLlega = avisosDeNoLlega(t);
  return (
    <section aria-labelledby="tomas-d" className={cn("flex flex-col gap-2", oculto && "opacity-60")}>
      <h2 id="tomas-d" className="flex flex-wrap items-center gap-2 text-lg font-semibold">
        <span className={cn(oculto && "line-through")}>Tomas</span> {oculto ? <MarcaDeOculto /> : null} <TrazaCorta t={t} />
        <span className="text-xs font-normal text-muted-foreground">{ESTADO_DE_LAS_TOMAS[t.estado]}</span>
      </h2>
      {cabeceraDeLasTomas(t).map((c) => (
        <p key={c} className="text-sm tabular-nums text-muted-foreground">
          {c}
        </p>
      ))}
      {filas.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Tomas">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                {tri ? (
                  <th scope="col" className="py-1 pr-2 font-medium">
                    Tramo
                  </th>
                ) : null}
                <th scope="col" className="py-1 pr-2 font-medium">Km</th>
                <th scope="col" className="py-1 pr-2 font-medium">{tri ? "Min del tramo" : "Hora carrera"}</th>
                <th scope="col" className="py-1 pr-2 font-medium">Qué</th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">Hidr.</th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">Cafeína</th>
                <th scope="col" className="py-1 font-medium">Dónde</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i} className="border-t border-border">
                  {tri ? <td className="py-1 pr-2 text-xs">{TRAMO_DE_LA_TOMA[f.tramo]}</td> : null}
                  <td className="py-1 pr-2 tabular-nums">{f.km}</td>
                  <td className="py-1 pr-2 tabular-nums">{f.hora}</td>
                  <td className="py-1 pr-2">{f.que}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{f.hidratos}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{f.cafeina ?? ""}</td>
                  <td className="py-1 text-xs">{f.donde === "puesto" ? "puesto" : "suyo"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {llevar.length > 0 ? <p className="text-sm">Lleva: {llevar.map(textoDeLoQueLleva).join(" · ")}</p> : null}
      {tambien.length > 0 ? <p className="text-sm text-muted-foreground">Fuera del reparto: {tambien.join(" · ")}</p> : null}
      {carrera.length > 0 ? (
        <table className="w-full text-sm" aria-label="Lo que da la carrera">
          <tbody>
            {carrera.map((c, i) => (
              <tr key={i} className="border-t border-border align-top">
                <td className="w-28 py-1 pr-2 text-xs tabular-nums">km {c.km}</td>
                <td className="py-1 pr-2">{c.dice}</td>
                <td className="py-1 text-xs">
                  {c.porque}
                  {c.info ? <span className="block text-muted-foreground">{c.info}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {t.productos.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label="Productos de las tomas">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="py-1 pr-2 font-medium">Producto</th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">Hidr.</th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">Cafeína</th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">Sodio</th>
                <th scope="col" className="py-1 pr-2 font-medium">Cifras</th>
                <th scope="col" className="py-1 font-medium">⚠</th>
              </tr>
            </thead>
            <tbody>
              {t.productos.map((p, i) => {
                const avisos = avisosDelProducto(p, catalogo);
                const unidad = unidadDelProducto(p);
                return (
                  <tr key={i} className="border-t border-border align-top">
                    <td className="py-1 pr-2">
                      {nombreDelProducto(p)}
                      <span className="block text-xs text-muted-foreground">
                        {p.certeza ? "de la carrera" : p.origen === "libre" ? "escrito de su envase" : "suyo"} · {TIPO_DEL_PRODUCTO[p.tipo]}
                        {unidad ? ` · ${unidad}` : ""}
                      </span>
                    </td>
                    <td className="py-1 pr-2 text-right tabular-nums">{p.hidratos_g !== null ? `${fmtKm(p.hidratos_g)} g` : "?"}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{p.cafeina_mg === null ? "?" : p.cafeina_mg === 0 ? "—" : `${p.cafeina_mg} mg`}</td>
                    <td className="py-1 pr-2 text-right tabular-nums">{p.sodio_mg === null ? "?" : p.sodio_origen === "derivado_de_sal" ? textoDelSodioDerivado(p.sodio_mg) : `${p.sodio_mg} mg`}</td>
                    <td className="py-1 pr-2 text-xs">
                      {p.fuente_url ? (
                        <a href={p.fuente_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-2">
                          {p.verificado_at ?? "fuente"} ↗
                        </a>
                      ) : (
                        "su envase"
                      )}
                    </td>
                    <td className="py-1 text-xs text-amber-700 dark:text-amber-400">{avisos.join(" · ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {noLlega.length > 0 || t.avisos.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Avisos de las tomas: {t.avisos.map((a) => AVISO_DE_LAS_TOMAS[a]).join(" · ")}
          {noLlega.length > 0 ? ` — ${noLlega.join(" ")}` : ""}
        </p>
      ) : null}
    </section>
  );
}

/** Los avisos de la versión, con su rótulo. */
export const textoDeLosAvisos = (avisos: readonly string[]): string => avisos.map((a) => AVISO[a as keyof typeof AVISO] ?? "aviso sin rótulo").join(" · ") || "ninguno";

const ORIGEN: Record<string, string> = { ia: "IA", reglas: "reglas", entrenador: "entrenador" };

export function InformeDenso({
  carrera,
  cifras,
  secciones,
  conCifras = true,
  pieDeSeccion,
  cabeceraDeSeccion,
  catalogo,
}: {
  carrera: FotoDeLaCarrera;
  cifras: CifrasDelInforme;
  secciones: readonly SeccionDelInforme[];
  /** false = las cifras van aparte (la tabla de la revisión). */
  conCifras?: boolean;
  /** Lo que va debajo de cada sección (el editor en su sitio). */
  pieDeSeccion?: (s: SeccionDelInforme) => React.ReactNode;
  /** Lo que va a la derecha del título de cada sección (editar, ocultar). */
  cabeceraDeSeccion?: (s: SeccionDelInforme) => React.ReactNode;
  /** El catálogo de productos leído (para la discrepancia de cada ficha en las tomas). */
  catalogo?: readonly ProductoDeNutricion[];
}) {
  // Sin plan (el alcance genérico, la guía: no hay plan de nadie) solo falta lo que sale de él: las cifras y el calendario.
  const plan = cifras.plan as PlanDelInforme | undefined;
  const oculta = (k: ClaveDeSeccion) => !estaVisible(secciones, k);
  return (
    <div className="flex flex-col gap-5">
      {conCifras && plan ? (
        <section aria-label="Cifras" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {filasDeCifras(plan, cifras, {}).map((f) => (
            <div key={f.clave} className={cn("rounded-lg border border-border px-3 py-2", oculta(f.seccion) && "border-dashed opacity-60")}>
              <p className="flex items-center gap-1 text-xs uppercase tracking-wide text-muted-foreground">
                {f.dato} {oculta(f.seccion) ? <MarcaDeOculto /> : null}
              </p>
              <p className={cn("text-base font-semibold tabular-nums text-foreground", oculta(f.seccion) && "line-through")}>{valorDeCifra(f)}</p>
              <TrazaCorta t={f.traza} />
            </div>
          ))}
        </section>
      ) : null}

      <section aria-label="Texto del informe" className="flex flex-col gap-2">
        {secciones.map((s) => (
          <div key={s.clave} className={cn("rounded-lg border border-border px-3 py-2 text-sm", s.visible === false && "border-dashed opacity-60")}>
            <div className="mb-1 flex min-h-11 flex-wrap items-center gap-2">
              <p className={cn("font-medium", s.visible === false && "line-through")}>{s.titulo}</p>
              <Badge variant={s.origen === "ia" ? "secondary" : "outline"}>{ORIGEN[s.origen ?? "reglas"] ?? s.origen}</Badge>
              {s.visible === false ? <MarcaDeOculto /> : null}
              {cabeceraDeSeccion ? <div className="ml-auto flex items-center gap-1">{cabeceraDeSeccion(s)}</div> : null}
            </div>
            <p className="whitespace-pre-line text-foreground">{s.texto}</p>
            {pieDeSeccion ? pieDeSeccion(s) : null}
          </div>
        ))}
      </section>

      {plan ? <TomasDelEntrenador tomas={plan.tomas} catalogo={catalogo} oculto={oculta("nutricion")} /> : null}

      {plan ? <CalendarioDelPlan plan={plan} carrera={carrera} conTrazas oculto={oculta("dias_previos")} /> : null}

      <DiaDeLaCarrera cifras={cifras} conTrazas diaDOculto={oculta("dia_d")} />

      <p className="text-xs text-muted-foreground">Avisos: {textoDeLosAvisos(cifras.avisos)}</p>
    </div>
  );
}

/**
 * El calendario de los días previos (`plan.calendario`); con o sin la regla y
 * el grado de cada evento. `oculto`: «Días previos» está oculta (solo la
 * revisión lo pinta así; el A4 no lo pinta).
 */
export function CalendarioDelPlan({ plan, carrera, conTrazas = false, oculto = false }: { plan: PlanDelInforme; carrera: FotoDeLaCarrera; conTrazas?: boolean; oculto?: boolean }) {
  if (plan.calendario.length === 0) return null;
  return (
    <section aria-labelledby={`cal-${conTrazas ? "d" : "p"}`} className={cn("flex flex-col gap-2", oculto && "opacity-60")}>
      <h2 id={`cal-${conTrazas ? "d" : "p"}`} className="flex items-center gap-2 text-lg font-semibold">
        <span className={cn(oculto && "line-through")}>Días previos</span> {oculto ? <MarcaDeOculto /> : null}
      </h2>
      <table className="w-full text-sm">
        <tbody>
          {plan.calendario.map((d) => (
            <tr key={d.dia} className="border-t border-border align-top">
              <td className="w-14 py-1.5 font-mono text-xs tabular-nums">{fmtDia(d.dia)}</td>
              <td className="w-28 py-1.5 text-xs text-muted-foreground">{fmtFecha(d.fecha, false, false)}</td>
              <td className="py-1.5">
                {d.eventos.map((e) => (
                  <p key={e.clave}>
                    {textoDelEvento(e.clave, plan, carrera)} {conTrazas ? <TrazaCorta t={e} /> : null}
                  </p>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * El día de la carrera: las horas del día D (regla u oficial), la luz y el
 * neopreno. `diaDOculto`: «El día D» está oculta; sus horas salen tachadas y
 * marcadas (la luz es de «El tiempo» y el neopreno, de la normativa: siguen).
 */
export function DiaDeLaCarrera({ cifras, conTrazas = false, diaDOculto = false }: { cifras: CifrasDelInforme; conTrazas?: boolean; diaDOculto?: boolean }) {
  if (!cifras.dia_d && !cifras.luz && !cifras.material?.neopreno) return null;
  return (
    <section aria-labelledby={`dia-d-${conTrazas ? "d" : "p"}`} className="flex flex-col gap-2">
      <h2 id={`dia-d-${conTrazas ? "d" : "p"}`} className="text-lg font-semibold">Día de la carrera</h2>
      <table className="w-full text-sm">
        <tbody>
          {(cifras.dia_d?.filas ?? []).map((f) => (
            <tr key={f.clave} className={cn("border-t border-border align-top", diaDOculto && "opacity-60")}>
              <td className={cn("w-40 py-1.5 font-mono text-xs", diaDOculto && "line-through")}>{fmtHoraDelDiaD(f)}</td>
              <td className="py-1.5">
                <span className={cn(diaDOculto && "line-through")}>
                  {TEXTO_DEL_DIA_D[f.clave]}
                  {f.clave === "salida" && textoDeLaOleada(cifras.dia_d) ? ` · ${textoDeLaOleada(cifras.dia_d)}` : ""}
                </span>{" "}
                {diaDOculto ? <MarcaDeOculto /> : null}{" "}
                {!conTrazas ? null : f.origen.tipo === "regla" ? (
                  <TrazaCorta t={{ regla: f.origen.regla, grado: f.origen.grado }} />
                ) : (
                  <span className="font-mono text-[11px] text-muted-foreground">oficial{f.origen.url ? ` · ${f.origen.url}` : ""}</span>
                )}
              </td>
            </tr>
          ))}
          {cifras.luz ? (
            <tr className="border-t border-border align-top">
              <td className="w-40 py-1.5 font-mono text-xs">luz</td>
              <td className="py-1.5">
                amanecer {cifras.luz.amanecer ?? "—"} · puesta {cifras.luz.puesta ?? "—"}
                {cifras.luz.llegada_desde
                  ? ` · llegada ${cifras.luz.llegada_hasta ? fmtEntre(cifras.luz.llegada_desde, cifras.luz.llegada_hasta) : `desde ${cifras.luz.llegada_desde}`}${cifras.luz.llegada_despues_de_la_puesta ? " (de noche)" : ""}`
                  : cifras.luz.llegada_despues_de_la_puesta
                    ? " · llegada de noche"
                    : ""}
                {cifras.luz.diferencia_peninsula_min !== null ? ` · ${fmtDiferencia(cifras.luz.diferencia_peninsula_min)} vs península` : ""}{" "}
                {conTrazas ? <span className="font-mono text-[11px] text-muted-foreground">NOAA · {cifras.luz.zona}</span> : null}
              </td>
            </tr>
          ) : null}
          {cifras.material?.neopreno ? (
            <tr className="border-t border-border align-top">
              <td className="w-40 py-1.5 font-mono text-xs">neopreno</td>
              <td className="py-1.5">
                {TEXTO_DEL_NEOPRENO[cifras.material.neopreno.estado]} · agua {cifras.material.neopreno.agua_c ?? "—"} °C ({cifras.material.neopreno.origen_agua ? ORIGEN_DEL_AGUA[cifras.material.neopreno.origen_agua] : "sin dato"}){" "}
                <span className="font-mono text-[11px] text-muted-foreground">
                  {REGLAS_DE_NEOPRENO[cifras.material.neopreno.reglamento].nombre}
                  {conTrazas && !REGLAS_DE_NEOPRENO[cifras.material.neopreno.reglamento].verificado ? " · sin comprobar en el texto oficial" : ""}
                </span>
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}
