"use client";

/**
 * panel-fijado.tsx — lo FIJADO arriba del chat del grupo, en la app del
 * entrenador: el horario fijo (la regla), esta semana (con «cancelar solo
 * este día» / «mover solo este día»), las quedadas y los anuncios fijados (el
 * tablón fundido). A ≥ 1280 es la tercera columna de `/mensajes`; en iPad,
 * una hoja lateral (`chat-del-grupo.tsx`). Tabla densa, sin textos de ayuda.
 *
 * Todo lo que cambia una cita publica su aviso en el chat (la base) y manda
 * el push (la action).
 */

import * as React from "react";
import { MoreHorizontal, Pin, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  cancelarCitaAction,
  guardarCitaAction,
  moverCitaAction,
} from "@/app/(app)/mensajes/grupo-chat-actions";
import { cuandoCorto, enMadrid, etiquetaDias, horaCorta, LETRA_DIA, ocurrenciasEntre, sumarDiasIso } from "@/lib/grupo-chat/agenda";
import type { AnuncioFijado, Cita, DeporteDeCita } from "@/lib/grupo-chat/contrato";
import type { LecturaDelChat } from "@/lib/grupo-chat/lecturas";
import { cn } from "@/lib/utils";

import { EditorDeCita } from "./editor-de-cita";

const COLOR: Record<DeporteDeCita, string> = {
  natacion: "bg-discipline-natacion",
  ciclismo: "bg-discipline-ciclismo",
  carrera: "bg-discipline-carrera",
  aguas_abiertas: "bg-discipline-natacion",
  fuerza: "bg-muted-foreground",
  otro: "bg-muted-foreground",
};

type Edicion = { tipo: "horario" | "quedada"; cita: Cita | null } | null;
type CambioDeDia = { cita: Cita; fecha: string; modo: "cancelar" | "mover" } | null;

function Titulo({ children, accion }: { children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
      <span>{children}</span>
      {accion ? <span className="ml-auto normal-case tracking-normal">{accion}</span> : null}
    </div>
  );
}

function Menu({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={etiqueta}
            className="touch-target flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontal aria-hidden="true" className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PanelFijado({
  groupId,
  citas,
  anuncios,
  onCitas,
  onSoltarAnuncio,
  ahora,
}: {
  groupId: string;
  citas: LecturaDelChat<Cita[]>;
  anuncios: LecturaDelChat<AnuncioFijado[]>;
  onCitas: (c: Cita[] | null) => void;
  onSoltarAnuncio: (id: string) => void;
  ahora: Date;
}) {
  const hoy = enMadrid(ahora).fecha;
  const [edicion, setEdicion] = React.useState<Edicion>(null);
  const [cambio, setCambio] = React.useState<CambioDeDia>(null);
  const [error, setError] = React.useState<string | null>(null);

  if (citas.estado !== "ok") {
    return (
      <p role={citas.estado === "error" ? "alert" : "status"} className="p-4 text-sm text-muted-foreground">
        {citas.estado === "no_activado"
          ? "Pendiente de activar · 20261111100000_grupo_chat"
          : citas.estado === "error"
            ? citas.mensaje
            : "No encuentro el grupo."}
      </p>
    );
  }

  const horarios = citas.datos.filter((c) => c.tipo === "horario");
  const quedadas = citas.datos.filter((c) => c.tipo === "quedada" && (c.fecha ?? "") >= hoy);
  const semana = ocurrenciasEntre(horarios, hoy, sumarDiasIso(hoy, 6));

  async function guardar(c: Parameters<typeof guardarCitaAction>[0]): Promise<string | null> {
    const r = await guardarCitaAction(c);
    if (!r.ok) return r.error;
    onCitas(r.datos);
    setEdicion(null);
    return null;
  }

  async function quitar(c: Cita) {
    setError(null);
    const r = await cancelarCitaAction(groupId, c.id, null, "");
    if (!r.ok) setError(r.error);
    else onCitas(r.datos);
  }

  return (
    <div className="flex flex-col gap-1 px-4 pb-6">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Titulo
        accion={
          <Button size="sm" variant="outline" onClick={() => setEdicion({ tipo: "horario", cita: null })} className="pointer-coarse:min-h-11">
            <Plus aria-hidden="true" />
            Horario
          </Button>
        }
      >
        Horario fijo
      </Titulo>
      {edicion?.tipo === "horario" ? (
        <EditorDeCita groupId={groupId} tipo="horario" inicial={edicion.cita} hoy={hoy} onGuardar={guardar} onCancelar={() => setEdicion(null)} />
      ) : null}
      {horarios.length === 0 ? (
        <p className="py-1 text-sm text-muted-foreground">Sin horario fijo.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {horarios.map((c) => (
              <tr key={c.id} className="border-t border-border first:border-t-0">
                <td className="w-3 py-2 align-top">
                  <span className={cn("mt-1.5 inline-block size-2 rounded-full", COLOR[c.deporte])} aria-hidden="true" />
                </td>
                <td className="py-2 pr-2">
                  <span className="block font-medium">{c.titulo}</span>
                  <span className="block truncate text-xs text-muted-foreground">{c.lugarNombre || "—"}</span>
                </td>
                <td className="py-2">
                  <span className="flex gap-0.5" aria-label={etiquetaDias(c.diasSemana ?? [])}>
                    {LETRA_DIA.map((l, i) => (
                      <span
                        key={l}
                        aria-hidden="true"
                        className={cn(
                          "grid size-[18px] place-items-center rounded text-[10px] font-semibold",
                          c.diasSemana?.includes(i + 1) ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {l}
                      </span>
                    ))}
                  </span>
                </td>
                <td className="py-2 pl-2 text-right tabular-nums">{horaCorta(c.hora)}</td>
                <td className="w-8 py-1 text-right">
                  <Menu etiqueta={`Acciones de ${c.titulo}`}>
                    <DropdownMenuItem onClick={() => setEdicion({ tipo: "horario", cita: c })}>Editar</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => void quitar(c)}>
                      Quitar el horario
                    </DropdownMenuItem>
                  </Menu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {semana.length > 0 ? (
        <>
          <Titulo>Esta semana</Titulo>
          <table className="w-full text-sm">
            <tbody>
              {semana.map((o) => (
                <tr key={`${o.cita.id}-${o.fecha}`} className="border-t border-border first:border-t-0">
                  <td className={cn("py-1.5 pr-2 tabular-nums", o.estado === "cancelada" && "text-muted-foreground line-through")}>
                    {cuandoCorto(o.fecha, hoy)} · {horaCorta(o.hora)}
                  </td>
                  <td className={cn("py-1.5 pr-2", o.estado === "cancelada" && "text-muted-foreground line-through")}>{o.cita.titulo}</td>
                  <td className="py-1.5 text-right text-xs">
                    {o.estado === "cancelada" ? (
                      <span className="font-semibold text-destructive">Cancelada</span>
                    ) : o.estado === "movida" ? (
                      <span className="font-semibold text-amber-700 dark:text-amber-400">Movida{o.lugar !== o.cita.lugarNombre ? ` · ${o.lugar}` : ""}</span>
                    ) : null}
                  </td>
                  <td className="w-8 py-1 text-right">
                    {o.estado !== "cancelada" ? (
                      <Menu etiqueta={`Cambiar ${o.cita.titulo} del ${o.fecha}`}>
                        <DropdownMenuItem onClick={() => setCambio({ cita: o.cita, fecha: o.fecha, modo: "mover" })}>Mover solo este día</DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => setCambio({ cita: o.cita, fecha: o.fecha, modo: "cancelar" })}>
                          Cancelar solo este día
                        </DropdownMenuItem>
                      </Menu>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {cambio ? (
            <CambioDeUnDia
              key={`${cambio.cita.id}-${cambio.fecha}-${cambio.modo}`}
              cambio={cambio}
              hoy={hoy}
              onHecho={async (hora, lugar, nota) => {
                const r =
                  cambio.modo === "cancelar"
                    ? await cancelarCitaAction(groupId, cambio.cita.id, cambio.fecha, nota)
                    : await moverCitaAction(groupId, cambio.cita.id, cambio.fecha, hora, lugar);
                if (!r.ok) return r.error;
                onCitas(r.datos);
                setCambio(null);
                return null;
              }}
              onCancelar={() => setCambio(null)}
            />
          ) : null}
        </>
      ) : null}

      <Titulo
        accion={
          <Button size="sm" variant="outline" onClick={() => setEdicion({ tipo: "quedada", cita: null })} className="pointer-coarse:min-h-11">
            <Plus aria-hidden="true" />
            Quedada
          </Button>
        }
      >
        Quedadas
      </Titulo>
      {edicion?.tipo === "quedada" ? (
        <EditorDeCita groupId={groupId} tipo="quedada" inicial={edicion.cita} hoy={hoy} onGuardar={guardar} onCancelar={() => setEdicion(null)} />
      ) : null}
      {quedadas.length === 0 ? (
        <p className="py-1 text-sm text-muted-foreground">Sin quedadas.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {quedadas.map((c) => (
              <tr key={c.id} className="border-t border-border first:border-t-0">
                <td className="py-2 pr-2 tabular-nums">
                  {cuandoCorto(c.fecha ?? hoy, hoy)} · {horaCorta(c.hora)}
                </td>
                <td className="py-2 pr-2">
                  <span className="block font-medium">{c.titulo}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {c.lugarNombre || "—"}
                    {c.alAireLibre ? (c.lugarLat != null ? " · al aire libre" : " · sin municipio") : ""}
                  </span>
                </td>
                <td className="w-8 py-1 text-right">
                  <Menu etiqueta={`Acciones de ${c.titulo}`}>
                    <DropdownMenuItem onClick={() => setEdicion({ tipo: "quedada", cita: c })}>Editar</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => void quitar(c)}>
                      Cancelar la quedada
                    </DropdownMenuItem>
                  </Menu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Titulo>
        Anuncios fijados{" "}
        {anuncios.estado === "ok" ? <span className="ml-1 normal-case tracking-normal tabular-nums">{anuncios.datos.length} de 3</span> : null}
      </Titulo>
      {anuncios.estado === "ok" ? (
        anuncios.datos.length === 0 ? (
          <p className="py-1 text-sm text-muted-foreground">Sin anuncios fijados.</p>
        ) : (
          <ul className="flex flex-col">
            {anuncios.datos.map((a) => (
              <li key={a.id} className="flex items-start gap-2 border-t border-border py-2 text-sm first:border-t-0">
                <Pin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-laton" />
                <span className="line-clamp-3 min-w-0 flex-1 whitespace-pre-line">{a.cuerpo || "Foto"}</span>
                <Button size="sm" variant="ghost" onClick={() => onSoltarAnuncio(a.id)} className="pointer-coarse:min-h-11">
                  Soltar
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}

function CambioDeUnDia({
  cambio,
  hoy,
  onHecho,
  onCancelar,
}: {
  cambio: NonNullable<CambioDeDia>;
  hoy: string;
  onHecho: (hora: string | null, lugar: string | null, nota: string) => Promise<string | null>;
  onCancelar: () => void;
}) {
  const [hora, setHora] = React.useState(cambio.cita.hora);
  const [lugar, setLugar] = React.useState("");
  const [nota, setNota] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const id = React.useId();
  const cancelar = cambio.modo === "cancelar";

  return (
    <form
      className="mt-1 grid gap-2 rounded-[10px] border border-border bg-muted/30 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setEnviando(true);
        const err = await onHecho(cancelar ? null : hora === cambio.cita.hora ? null : hora, cancelar ? null : lugar.trim() || null, nota);
        setEnviando(false);
        setError(err);
      }}
    >
      <p className="text-sm font-medium">
        {cancelar ? "Cancelar" : "Mover"} {cambio.cita.titulo} · {cuandoCorto(cambio.fecha, hoy)}
      </p>
      {cancelar ? (
        <Input aria-label="Motivo (opcional)" placeholder="Motivo (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} />
      ) : (
        <div className="grid grid-cols-[110px_1fr] gap-2">
          <Input id={`${id}-h`} aria-label="Nueva hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          <Input aria-label="Nuevo lugar (opcional)" placeholder="Nuevo lugar (opcional)" value={lugar} onChange={(e) => setLugar(e.target.value)} maxLength={120} />
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancelar} className="pointer-coarse:min-h-11">
          Volver
        </Button>
        <Button type="submit" variant={cancelar ? "destructive" : "default"} disabled={enviando} className="pointer-coarse:min-h-11">
          {cancelar ? "Cancelar y avisar" : "Mover y avisar"}
        </Button>
      </div>
    </form>
  );
}
