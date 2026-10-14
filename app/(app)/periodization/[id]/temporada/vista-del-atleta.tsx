"use client";

/**
 * vista-del-atleta.tsx — PROVISIONAL: el mapa de temporada del atleta en
 * SOLO LECTURA, con las piezas de pintar que ya existen
 * (`components/periodization/mapa-temporada/`: carreras encima, rejilla y
 * avisos), para ver que la fuente del atleta da lo que el mapa necesita.
 *
 * TODO(mapa-temporada · al juntar): `MapaDeTemporada` (la pantalla con los
 * gestos, el borrador y guardar) está cableada al grupo (sus acciones, su
 * `grupoId`, sus rutas) y se está rehaciendo. Al juntar, se generaliza para
 * recibir sus datos y sus acciones, y esta vista se sustituye por ella con
 * `datos` = `leerMapaDelAtleta` y las acciones de
 * `app/(app)/periodization/temporada-actions.ts`. Este fichero se borra.
 */

import * as React from "react";

import { AvisosDelMapa } from "@/components/periodization/mapa-temporada/avisos-del-mapa";
import { CarrerasEncima } from "@/components/periodization/mapa-temporada/carreras-encima";
import { RejillaDelMapa } from "@/components/periodization/mapa-temporada/rejilla-del-mapa";
import { finDelBorrador, type BorradorDelMapa, type DeporteDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { entradaDelMapaDelAtleta, type MapaDelAtletaLeido } from "@/lib/periodization/mapa-temporada/fuente-del-atleta";
import { calcularMapaTemporada } from "@/lib/periodization/mapa-temporada/mapa-temporada";

type Datos = Extract<MapaDelAtletaLeido, { estado: "ok" }>;

export function VistaDelAtleta({ datos }: { datos: Datos }) {
  const plan = datos.plan;
  const borrador = React.useMemo<BorradorDelMapa | null>(() => (plan ? borradorDesdeGuardado(plan.guardado) : null), [plan]);
  const [seleccion, setSeleccion] = React.useState<{ bloque: number; deporte: DeporteDelMapa | null } | null>(null);
  const [carreraAbierta, setCarreraAbierta] = React.useState<string | null>(null);
  const mapa = React.useMemo(
    () => (borrador ? calcularMapaTemporada(entradaDelMapaDelAtleta({ borrador, atleta: datos.atleta, mezclasPorBanda: datos.mezclasPorBanda })) : null),
    [borrador, datos.atleta, datos.mezclasPorBanda],
  );

  if (!borrador || !mapa || borrador.bloques.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
        Este plan aún no tiene bloques.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <CarrerasEncima
        carreras={datos.carreras}
        inicio={borrador.inicio}
        fin={finDelBorrador(borrador)}
        abierta={carreraAbierta}
        onAbrir={setCarreraAbierta}
        enMapa={mapa.carreras}
        verComoNombre={datos.atleta.nombre}
      />
      <RejillaDelMapa
        borrador={borrador}
        mapa={mapa}
        carreras={datos.carreras}
        seleccion={seleccion}
        onSeleccionar={setSeleccion}
        carreraAbierta={carreraAbierta}
        onAbrirCarrera={setCarreraAbierta}
        huecosPorLunes={null}
      />
      <AvisosDelMapa
        avisos={mapa.avisos}
        onBloque={(i) => setSeleccion({ bloque: i, deporte: null })}
        metodologia={datos.metodologia}
        avisosDeLectura={datos.avisosDeLectura}
      />
    </div>
  );
}
