import Link from "next/link";
import { CabeceraDeMarca, IslaDeAcciones } from "@/components/layout/cabecera-de-marca";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { requireCoachPage } from "@/lib/auth";
import { leerEntradaDelCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import {
  ESTADO_DE_LA_FECHA,
  NOMBRE_DEL_TRAMO,
  fechaCorta,
  filasDeLaLogistica,
  filasDelRecorrido,
  nombreDeLaFuente,
  nombreDelDeporte,
} from "@/lib/preparacion-carrera/ficha-del-catalogo";
import { fmtFecha } from "@/lib/preparacion-carrera/informe";
import { TABLAS_PREPARAR } from "@/lib/preparacion-carrera/modelo";
import { createClient } from "@/lib/supabase/server";

/**
 * `/competiciones/catalogo/[id]` — LA FICHA de una carrera del catálogo común,
 * en denso: lo que publica la organización (recorrido por tramo, logística,
 * avituallamientos, cortes, normativa, clima típico) y la URL de cada dato,
 * con su edición y las otras ediciones de la misma carrera. Sin filas vacías
 * ni claves del código (`lib/preparacion-carrera/ficha-del-catalogo.ts`).
 * Los datos de la carrera se corrigen aquí (en el catálogo), nunca en un
 * informe (MOTOR-UNICO.md §3.3). Desde aquí se lanza un informe.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Fila({ k, v }: { k: string; v: React.ReactNode }) {
  if (v === null || v === undefined || v === "") return null;
  return (
    <tr className="border-t border-border align-top">
      <th scope="row" className="w-48 py-1.5 pr-3 text-left font-normal text-muted-foreground">{k}</th>
      <td className="py-1.5">{v}</td>
    </tr>
  );
}

function Enlace({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center break-all underline underline-offset-2">
      {url.replace(/^https?:\/\//, "").slice(0, 60)} ↗
    </a>
  );
}

/** Un enlace, o null (y así su fila no se pinta). */
const enlace = (url: string | null | undefined): React.ReactNode => (url ? <Enlace url={url} /> : null);

export default async function FichaDelCatalogoPage({ params }: { params: Promise<{ id: string }> }) {
  await requireCoachPage();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const r = await leerEntradaDelCatalogo(supabase, id);
  if (r.ok && !r.datos) notFound();
  const c = r.ok ? r.datos : null;
  // Las otras ediciones de la misma carrera (misma clave): Valencia 2026 y 2027 son dos fichas.
  const otras = c
    ? (((await supabase.from(TABLAS_PREPARAR.catalogo).select("id, edicion, fecha").eq("clave", c.clave).neq("id", c.id).order("edicion")).data ?? []) as Array<{
        id: string;
        edicion: number;
        fecha: string | null;
      }>)
    : [];
  const recorrido = c ? filasDelRecorrido(c) : [];
  const logistica = c ? filasDeLaLogistica(c.logistica) : [];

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
          <CabeceraDeMarca
            comoH1
            compacta
            titulo={
              <>
                {c.nombre} <span className="tabular-nums text-[var(--marca-avance-claro)]">{c.edicion}</span>
              </>
            }
            acciones={
              <IslaDeAcciones>
              <Button size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?para=atleta&catalogo=${c.id}`} />}>
                + Atleta
              </Button>
              <Button variant="outline" size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?para=externo&catalogo=${c.id}`} />}>
                + Externo
              </Button>
              <Button variant="outline" size="lg" className="min-h-11" render={<Link href={`/competiciones/nuevo?para=guia&catalogo=${c.id}`} />}>
                + Guía
              </Button>
              </IslaDeAcciones>
            }
          />

          <table className="w-full text-sm">
            <tbody>
              <Fila k="Fecha" v={c.fecha ? `${fmtFecha(c.fecha)} · ${ESTADO_DE_LA_FECHA[c.fecha_estado]}` : ESTADO_DE_LA_FECHA[c.fecha_estado]} />
              <Fila
                k="Otras ediciones"
                v={
                  otras.length ? (
                    <span className="flex flex-wrap gap-x-4">
                      {otras.map((o) => (
                        <Link key={o.id} href={`/competiciones/catalogo/${o.id}`} className="inline-flex min-h-11 items-center tabular-nums underline underline-offset-2 foco">
                          {o.edicion} · {fechaCorta(o.fecha)}
                        </Link>
                      ))}
                    </span>
                  ) : null
                }
              />
              <Fila k="Salida" v={c.hora_salida} />
              <Fila k="Sede" v={[c.ciudad, c.provincia, c.pais].filter(Boolean).join(" · ")} />
              <Fila k="Organiza" v={c.organizador} />
              <Fila k="Deporte · distancia" v={[nombreDelDeporte(c.deporte), c.distancia_oficial].filter(Boolean).join(" · ")} />
              <Fila k="Participantes" v={c.participantes_aprox?.toLocaleString("es-ES")} />
              <Fila k="Inscripción" v={c.inscripcion_estado} />
              <Fila k="Sello" v={c.sello} />
              <Fila k="Web" v={enlace(c.web_oficial)} />
              <Fila k="Guía del atleta" v={enlace(c.guia_atleta_url)} />
              <Fila k="Verificada" v={c.verificado_at ? fmtFecha(c.verificado_at.slice(0, 10)) : null} />
            </tbody>
          </table>

          {recorrido.length ? (
            <section aria-labelledby="recorrido" className="flex flex-col gap-2">
              <h2 id="recorrido" className="text-lg font-semibold">Recorrido</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Tramo</th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Distancia</th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Desnivel +</th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Perfil</th>
                    <th scope="col" className="py-1.5 pr-3 font-medium">Circuito</th>
                    <th scope="col" className="py-1.5 font-medium">Vueltas</th>
                  </tr>
                </thead>
                <tbody>
                  {recorrido.map((x) => (
                    <tr key={x.tramo} className="border-t border-border">
                      <td className="py-1.5 pr-3">{x.nombre}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{x.distancia ?? "—"}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{x.desnivel ?? "—"}</td>
                      <td className="py-1.5 pr-3">{x.perfil ?? "—"}</td>
                      <td className="py-1.5 pr-3">{x.circuito ?? "—"}</td>
                      <td className="py-1.5">{x.vueltas ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          {logistica.length ? (
            <section aria-labelledby="logistica" className="flex flex-col gap-2">
              <h2 id="logistica" className="text-lg font-semibold">Logística</h2>
              <table className="w-full text-sm">
                <tbody>
                  {logistica.map((l) => (
                    <tr key={l.clave} className="border-t border-border align-top">
                      <th scope="row" className="w-48 py-1.5 pr-3 text-left font-normal text-muted-foreground">{l.nombre}</th>
                      <td className="py-1.5 pr-3">{l.valor || "—"}</td>
                      <td className="py-1.5">{enlace(l.url)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          {c.avituallamientos?.puntos.length ? (
            <section aria-labelledby="avit" className="flex flex-col gap-2">
              <h2 id="avit" className="text-lg font-semibold">Avituallamientos</h2>
              <table className="w-full text-sm">
                <tbody>
                  {c.avituallamientos.puntos.map((p, i) => (
                    <tr key={i} className="border-t border-border align-top">
                      <td className="w-28 py-1.5 pr-3">{p.tramo ? NOMBRE_DEL_TRAMO[p.tramo] : "—"}</td>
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
              <Fila k="Normativa" v={c.normativa_resumen ?? enlace(c.normativa_url)} />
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
                  {Object.entries(c.fuentes)
                    .filter(([, url]) => !!url)
                    .map(([k, url]) => (
                      <tr key={k} className="border-t border-border">
                        <td className="w-72 py-1 pr-3 text-muted-foreground">{nombreDeLaFuente(k)}</td>
                        <td className="py-1">{enlace(url)}</td>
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
