import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { requireCoachPage } from "@/lib/auth";
import { leerSegmentoConSusAtletas } from "@/lib/segmentos/del-entrenador-queries";
import { atletasDelSegmento } from "@/lib/segmentos/por-atleta";
import { diaEnMadrid, medidasDelSegmento } from "@/lib/segmentos/resumen";
import { AccionesDelSegmento } from "@/components/segmentos/acciones-del-segmento";
import { MapaDelSegmento } from "@/components/segmentos/mapa-del-segmento";
import { PerfilDelSegmento } from "@/components/segmentos/perfil-del-segmento";
import { TablaPorAtleta } from "@/components/segmentos/tabla-por-atleta";
import { Button } from "@/components/ui/button";
import { TouchLabel, BOTON_ICONO_CON_ETIQUETA_TACTIL } from "@/components/ui/touch-label";

export const metadata = { title: "Segmento" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEPORTE = { bici: "Bici", carrera: "Carrera" } as const;

/**
 * `/athletes/segmentos/[id]` — LA FICHA DE UN SEGMENTO: su mapa, su perfil y
 * la tabla «Tiempos» con cada paso de TODOS tus atletas (`TablaPorAtleta`:
 * atleta, fecha, tiempo, lo que le saca su mejor, W, W/kg, FC, VAM; se filtra
 * por atleta, y `?atleta=<id>` la abre ya filtrada).
 *
 * Vale para dos dueños: uno TUYO (con su ⋯: cambiar el nombre, buscar otra
 * vez, archivar, borrar) y el de uno de tus ATLETAS (lo creó él en su app: lo
 * ves con sus tiempos y no lo cambias).
 *
 * SOLO LEE. La búsqueda en las salidas ya guardadas solo se relanza si lo
 * pides en el ⋯ o con «Seguir buscando». En la URL, solo ids.
 */
export default async function SegmentoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const coach = await requireCoachPage();
  const [{ id }, raw] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const atleta = Array.isArray(raw.atleta) ? raw.atleta[0] : raw.atleta;
  const lectura = await leerSegmentoConSusAtletas(coach.id, id);
  if (lectura.estado === "ok" && !lectura.datos) notFound();
  const anoActual = Number(diaEnMadrid(new Date().toISOString()).slice(0, 4));
  // Uno de un atleta se abre desde su ficha: se vuelve a ella.
  const datos = lectura.estado === "ok" ? lectura.datos : null;
  const volver =
    datos && !datos.esMio && datos.segmento.athleteId
      ? { href: `/athletes/${datos.segmento.athleteId}/segmentos`, texto: datos.deAtleta ?? "Atleta" }
      : { href: "/athletes/segmentos", texto: "Segmentos" };

  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            variant="ghost"
            size="icon-sm"
            render={<Link href={volver.href} />}
            aria-label={`Volver a ${volver.texto}`}
            title={`Volver a ${volver.texto}`}
            className={`-ml-1.5 shrink-0 ${BOTON_ICONO_CON_ETIQUETA_TACTIL}`}
          >
            <ArrowLeft aria-hidden="true" />
            <TouchLabel>{volver.texto}</TouchLabel>
          </Button>
          {datos && (
            <div className="flex min-w-0 flex-col">
              <h1 className="truncate text-2xl leading-tight font-bold tracking-[-0.02em] text-foreground">{datos.segmento.nombre}</h1>
              <p className="truncate text-sm text-muted-foreground">
                <span className="font-mono tabular-nums">{medidasDelSegmento(datos.segmento)}</span> · {DEPORTE[datos.segmento.deporte]}
                {!datos.esMio && ` · De ${datos.deAtleta ?? "un atleta"}`}
                {datos.segmento.archivadoAt && " · Archivado"}
              </p>
            </div>
          )}
        </div>
        {datos?.esMio && (
          <AccionesDelSegmento id={datos.segmento.id} nombre={datos.segmento.nombre} buscado={datos.segmento.buscadoAt != null} archivado={datos.segmento.archivadoAt != null} />
        )}
      </div>

      {!datos ? (
        <p role="alert" className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground">
          {lectura.estado === "sin-tabla" ? "Aún no se pueden guardar segmentos." : "No se ha podido leer el segmento. Recarga la página para reintentar."}
        </p>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            <MapaDelSegmento puntos={datos.segmento.puntos} deporte={datos.segmento.deporte} nombre={datos.segmento.nombre} className="h-64 sm:h-80 xl:h-[26rem]" />
            <PerfilDelSegmento segmento={datos.segmento} />
          </div>
          <section className="flex min-w-0 flex-col gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Tiempos · {datos.filas.length}
              {datos.esMio && datos.filas.length > 0 && <span className="font-normal text-muted-foreground"> · {atletasDelSegmento(datos.filas).length} atletas</span>}
            </h2>
            {datos.filas.length === 0 ? (
              <p className="rounded-md border border-border px-3 py-6 text-center text-sm text-muted-foreground">
                {datos.segmento.buscadoAt ? "Ninguna salida guardada pasa por aquí." : "Aún sin tiempos."}
              </p>
            ) : (
              <TablaPorAtleta filas={datos.filas} deporte={datos.segmento.deporte} anoActual={anoActual} atletaInicial={atleta ?? null} sinAtleta={!datos.esMio} />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
