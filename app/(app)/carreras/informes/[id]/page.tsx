import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { requireCoachPage } from "@/lib/auth";
import { leerInformeDeMiAtleta } from "@/lib/preparacion-carrera/del-entrenador-queries";
import { fmtDia, fmtDuracion, fmtFecha, fmtRango, fmtRangoDeRitmo, fmtReloj, textoDelEvento } from "@/lib/preparacion-carrera/informe";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import type { Traza } from "@/lib/preparacion-carrera/reglas";
import { createClient } from "@/lib/supabase/server";

/**
 * `/carreras/informes/<id>` — EL INFORME DE UN ATLETA SUYO, SOLO LECTURA. Lo
 * mismo que ve el atleta en Nexo, en denso, y además lo que el atleta no ve:
 * la REGLA y el GRADO de evidencia de cada cifra y si cada párrafo lo
 * redactó la IA o las reglas (para revisar una muestra, CHECKLIST H-09).
 * La RLS solo deja los de sus atletas; uno ajeno, 404.
 */

const GRADO: Record<string, string> = { alta: "alta", moderada: "moderada", baja: "baja", muy_baja: "muy baja", ausente: "sin estudio" };

function T({ t }: { t: Traza }) {
  return (
    <span className="ml-1 font-mono text-[11px] text-muted-foreground">
      {t.regla} · {GRADO[t.grado]}
      {t.propuesta ? " · propuesta" : ""}
      {t.extrapolado ? " · extrapolado" : ""}
    </span>
  );
}

export default async function InformeDeMiAtletaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await leerInformeDeMiAtleta(await createClient(), id);
  const i = r.ok ? r.datos[0] : null;
  if (r.ok && !i) notFound();
  const plan = i?.cifras?.plan as PlanDelInforme | undefined;
  const carrera = i?.entradas.carrera;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6">
      <Link href="/carreras" className="text-sm text-muted-foreground hover:text-foreground foco">
        ‹ Carreras
      </Link>
      {!i || !plan || !carrera ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {!r.ok ? "No se pudo leer el informe." : i?.estado === "pendiente" ? "Este informe aún se está preparando." : "Este informe no tiene cifras."}
        </p>
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <h1 className="text-[26px] font-bold tracking-[-0.02em] text-foreground">{carrera.nombre}</h1>
            <p className="text-sm text-muted-foreground">
              {fmtFecha(carrera.fecha)} · {carrera.ciudad ?? ""} · versión {i.version} · {i.clima_origen === "prevision" ? "con la previsión" : "con el tiempo típico"}
              {i.modelo ? ` · ${i.modelo}` : ""}
              {i.reglas_version ? ` · ${i.reglas_version}` : ""}
            </p>
          </header>

          <section aria-label="Cifras" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Duración", plan.duracion.min ? fmtDuracion(plan.duracion.min * 60) : "—", plan.duracion],
              ["Hidratos", plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : plan.hidratos.tipo, plan.hidratos],
              ["Bebida", plan.bebida.banda ?? plan.bebida.motivo ?? "—", plan.bebida],
              ["Sodio", plan.sodio.banda ?? plan.sodio.motivo ?? "—", plan.sodio],
              ["Ritmo", plan.ritmo.tramos[0] ? fmtRangoDeRitmo(plan.ritmo.tramos[0].s_km) : plan.ritmo.motivo ?? "—", plan.ritmo],
              ["Tiempo final", plan.ritmo.tiempo_s ? `${fmtReloj(plan.ritmo.tiempo_s.rapido)}–${fmtReloj(plan.ritmo.tiempo_s.lento)}` : "—", plan.ritmo],
              ["Bici", plan.bici.aplica ? (plan.bici.pct_ftp ? fmtRango(plan.bici.pct_ftp, "% FTP") : "sin fijar") : "—", plan.bici],
              ["Afinamiento", plan.afinamiento.dias ? fmtRango(plan.afinamiento.dias, "días") : "—", plan.afinamiento],
            ].map(([k, v, t]) => (
              <div key={k as string} className="rounded-lg border border-border px-3 py-2">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{k as string}</p>
                <p className="text-base font-semibold tabular-nums text-foreground">{v as string}</p>
                <T t={t as Traza} />
              </div>
            ))}
          </section>

          <section aria-labelledby="prosa" className="flex flex-col gap-2">
            <h2 id="prosa" className="text-lg font-semibold">Texto del informe</h2>
            {(i.secciones ?? []).map((s) => (
              <div key={s.clave} className="rounded-lg border border-border px-3 py-2 text-sm">
                <p className="mb-1 flex items-center gap-2 font-medium">
                  {s.titulo} <Badge variant={s.origen === "ia" ? "secondary" : "outline"}>{s.origen === "ia" ? "IA validada" : "reglas"}</Badge>
                </p>
                <p className="text-foreground">{s.texto}</p>
              </div>
            ))}
          </section>

          <section aria-labelledby="cal" className="flex flex-col gap-2">
            <h2 id="cal" className="text-lg font-semibold">Días previos</h2>
            <table className="w-full text-sm">
              <tbody>
                {plan.calendario.map((d) => (
                  <tr key={d.dia} className="border-t border-border align-top">
                    <td className="w-14 py-1.5 font-mono text-xs tabular-nums">{fmtDia(d.dia)}</td>
                    <td className="w-28 py-1.5 text-xs text-muted-foreground">{fmtFecha(d.fecha, false, false)}</td>
                    <td className="py-1.5">
                      {d.eventos.map((e) => (
                        <p key={e.clave}>
                          {textoDelEvento(e.clave, plan, carrera)}
                          <T t={e} />
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <p className="text-xs text-muted-foreground">
            Avisos: {i.cifras?.avisos.join(", ") || "ninguno"}. Coste de la IA: {i.coste_usd !== null && i.coste_usd !== undefined ? `${i.coste_usd} USD` : "sin IA"}.
          </p>
        </>
      )}
    </div>
  );
}
