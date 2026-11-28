/**
 * EL INFORME EN DENSO, para el entrenador (antes la página
 * `/carreras/informes/[id]`): lo mismo que ve la persona, y además lo que no
 * ve: la REGLA y el GRADO de cada cifra y quién redactó cada párrafo (la IA
 * validada, las reglas o el entrenador), y las secciones ocultas tachadas.
 * De los bloques del 28-nov enseña lo que lleva números (día D con la regla o
 * la fuente oficial de cada hora, luz y neopreno).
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
import { fmtHoraDelDiaD, TEXTO_DEL_DIA_D } from "@/lib/preparacion-carrera/dia-d";
import { fmtDia, fmtDuracion, fmtFecha, fmtRango, fmtRangoDeRitmo, fmtReloj, textoDelEvento } from "@/lib/preparacion-carrera/informe";
import { fmtDiferencia } from "@/lib/preparacion-carrera/luz";
import { REGLAS_DE_NEOPRENO, TEXTO_DEL_NEOPRENO } from "@/lib/preparacion-carrera/material";
import type { CifrasDelInforme, FotoDeLaCarrera, RespuestasDelFormulario, SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import type { Traza } from "@/lib/preparacion-carrera/reglas";
import { cn } from "@/lib/utils";

export const GRADO: Record<string, string> = { alta: "alta", moderada: "moderada", baja: "baja", muy_baja: "muy baja", ausente: "sin estudio" };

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
  dato: string;
  valor: string;
  traza: Traza;
  fuente: string;
  accion: AccionDeCifra;
}

/** Las cifras principales del plan, con su traza, de dónde salen y por dónde se cambian. */
export function filasDeCifras(plan: PlanDelInforme, cifras: CifrasDelInforme, respuestas: RespuestasDelFormulario): FilaDeCifra[] {
  const delTiempo = cifras.clima?.origen === "prevision" ? "previsión" : "típico del mes";
  const deLaMarca = respuestas.marca_s ? "marca" : respuestas.tiempo_objetivo_min ? "objetivo" : "—";
  return [
    { clave: "duracion", dato: "Duración", valor: plan.duracion.min ? fmtDuracion(plan.duracion.min * 60) : "—", traza: plan.duracion, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "tiempo_objetivo_min" } },
    { clave: "hidratos", dato: "Hidratos", valor: plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : plan.hidratos.tipo, traza: plan.hidratos, fuente: "consenso", accion: { tipo: "respuesta", clave: "hidratos_entreno_g_h" } },
    { clave: "bebida", dato: "Bebida", valor: plan.bebida.banda ?? plan.bebida.motivo ?? "—", traza: plan.bebida, fuente: delTiempo, accion: null },
    { clave: "sodio", dato: "Sodio", valor: plan.sodio.banda ?? plan.sodio.motivo ?? "—", traza: plan.sodio, fuente: delTiempo, accion: null },
    { clave: "ritmo", dato: "Ritmo", valor: plan.ritmo.tramos[0] ? fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km) : (plan.ritmo.motivo ?? "—"), traza: plan.ritmo, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "marca_s" } },
    { clave: "tiempo", dato: "Tiempo final", valor: plan.ritmo.tiempo_s ? `${fmtReloj(plan.ritmo.tiempo_s.rapido)}–${fmtReloj(plan.ritmo.tiempo_s.lento)}` : "—", traza: plan.ritmo, fuente: deLaMarca, accion: { tipo: "respuesta", clave: "tiempo_objetivo_min" } },
    { clave: "bici", dato: "Bici", valor: plan.bici.aplica ? (plan.bici.pct_ftp ? fmtRango(plan.bici.pct_ftp, "% FTP") : "sin fijar") : "—", traza: plan.bici, fuente: "—", accion: null },
    { clave: "afinamiento", dato: "Afinamiento", valor: plan.afinamiento.dias ? fmtRango(plan.afinamiento.dias, "días") : "—", traza: plan.afinamiento, fuente: "—", accion: null },
  ];
}

const ORIGEN: Record<string, string> = { ia: "IA", reglas: "reglas", entrenador: "entrenador" };

export function InformeDenso({
  carrera,
  cifras,
  secciones,
  conCifras = true,
  pieDeSeccion,
  cabeceraDeSeccion,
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
}) {
  const plan = cifras.plan as PlanDelInforme | undefined;
  if (!plan) return <p className="text-sm text-muted-foreground">Sin cifras.</p>;
  return (
    <div className="flex flex-col gap-5">
      {conCifras ? (
        <section aria-label="Cifras" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {filasDeCifras(plan, cifras, {}).map((f) => (
            <div key={f.clave} className="rounded-lg border border-border px-3 py-2">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{f.dato}</p>
              <p className="text-base font-semibold tabular-nums text-foreground">{f.valor}</p>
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
              {cabeceraDeSeccion ? <div className="ml-auto flex items-center gap-1">{cabeceraDeSeccion(s)}</div> : null}
            </div>
            <p className="whitespace-pre-line text-foreground">{s.texto}</p>
            {pieDeSeccion ? pieDeSeccion(s) : null}
          </div>
        ))}
      </section>

      <CalendarioDelPlan plan={plan} carrera={carrera} conTrazas />

      <DiaDeLaCarrera cifras={cifras} conTrazas />

      <p className="text-xs text-muted-foreground">Avisos: {cifras.avisos.join(", ") || "ninguno"}</p>
    </div>
  );
}

/** El calendario de los días previos (`plan.calendario`); con o sin la regla y el grado de cada evento. */
export function CalendarioDelPlan({ plan, carrera, conTrazas = false }: { plan: PlanDelInforme; carrera: FotoDeLaCarrera; conTrazas?: boolean }) {
  if (plan.calendario.length === 0) return null;
  return (
    <section aria-labelledby={`cal-${conTrazas ? "d" : "p"}`} className="flex flex-col gap-2">
      <h2 id={`cal-${conTrazas ? "d" : "p"}`} className="text-lg font-semibold">Días previos</h2>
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

/** El día de la carrera: las horas del día D (regla u oficial), la luz y el neopreno. */
export function DiaDeLaCarrera({ cifras, conTrazas = false }: { cifras: CifrasDelInforme; conTrazas?: boolean }) {
  if (!cifras.dia_d && !cifras.luz && !cifras.material?.neopreno) return null;
  return (
    <section aria-labelledby={`dia-d-${conTrazas ? "d" : "p"}`} className="flex flex-col gap-2">
      <h2 id={`dia-d-${conTrazas ? "d" : "p"}`} className="text-lg font-semibold">Día de la carrera</h2>
      <table className="w-full text-sm">
        <tbody>
          {(cifras.dia_d?.filas ?? []).map((f) => (
            <tr key={f.clave} className="border-t border-border align-top">
              <td className="w-40 py-1.5 font-mono text-xs">{fmtHoraDelDiaD(f)}</td>
              <td className="py-1.5">
                {TEXTO_DEL_DIA_D[f.clave]}{" "}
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
                  ? ` · llegada ${cifras.luz.llegada_hasta ? `${cifras.luz.llegada_desde}–${cifras.luz.llegada_hasta}` : `desde ${cifras.luz.llegada_desde}`}${cifras.luz.llegada_despues_de_la_puesta ? " (de noche)" : ""}`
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
                {TEXTO_DEL_NEOPRENO[cifras.material.neopreno.estado]} · agua {cifras.material.neopreno.agua_c ?? "—"} °C ({cifras.material.neopreno.origen_agua ?? "sin dato"}){" "}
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
