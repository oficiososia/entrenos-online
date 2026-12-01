"use client";

/**
 * «MI HOTEL» EN LA REVISIÓN (`respuestas.hotel`, lib/preparacion-carrera/hotel/),
 * INTERACTIVO (1-dic, la misma búsqueda que el formulario público de Nexo):
 *   1. el entrenador escribe el nombre o la calle y pulsa «Buscar» (o Intro): el
 *      servidor pregunta a Nominatim cerca de la carrera (`buscarCandidatosDelHotelAction`,
 *      1 por segundo; nunca mientras escribe: su política prohíbe autocompletar) y
 *      vuelven hasta cinco sitios con la distancia a la salida. Un punto o un enlace
 *      de un mapa pegado se lee aquí, sin preguntar a nadie;
 *   2. toca uno: la lista y lo escrito se olvidan;
 *   3. lo confirma y lo ajusta en el mapa PROPIO de la carrera (`MapaDelHotel`, el
 *      mismo componente que Nexo; sin teselas de terceros);
 *   4. «Poner y regenerar»: va SOLO el punto redondeado (`cambiarHotelAction` con
 *      «lat, lon», que no busca nada) y se genera otra versión con los trayectos a pie
 *      y los supermercados.
 * «Quitar» retira el que puso el entrenador (el de la petición no).
 *
 * Lo pinta `revision.tsx`, bajo «Respuestas de esta versión», si la versión es editable.
 */
import * as React from "react";
import { toast } from "sonner";

import { buscarCandidatosDelHotelAction, cambiarHotelAction, mapaDelHotelAction, quitarHotelAction } from "@/app/(app)/competiciones/actions";
import { MapaDelHotel } from "@/components/preparacion-carrera/mapa-del-hotel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { distanciaDesde, textoDeLaDistancia, type CandidatoDelHotel, type PuntoDeReferencia } from "@/lib/preparacion-carrera/hotel/candidatos";
import { leerPuntoEscrito, mismoPunto, textoDelHotel, urlDelHotel, type HotelDeLaRespuesta } from "@/lib/preparacion-carrera/hotel/respuesta";
import type { PlanoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";

export function EditorDelHotel({
  informeId,
  n,
  actual,
  delEntrenador,
  onGenerada,
}: {
  informeId: string;
  n: number;
  actual: HotelDeLaRespuesta | null | undefined;
  /** ¿Lo puso el entrenador (una enmienda vigente)? Solo entonces se puede quitar aquí. */
  delEntrenador: boolean;
  onGenerada: (n: number) => void;
}) {
  const [texto, setTexto] = React.useState("");
  const [candidatos, setCandidatos] = React.useState<CandidatoDelHotel[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [punto, setPunto] = React.useState<HotelDeLaRespuesta | null>(null);
  const [eleccion, setEleccion] = React.useState(0);
  const [mapa, setMapa] = React.useState<{ planos: PlanoParaPintar[]; referencia: PuntoDeReferencia | null } | null>(null);
  const [buscando, empezarBusqueda] = React.useTransition();
  const [pendiente, startTransition] = React.useTransition();

  const elegir = (p: HotelDeLaRespuesta) => {
    setPunto(p);
    setEleccion((x) => x + 1);
    setCandidatos(null);
    setTexto("");
    setError(null);
    if (mapa === null) {
      setMapa({ planos: [], referencia: null });
      mapaDelHotelAction(informeId)
        .then((r) => setMapa(r.ok ? r.datos : { planos: [], referencia: null }))
        .catch(() => setMapa({ planos: [], referencia: null }));
    }
  };

  const buscar = () => {
    const t = texto.replace(/\s+/g, " ").trim();
    setError(null);
    const pegado = leerPuntoEscrito(t);
    if (pegado) return elegir(pegado);
    if (t.length < 3) return setError("Escribe el nombre del alojamiento o la calle y el número (sin piso).");
    empezarBusqueda(async () => {
      const r = await buscarCandidatosDelHotelAction(informeId, t);
      if (!r.ok) {
        setCandidatos(null);
        setError(r.error);
        return;
      }
      setCandidatos(r.datos);
    });
  };

  const tras = (r: Awaited<ReturnType<typeof cambiarHotelAction>>) => {
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    setPunto(null);
    if (r.datos.aviso) toast.warning(r.datos.aviso);
    onGenerada(r.datos.n);
  };

  const ocupado = pendiente || buscando;
  const igualQueElActual = !!punto && mismoPunto(punto, actual);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-muted-foreground">
        <label htmlFor="hotel-del-atleta">Hotel</label>
        {actual ? (
          <a href={urlDelHotel(actual)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center tabular-nums text-foreground underline underline-offset-2">
            {textoDelHotel(actual)} ↗
          </a>
        ) : (
          <span className="text-foreground">—</span>
        )}
        {actual && !punto ? (
          <Button type="button" variant="ghost" size="lg" className="min-h-11" disabled={ocupado} onClick={() => elegir(actual)}>
            Ajustar en el mapa
          </Button>
        ) : null}
        {actual && delEntrenador ? (
          <Button type="button" variant="ghost" size="lg" className="min-h-11" disabled={ocupado} onClick={() => startTransition(async () => tras(await quitarHotelAction(informeId)))}>
            Quitar
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Lo escrito no sale de aquí salvo al pulsar «Buscar», y no se guarda. */}
        <Input
          id="hotel-del-atleta"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              buscar();
            }
          }}
          onPaste={(e) => {
            const p = leerPuntoEscrito(e.clipboardData.getData("text"));
            if (p) {
              e.preventDefault();
              elegir(p);
            }
          }}
          placeholder="Nombre, calle y número (sin piso) o enlace del mapa"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={500}
          disabled={ocupado}
          className="h-11 min-w-0 flex-1 basis-56"
        />
        <Button type="button" variant="outline" size="lg" className="min-h-11" disabled={ocupado} onClick={buscar}>
          {buscando ? "Buscando…" : "Buscar"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Se busca en OpenStreetMap desde nuestro servidor, sin nada del atleta; lo escrito no se guarda: solo el punto (~100 m).</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {candidatos ? (
        <ul className="flex flex-col gap-1.5" aria-label="Sitios encontrados">
          {candidatos.map((c) => (
            <li key={`${c.nombre}-${c.punto.lat}-${c.punto.lon}`}>
              <button
                type="button"
                onClick={() => elegir(c.punto)}
                className="flex min-h-11 w-full flex-col items-start rounded-md border border-border bg-background px-3 py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="font-medium text-foreground">{c.nombre}</span>
                {c.distancia_m !== null ? <span className="text-xs text-muted-foreground">{textoDeLaDistancia(c.distancia_m)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {punto ? (
        <div className="flex max-w-xl flex-col gap-2">
          {mapa && mapa.planos.length > 0 ? (
            <MapaDelHotel key={eleccion} planos={mapa.planos} punto={punto} onCambiar={setPunto} referencia={mapa.referencia} />
          ) : (
            <p className="text-sm" role="status">
              Punto: <span className="tabular-nums">{textoDelHotel(punto)}</span>
              {mapa?.referencia ? `, ${textoDeLaDistancia(distanciaDesde(mapa.referencia, punto) ?? 0, mapa.referencia.de)}` : ""}.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="lg" className="min-h-11" disabled={ocupado || igualQueElActual} onClick={() => startTransition(async () => tras(await cambiarHotelAction(informeId, n, `${punto.lat}, ${punto.lon}`)))}>
              {pendiente ? "Generando…" : actual ? "Cambiar y regenerar" : "Poner y regenerar"}
            </Button>
            <Button type="button" variant="ghost" size="lg" className="min-h-11" disabled={pendiente} onClick={() => setPunto(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
