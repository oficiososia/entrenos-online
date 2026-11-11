"use client";

/**
 * chat-del-grupo.tsx — EL CHAT DEL GRUPO en la bandeja `/mensajes` del
 * entrenador (spec `docs/specs/grupo-chat/DISENO.md` §2.2): la cabecera, el
 * hilo (mensajes y avisos del sistema), el compositor (texto, foto, responder
 * y «fijar como anuncio») y lo fijado (horario, quedadas, anuncios): tercera
 * columna a ≥ 1280, hoja lateral en iPad.
 *
 * Tiempo real con `useTablaEnVivo` (la misma suscripción que el chat 1-a-1),
 * filtrada al grupo y SOLO con la pestaña visible; al volver a ella se relee
 * lo último. Nunca sondea. Un evento no trae el nombre del autor ni la foto
 * firmada: se relee la última página (barato) y se mezcla con lo ya cargado.
 */

import * as React from "react";
import { ArrowLeft, ImagePlus, Pin, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { discardUploadedAttachment, prepareImage, uploadAttachment } from "@/components/messages/attachment-client";
import { useTablaEnVivo } from "@/components/messages/use-tabla-en-vivo";
import {
  abrirChatDelGrupoAction,
  anunciosDelGrupoAction,
  borrarDelGrupoAction,
  cargarPaginaDelGrupoAction,
  enviarAlGrupoAction,
  fijarEnElGrupoAction,
  silenciarEnElGrupoAction,
  type ChatDelGrupoAbierto,
  type PaginaDelGrupo,
} from "@/app/(app)/mensajes/grupo-chat-actions";
import { BUCKET_CHAT, MAX_TEXTO, TABLA_MENSAJES, type MensajeDelChat } from "@/lib/grupo-chat/contrato";
import type { LecturaDelChat } from "@/lib/grupo-chat/lecturas";
import type { FotoDelChat } from "@/lib/grupo-chat/validar";
import { cn } from "@/lib/utils";

import { MensajeDelGrupo, type AccionesDelMensaje } from "./mensaje-del-grupo";
import { PanelFijado } from "./panel-fijado";

function mezclar(a: PaginaDelGrupo, b: PaginaDelGrupo): PaginaDelGrupo {
  const porId = new Map<string, MensajeDelChat>();
  for (const m of [...a.mensajes, ...b.mensajes]) porId.set(m.id, m);
  return {
    mensajes: [...porId.values()].sort((x, y) => x.creadoEn.localeCompare(y.creadoEn) || x.id.localeCompare(y.id)),
    fotos: { ...a.fotos, ...b.fotos },
    leidoPor: { ...a.leidoPor, ...b.leidoPor },
  };
}

const diaDe = (iso: string) =>
  new Date(iso).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Madrid" });

function usePestanaVisible(): boolean {
  const [visible, setVisible] = React.useState(true);
  React.useEffect(() => {
    const f = () => setVisible(document.visibilityState === "visible");
    f();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return visible;
}

export function ChatDelGrupo({
  groupId,
  onVolver,
  onLeido,
  inicial = null,
}: {
  groupId: string;
  onVolver: () => void;
  onLeido: () => void;
  /** Ya leído en el servidor (se salta la primera lectura). */
  inicial?: ChatDelGrupoAbierto | null;
}) {
  const [estado, setEstado] = React.useState<LecturaDelChat<ChatDelGrupoAbierto> | null>(inicial ? { estado: "ok", datos: inicial } : null);
  const [pagina, setPagina] = React.useState<PaginaDelGrupo | null>(inicial?.pagina ?? null);
  const [hayMas, setHayMas] = React.useState((inicial?.pagina.mensajes.length ?? 50) >= 50);
  const [panelAbierto, setPanelAbierto] = React.useState(false);
  const [texto, setTexto] = React.useState("");
  const [foto, setFoto] = React.useState<{ preview: string; file: File } | null>(null);
  const [respuesta, setRespuesta] = React.useState<MensajeDelChat | null>(null);
  const [fijar, setFijar] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const finRef = React.useRef<HTMLDivElement>(null);
  const visible = usePestanaVisible();

  React.useEffect(() => {
    // El padre lo monta con `key={groupId}`: cada grupo empieza de cero.
    if (inicial) return;
    let vivo = true;
    void abrirChatDelGrupoAction(groupId).then((r) => {
      if (!vivo) return;
      setEstado(r);
      if (r.estado === "ok") {
        setPagina(r.datos.pagina);
        setHayMas(r.datos.pagina.mensajes.length >= 50);
        onLeido();
      }
    });
    return () => {
      vivo = false;
    };
    // `onLeido` cambia de identidad en cada render del padre: no reabre el chat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  const refrescar = React.useCallback(async () => {
    const r = await cargarPaginaDelGrupoAction(groupId, null);
    if (r.estado === "ok") {
      setPagina((p) => (p ? mezclar(p, r.datos) : r.datos));
      onLeido();
    }
  }, [groupId, onLeido]);

  const listo = estado?.estado === "ok";
  const enVivo = useTablaEnVivo({
    tabla: TABLA_MENSAJES,
    filtro: `group_id=eq.${groupId}`,
    leer: (fila) => (fila && typeof fila === "object" ? true : null),
    alCambiar: () => void refrescar(),
    enabled: listo && visible,
  });

  // Al volver a la pestaña (la suscripción estaba apagada), lo que falte.
  const visibleAntes = React.useRef(visible);
  React.useEffect(() => {
    if (visible && !visibleAntes.current && listo) void refrescar();
    visibleAntes.current = visible;
  }, [visible, listo, refrescar]);

  const ultimo = pagina?.mensajes.at(-1)?.id;
  React.useEffect(() => {
    finRef.current?.scrollIntoView({ block: "end" });
  }, [ultimo]);

  if (!estado) return <p className="flex-1 p-4 text-xs text-muted-foreground">Cargando el chat del grupo…</p>;
  if (estado.estado !== "ok") {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <p role={estado.estado === "error" ? "alert" : "status"} className="text-sm text-muted-foreground">
          {estado.estado === "no_activado"
            ? "El chat del grupo está pendiente de activar (20261111100000_grupo_chat)."
            : estado.estado === "sin_grupo"
              ? "No encuentro el grupo."
              : estado.mensaje}
        </p>
      </div>
    );
  }

  const { contexto } = estado.datos;
  const datos = estado.datos;

  async function cargarAnteriores() {
    const primero = pagina?.mensajes[0];
    if (!primero) return;
    const r = await cargarPaginaDelGrupoAction(groupId, primero.creadoEn);
    if (r.estado === "ok") {
      setPagina((p) => (p ? mezclar(r.datos, p) : r.datos));
      setHayMas(r.datos.mensajes.length >= 50);
    }
  }

  const acciones: AccionesDelMensaje = {
    responder: (m) => setRespuesta(m),
    fijar: async (m, fijado) => {
      const r = await fijarEnElGrupoAction(m.id, fijado);
      setAviso(r.ok ? null : r.error);
      if (r.ok) {
        await refrescar();
        const a = await anunciosDelGrupoAction(groupId);
        setEstado((e) => (e?.estado === "ok" ? { ...e, datos: { ...e.datos, anuncios: a } } : e));
      }
    },
    borrar: async (m) => {
      if (!window.confirm("¿Borrar este mensaje para todo el grupo?")) return;
      const r = await borrarDelGrupoAction(m.id);
      setAviso(r.ok ? null : r.error);
      if (r.ok) await refrescar();
    },
    silenciar: async (athleteId, nombre, hasta) => {
      const r = await silenciarEnElGrupoAction(athleteId, hasta);
      setAviso(r.ok ? (hasta === "quitar" ? `${nombre} puede volver a escribir.` : `${nombre} no puede escribir por ahora.`) : r.error);
      if (r.ok) await refrescar();
    },
  };

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setAviso(null);
    let subida: FotoDelChat | null = null;
    try {
      if (foto) {
        const preparada = await prepareImage(foto.file);
        const up = await uploadAttachment(`${groupId}/chat`, preparada, BUCKET_CHAT);
        if (!up.ok) {
          setAviso(up.error);
          return;
        }
        subida = { path: up.path, mime: preparada.mime as FotoDelChat["mime"], bytes: preparada.blob.size };
      }
      const r = await enviarAlGrupoAction({ groupId, cuerpo: texto, foto: subida, respuestaA: respuesta?.id ?? null, fijar });
      if (!r.ok) {
        if (subida) void discardUploadedAttachment(subida.path, BUCKET_CHAT);
        setAviso(r.error);
        return;
      }
      setTexto("");
      setFoto(null);
      setRespuesta(null);
      setFijar(false);
      await refrescar();
      if (fijar) {
        const a = await anunciosDelGrupoAction(groupId);
        setEstado((x) => (x?.estado === "ok" ? { ...x, datos: { ...x.datos, anuncios: a } } : x));
      }
    } catch (err) {
      setAviso(err instanceof Error ? err.message : "No se ha podido enviar.");
    } finally {
      setEnviando(false);
    }
  }

  const panel = (
    <PanelFijado
      groupId={groupId}
      citas={datos.citas}
      anuncios={datos.anuncios}
      ahora={new Date()}
      onCitas={(c) => {
        if (c) setEstado((x) => (x?.estado === "ok" ? { ...x, datos: { ...x.datos, citas: { estado: "ok", datos: c } } } : x));
        void refrescar();
      }}
      onSoltarAnuncio={(id) => void acciones.fijar({ id } as MensajeDelChat, false)}
    />
  );

  let diaAnterior = "";
  return (
    // El shell crece con el contenido (`min-h-svh`): sin un alto propio, un hilo
    // largo empujaría el compositor fuera de la pantalla. El alto que queda bajo
    // el título de «Mensajes» (~8,5 rem): el hilo y el panel scrollean dentro.
    <div className="flex h-[calc(100svh-8.5rem)] min-h-[28rem] w-full min-w-0 flex-none">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 items-center gap-2 border-b px-3 py-2">
          <Button type="button" size="sm" variant="ghost" className="min-h-11 min-w-11 sm:hidden" onClick={onVolver} aria-label="Volver a la lista">
            <ArrowLeft aria-hidden="true" />
          </Button>
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-primary text-xs font-bold text-primary-foreground" aria-hidden="true">
            {contexto.nombre.slice(0, 2).toUpperCase()}
          </span>
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate text-base font-semibold">{contexto.nombre}</h2>
            <span className="text-xs text-muted-foreground">
              {contexto.miembros} miembros{enVivo === "live" ? "" : enVivo === "connecting" && visible ? " · conectando…" : ""}
            </span>
          </div>
          <Button type="button" size="sm" variant="outline" className="ml-auto pointer-coarse:min-h-11 xl:hidden" onClick={() => setPanelAbierto(true)}>
            <Pin aria-hidden="true" />
            Horario y quedadas
          </Button>
        </header>

        <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3" aria-label={`Chat de ${contexto.nombre}`}>
          {hayMas && (pagina?.mensajes.length ?? 0) > 0 ? (
            <li className="flex justify-center">
              <Button type="button" size="sm" variant="ghost" onClick={() => void cargarAnteriores()} className="pointer-coarse:min-h-11">
                Ver anteriores
              </Button>
            </li>
          ) : null}
          {pagina && pagina.mensajes.length === 0 ? <li className="m-auto text-sm text-muted-foreground">Sin mensajes todavía.</li> : null}
          {pagina?.mensajes.map((m) => {
            const dia = diaDe(m.creadoEn);
            const separador = dia !== diaAnterior;
            diaAnterior = dia;
            return (
              <React.Fragment key={m.id}>
                {separador ? (
                  <li className="my-1 flex items-center gap-2" aria-hidden="true">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-xs text-muted-foreground">{dia}</span>
                    <span className="h-px flex-1 bg-border" />
                  </li>
                ) : null}
                <MensajeDelGrupo
                  m={m}
                  foto={m.adjuntoPath ? (pagina.fotos[m.adjuntoPath] ?? null) : null}
                  leidoPor={pagina.leidoPor[m.id] ?? null}
                  acciones={acciones}
                />
              </React.Fragment>
            );
          })}
          <div ref={finRef} />
        </ol>

        <form onSubmit={enviar} className="border-t p-3">
          {aviso ? (
            <p role="status" className="mb-2 text-sm text-muted-foreground">
              {aviso}
            </p>
          ) : null}
          <div className="rounded-[10px] border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            {respuesta ? (
              <div className="flex items-start gap-2 border-b border-border px-3 py-2 text-xs">
                <div className="min-w-0 flex-1 border-l-2 border-laton pl-2">
                  <span className="block font-medium">{respuesta.esMio ? "Tú" : respuesta.autorNombre}</span>
                  <span className="line-clamp-1 text-muted-foreground">{respuesta.cuerpo || "Foto"}</span>
                </div>
                <button type="button" onClick={() => setRespuesta(null)} aria-label="Quitar la respuesta" className="touch-target rounded p-1 hover:bg-muted">
                  <X aria-hidden="true" className="size-4" />
                </button>
              </div>
            ) : null}
            {foto ? (
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={foto.preview} alt="Foto para enviar" className="size-12 rounded object-cover" />
                <button type="button" onClick={() => setFoto(null)} className="text-xs text-muted-foreground underline pointer-coarse:min-h-11">
                  Quitar foto
                </button>
              </div>
            ) : null}
            <Textarea
              aria-label={`Escribe a ${contexto.nombre}`}
              placeholder={`Escribe a ${contexto.nombre}…`}
              value={texto}
              maxLength={MAX_TEXTO}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={2}
              className="min-h-0 resize-none border-0 shadow-none focus-visible:ring-0"
            />
            <div className="flex items-center gap-2 px-2 pb-2">
              <label className={cn("touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm hover:bg-muted pointer-coarse:min-h-11")}>
                <ImagePlus aria-hidden="true" className="size-4" />
                Foto
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setFoto({ file: f, preview: URL.createObjectURL(f) });
                    e.target.value = "";
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground pointer-coarse:min-h-11">
                <input type="checkbox" checked={fijar} onChange={(e) => setFijar(e.target.checked)} className="size-4 accent-primary" />
                Fijar como anuncio
              </label>
              <Button type="submit" className="ml-auto pointer-coarse:min-h-11" disabled={enviando || (texto.trim() === "" && !foto)}>
                Enviar
              </Button>
            </div>
          </div>
        </form>
      </div>

      <aside className="hidden w-[360px] shrink-0 flex-col overflow-y-auto border-l xl:flex" aria-label="Fijado arriba del chat">
        <div className="flex items-center gap-2 px-4 pt-4 pb-1">
          <Pin aria-hidden="true" className="size-4" />
          <h3 className="text-[15px] font-bold">Fijado arriba del chat</h3>
        </div>
        {panel}
      </aside>

      <Sheet open={panelAbierto} onOpenChange={setPanelAbierto}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md xl:hidden">
          <SheetHeader>
            <SheetTitle>Horario y quedadas</SheetTitle>
          </SheetHeader>
          {panel}
        </SheetContent>
      </Sheet>
    </div>
  );
}
