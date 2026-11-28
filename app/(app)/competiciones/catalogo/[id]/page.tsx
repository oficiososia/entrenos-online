import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { requireCoachPage } from "@/lib/auth";
import { leerEntradaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import { TRAMOS } from "@/lib/preparacion-carrera/modelo";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/catalogo/[id]` — LA FICHA de una carrera del catálogo común,
 * en denso: lo que publica la organización (recorrido por tramo,
 * avituallamientos, cortes, normativa, clima típico) y la URL de cada dato.
 * Los datos de la carrera se corrigen aquí (en el catálogo), nunca en un
 * informe (MOTOR-UNICO.md §3.3). Desde aquí se lanza un informe.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRAMO: Record<string, string> = { natacion: "Natación", bici: "Bici", carrera: "Carrera" };

function Fila({ k, v }: { k: string; v: React.ReactNode }) {
  if (v === null || v === undefined || v === "") return null;
  return (
    <tr className="border-t border-border align-top">
      <th scope="row" className="w-48 py-1.5 pr-3 text-left font-normal text-muted-foreground">{k}</th>
      <td className="py-1.5">{v}</td>
    </tr>
  );
}

function Enlace({ url }: { url: string | null | undefined }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center break-all underline underline-offset-2">
      {url.replace(/^https?:\/\//, "").slice(0, 60)} ↗
    </a>
  );
}

export default async function FichaDelCatalogoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const r = await leerEntradaDelCatalogo(await createClient(), id);
  if (r.ok && !r.datos) notFound();
  const c = r.ok ? r.datos : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6">
      <Link href="/competiciones/catalogo" className="inline-flex min-h-11 items-center self-start text-sm text-muted-foreground hover:text-foreground foco">
        ‹ Catálogo
      </Link>
      {!c ? (
        <p role="alert" className="text-sm text-muted-foreground">
          No se pudo leer la ficha.
        </p>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-[26px] font-bold tracking-[-0.02em] text-foreground">{c.nombre}</h1>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?para=atleta&catalogo=${c.id}`} />}>
                + Atleta
              </Button>
              <Button variant="outline" size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?para=externo&catalogo=${c.id}`} />}>
                + Externo
              </Button>
              <Button variant="outline" size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?para=guia&catalogo=${c.id}`} />}>
                + Guía
              </Button>
            </div>
          </header>

          <table className="w-full text-sm">
            <tbody>
              <Fila k="Fecha" v={c.fecha ? `${fmtFecha(c.fecha)} · ${c.fecha_estado.replace(/_/g, " ")}` : c.fecha_estado.replace(/_/g, " ")} />
              <Fila k="Salida" v={c.hora_salida} />
              <Fila k="Sede" v={[c.ciudad, c.provincia, c.pais].filter(Boolean).join(" · ")} />
              <Fila k="Organiza" v={c.organizador} />
              <Fila k="Deporte · distancia" v={[c.deporte, c.distancia_oficial ?? c.distancia].filter(Boolean).join(" · ")} />
              <Fila k="Participantes" v={c.participantes_aprox?.toLocaleString("es-ES")} />
              <Fila k="Inscripción" v={c.inscripcion_estado} />
              <Fila k="Sello" v={c.sello} />
              <Fila k="Web" v={<Enlace url={c.web_oficial} />} />
              <Fila k="Guía del atleta" v={<Enlace url={c.guia_atleta_url} />} />
              <Fila k="Verificada" v={c.verificado_at ? fmtFecha(c.verificado_at.slice(0, 10)) : null} />
            </tbody>
          </table>

          <section aria-labelledby="recorrido" className="flex flex-col gap-2">
            <h2 id="recorrido" className="text-lg font-semibold">Recorrido</h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Tramo</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Distancia</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Desnivel +</th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">Perfil</th>
                  <th scope="col" className="py-1.5 font-medium">Vueltas</th>
                </tr>
              </thead>
              <tbody>
                {TRAMOS.filter((t) => c.recorrido[t]).map((t) => {
                  const x = c.recorrido[t]!;
                  return (
                    <tr key={t} className="border-t border-border">
                      <td className="py-1.5 pr-3">{TRAMO[t]}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{x.distancia_m ? `${(x.distancia_m / 1000).toLocaleString("es-ES")} km` : "—"}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{x.desnivel_positivo_m ? `${x.desnivel_positivo_m} m` : "—"}</td>
                      <td className="py-1.5 pr-3">{x.perfil ?? x.agua ?? "—"}</td>
                      <td className="py-1.5">{x.vueltas ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          {c.avituallamientos?.puntos.length ? (
            <section aria-labelledby="avit" className="flex flex-col gap-2">
              <h2 id="avit" className="text-lg font-semibold">Avituallamientos</h2>
              <table className="w-full text-sm">
                <tbody>
                  {c.avituallamientos.puntos.map((p, i) => (
                    <tr key={i} className="border-t border-border align-top">
                      <td className="w-28 py-1.5 pr-3">{p.tramo ? TRAMO[p.tramo] : "—"}</td>
                      <td className="w-56 py-1.5 pr-3">{p.km}</td>
                      <td className="py-1.5">{p.da.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          <table className="w-full text-sm">
            <tbody>
              <Fila k="Cortes" v={c.cortes?.resumen} />
              <Fila k="Normativa" v={c.normativa_resumen ?? <Enlace url={c.normativa_url} />} />
              <Fila
                k="Clima típico"
                v={
                  c.clima_tipico
                    ? [
                        c.clima_tipico.mes,
                        c.clima_tipico.aire_min_c !== null && c.clima_tipico.aire_max_c !== null ? `${c.clima_tipico.aire_min_c}–${c.clima_tipico.aire_max_c} °C` : null,
                        c.clima_tipico.agua_c !== null ? `agua ${c.clima_tipico.agua_c} °C` : null,
                        c.clima_tipico.humedad_pct !== null ? `${c.clima_tipico.humedad_pct} % humedad` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : null
                }
              />
            </tbody>
          </table>

          {Object.keys(c.fuentes).length > 0 ? (
            <section aria-labelledby="fuentes" className="flex flex-col gap-2">
              <h2 id="fuentes" className="text-lg font-semibold">Fuentes</h2>
              <table className="w-full text-sm">
                <tbody>
                  {Object.entries(c.fuentes).map(([k, url]) => (
                    <tr key={k} className="border-t border-border">
                      <td className="w-56 py-1 pr-3 font-mono text-xs text-muted-foreground">{k}</td>
                      <td className="py-1">
                        <Enlace url={url} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
