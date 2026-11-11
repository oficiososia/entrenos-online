"use client";

/**
 * editor-de-cita.tsx — el formulario de un HORARIO fijo o una QUEDADA del
 * grupo (crear o cambiar). Al guardar, la base publica el aviso en el chat y
 * la action manda el push (`guardarCitaAction`). El lugar es texto libre; si
 * es al aire libre, se elige su MUNICIPIO (geocoding de Open-Meteo,
 * `buscarMunicipioAction`) para que el cron mire el tiempo a esa hora
 * (coordenadas redondeadas a ~1 km, nunca la dirección exacta).
 */

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { buscarMunicipioAction } from "@/app/(app)/mensajes/grupo-chat-actions";
import { DEPORTES_DE_CITA, type Cita, type DeporteDeCita } from "@/lib/grupo-chat/contrato";
import { LETRA_DIA } from "@/lib/grupo-chat/agenda";
import type { CitaEnviada } from "@/lib/grupo-chat/validar";
import { cn } from "@/lib/utils";

const NOMBRE_DEPORTE: Record<DeporteDeCita, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  aguas_abiertas: "Aguas abiertas",
  fuerza: "Fuerza",
  otro: "Otro",
};

/** Lo que se propone «al aire libre» según el deporte (él lo corrige). */
const AL_AIRE_LIBRE: Record<DeporteDeCita, boolean> = {
  natacion: false,
  ciclismo: true,
  carrera: true,
  aguas_abiertas: true,
  fuerza: false,
  otro: false,
};

const campoNativo =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 dark:bg-input/30";

export function EditorDeCita({
  groupId,
  tipo,
  inicial,
  hoy,
  onGuardar,
  onCancelar,
}: {
  groupId: string;
  tipo: "horario" | "quedada";
  inicial?: Cita | null;
  hoy: string;
  onGuardar: (c: CitaEnviada) => Promise<string | null>;
  onCancelar: () => void;
}) {
  const [titulo, setTitulo] = React.useState(inicial?.titulo ?? "");
  const [deporte, setDeporte] = React.useState<DeporteDeCita>(inicial?.deporte ?? (tipo === "horario" ? "natacion" : "carrera"));
  const [dias, setDias] = React.useState<number[]>(inicial?.diasSemana ?? []);
  const [fecha, setFecha] = React.useState(inicial?.fecha ?? hoy);
  const [hora, setHora] = React.useState(inicial?.hora ?? "07:00");
  const [duracion, setDuracion] = React.useState(String(inicial?.duracionMin ?? 60));
  const [lugar, setLugar] = React.useState(inicial?.lugarNombre ?? "");
  const [aireLibre, setAireLibre] = React.useState(inicial?.alAireLibre ?? AL_AIRE_LIBRE[deporte]);
  const [nota, setNota] = React.useState(inicial?.nota ?? "");
  const [recordar, setRecordar] = React.useState(inicial ? inicial.recordar === "vispera" : true);
  const [hasta, setHasta] = React.useState(inicial?.vigenteHasta ?? "");
  const [sitio, setSitio] = React.useState<{ nombre: string; lat: number; lon: number } | null>(
    inicial?.lugarLat != null && inicial.lugarLon != null ? { nombre: "Guardado", lat: inicial.lugarLat, lon: inicial.lugarLon } : null,
  );
  const [busqueda, setBusqueda] = React.useState("");
  const [opciones, setOpciones] = React.useState<{ nombre: string; zona: string | null; lat: number; lon: number }[]>([]);
  const [buscando, setBuscando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function buscar() {
    setBuscando(true);
    const r = await buscarMunicipioAction(busqueda);
    setBuscando(false);
    if (r.ok) setOpciones(r.municipios.slice(0, 5));
    else setError("No se ha podido buscar el municipio.");
  }
  const [guardando, setGuardando] = React.useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    const err = await onGuardar({
      id: inicial?.id ?? null,
      groupId,
      tipo,
      titulo,
      deporte,
      diasSemana: tipo === "horario" ? dias : null,
      fecha: tipo === "quedada" ? fecha : null,
      hora,
      duracionMin: Number(duracion) || 60,
      vigenteDesde: tipo === "horario" ? (inicial?.vigenteDesde ?? null) : null,
      vigenteHasta: tipo === "horario" ? hasta || null : null,
      lugarNombre: lugar,
      lugarLat: aireLibre ? (sitio?.lat ?? null) : null,
      lugarLon: aireLibre ? (sitio?.lon ?? null) : null,
      alAireLibre: aireLibre,
      nota,
      recordar: recordar ? "vispera" : "no",
    });
    setGuardando(false);
    if (err) setError(err);
  }

  const id = React.useId();
  return (
    <form onSubmit={guardar} className="grid grid-cols-2 gap-x-2 gap-y-3 rounded-[10px] border border-border bg-muted/30 p-3">
      <div className="col-span-2 grid gap-1">
        <Label htmlFor={`${id}-t`}>Título</Label>
        <Input id={`${id}-t`} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={80} placeholder={tipo === "horario" ? "Piscina" : "Tirada larga"} required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`${id}-d`}>Deporte</Label>
        <select
          id={`${id}-d`}
          className={campoNativo}
          value={deporte}
          onChange={(e) => {
            const d = e.target.value as DeporteDeCita;
            setDeporte(d);
            setAireLibre(AL_AIRE_LIBRE[d]);
          }}
        >
          {DEPORTES_DE_CITA.map((d) => (
            <option key={d} value={d}>
              {NOMBRE_DEPORTE[d]}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`${id}-h`}>Hora</Label>
        <Input id={`${id}-h`} type="time" value={hora} onChange={(e) => setHora(e.target.value)} required />
      </div>
      {tipo === "horario" ? (
        <fieldset className="col-span-2 grid gap-1">
          <legend className="mb-1 text-sm font-medium">Días</legend>
          <div className="flex flex-wrap gap-1">
            {LETRA_DIA.map((l, i) => {
              const d = i + 1;
              const on = dias.includes(d);
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={on}
                  aria-label={["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"][i]}
                  onClick={() => setDias((x) => (on ? x.filter((y) => y !== d) : [...x, d]))}
                  className={cn(
                    "touch-target size-8 rounded-md border text-xs font-semibold pointer-coarse:size-11",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground hover:bg-muted",
                  )}
                >
                  {l}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <div className="grid gap-1">
          <Label htmlFor={`${id}-f`}>Día</Label>
          <Input id={`${id}-f`} type="date" min={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} required />
        </div>
      )}
      <div className="grid gap-1">
        <Label htmlFor={`${id}-m`}>Duración (min)</Label>
        <Input id={`${id}-m`} type="number" inputMode="numeric" min={10} max={600} step={5} value={duracion} onChange={(e) => setDuracion(e.target.value)} />
      </div>
      {tipo === "horario" ? (
        <div className="grid gap-1">
          <Label htmlFor={`${id}-v`}>Hasta (opcional)</Label>
          <Input id={`${id}-v`} type="date" min={hoy} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
      ) : null}
      <div className="col-span-2 grid gap-1">
        <Label htmlFor={`${id}-l`}>Lugar</Label>
        <Input id={`${id}-l`} value={lugar} onChange={(e) => setLugar(e.target.value)} maxLength={120} placeholder="CN Alcobendas" />
      </div>
      <div className="col-span-2 grid gap-1">
        <Label htmlFor={`${id}-n`}>Nota (opcional)</Label>
        <Textarea id={`${id}-n`} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} rows={2} placeholder="Material, ritmo, punto de encuentro…" />
      </div>
      <label className="col-span-2 flex items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input type="checkbox" checked={aireLibre} onChange={(e) => setAireLibre(e.target.checked)} className="size-4 accent-primary" />
        Al aire libre (avisar si hace mal tiempo a esa hora)
      </label>
      {aireLibre ? (
        <div className="col-span-2 grid gap-1">
          <Label htmlFor={`${id}-mu`}>Municipio (para el tiempo)</Label>
          {sitio ? (
            <p className="flex items-center gap-2 text-sm">
              <span className="tabular-nums">
                {sitio.nombre} · {sitio.lat.toFixed(2)}, {sitio.lon.toFixed(2)}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSitio(null)} className="pointer-coarse:min-h-11">
                Cambiar
              </Button>
            </p>
          ) : (
            <>
              <div className="flex gap-2">
                <Input
                  id={`${id}-mu`}
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void buscar();
                    }
                  }}
                  placeholder="Tres Cantos"
                  maxLength={80}
                />
                <Button type="button" variant="outline" onClick={() => void buscar()} disabled={buscando || busqueda.trim().length < 2} className="pointer-coarse:min-h-11">
                  Buscar
                </Button>
              </div>
              {opciones.length > 0 ? (
                <ul className="flex flex-wrap gap-1">
                  {opciones.map((o) => (
                    <li key={`${o.nombre}-${o.lat}-${o.lon}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setSitio(o);
                          setOpciones([]);
                        }}
                        className="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-muted pointer-coarse:min-h-11"
                      >
                        {o.nombre}
                        {o.zona ? <span className="text-muted-foreground"> · {o.zona}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">Sin municipio no se mira el tiempo.</p>
              )}
            </>
          )}
        </div>
      ) : null}
      <label className="col-span-2 flex items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} className="size-4 accent-primary" />
        Recordarlo en el chat la víspera
      </label>
      {error ? (
        <p role="alert" className="col-span-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="col-span-2 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancelar} className="pointer-coarse:min-h-11">
          Cancelar
        </Button>
        <Button type="submit" disabled={guardando} className="pointer-coarse:min-h-11">
          {inicial ? "Guardar y avisar" : "Publicar en el chat"}
        </Button>
      </div>
    </form>
  );
}
