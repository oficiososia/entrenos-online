"use client";

/**
 * tablon.tsx — EL TABLÓN del grupo en la pestaña «Comunidad»: componer (texto
 * + foto opcional, fijada o no) y la lista con fijar/soltar y borrar.
 *
 * La foto se reduce y se sube desde el navegador con `attachment-client.ts`
 * (el mismo de los adjuntos del chat) a `grupo-adjuntos/<group_id>/<uuid>.jpg`
 * con la sesión del entrenador; la action solo la enlaza. Si la publicación
 * falla, la foto subida se descarta. Publicar avisa por push a todo el grupo
 * (en el servidor). Botones ≥ 44 px y nada que dependa de hover (iPad).
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Pin, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { discardUploadedAttachment, prepareImage, uploadAttachment } from "@/components/messages/attachment-client";
import { BUCKET_GRUPO, type FilaTablon } from "@/lib/grupo-social/contrato";
import { formatearMomento, TABLON_FOTO_MAX_BYTES, TABLON_TEXTO_MAX } from "@/lib/grupo-social/comunidad";
import {
  borrarDelTablonAction,
  fijarEnTablonAction,
  publicarEnTablonAction,
} from "@/app/(app)/athletes/grupos/comunidad-actions";

import { FotoDelTablon } from "./foto-del-tablon";

export function Tablon({ groupId, inicial }: { groupId: string; inicial: FilaTablon[] }) {
  const router = useRouter();
  const [entradas, setEntradas] = React.useState(inicial);
  const [texto, setTexto] = React.useState("");
  const [foto, setFoto] = React.useState<File | null>(null);
  const [fijar, setFijar] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [ocupada, setOcupada] = React.useState<string | null>(null);
  const [confirmar, setConfirmar] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);

  // Lo que llega del servidor tras recargar manda (patrón «ajustar el estado al cambiar una prop»).
  const [previa, setPrevia] = React.useState(inicial);
  if (previa !== inicial) {
    setPrevia(inicial);
    setEntradas(inicial);
  }

  // La miniatura de la foto elegida (y liberarla al cambiarla).
  const vista = React.useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);
  React.useEffect(
    () => () => {
      if (vista) URL.revokeObjectURL(vista);
    },
    [vista],
  );

  const largo = Array.from(texto).length;
  const puede = !enviando && (texto.trim() !== "" || foto !== null) && largo <= TABLON_TEXTO_MAX;

  function aplicar(datos: FilaTablon[] | null) {
    if (datos) setEntradas(datos);
    else router.refresh();
  }

  async function publicar() {
    if (!puede) return;
    setEnviando(true);
    let subida: string | null = null;
    try {
      let adjunto: { path: string; mime: string; bytes: number } | null = null;
      if (foto) {
        const preparada = await prepareImage(foto);
        if (preparada.blob.size > TABLON_FOTO_MAX_BYTES) {
          toast.error("La foto pesa más de 10 MB.");
          return;
        }
        const r = await uploadAttachment(groupId, preparada, BUCKET_GRUPO);
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        subida = r.path;
        adjunto = { path: r.path, mime: preparada.mime, bytes: preparada.blob.size };
      }
      const r = await publicarEnTablonAction({ groupId, cuerpo: texto, adjunto, fijado: fijar });
      if (!r.ok) {
        if (subida) void discardUploadedAttachment(subida, BUCKET_GRUPO);
        toast.error(r.error);
        return;
      }
      subida = null;
      aplicar(r.datos);
      setTexto("");
      setFoto(null);
      setFijar(false);
      toast.success("Publicado");
    } catch (e) {
      if (subida) void discardUploadedAttachment(subida, BUCKET_GRUPO);
      toast.error(e instanceof Error ? e.message : "No se pudo publicar.");
    } finally {
      setEnviando(false);
    }
  }

  async function cambiarFijado(e: FilaTablon) {
    setOcupada(e.id);
    const r = await fijarEnTablonAction(groupId, e.id, !e.fijado);
    setOcupada(null);
    if (!r.ok) toast.error(r.error);
    else aplicar(r.datos);
  }

  async function borrar(e: FilaTablon) {
    if (confirmar !== e.id) {
      setConfirmar(e.id);
      return;
    }
    setConfirmar(null);
    setOcupada(e.id);
    const r = await borrarDelTablonAction(groupId, e.id);
    setOcupada(null);
    if (!r.ok) toast.error(r.error);
    else aplicar(r.datos);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <Textarea
          value={texto}
          onChange={(ev) => setTexto(ev.target.value)}
          placeholder="Escribe a tu grupo…"
          aria-label="Texto para el tablón"
          rows={3}
          maxLength={TABLON_TEXTO_MAX + 200}
          aria-invalid={largo > TABLON_TEXTO_MAX || undefined}
        />
        {vista ? (
          <div className="relative self-start">
            {/* eslint-disable-next-line @next/next/no-img-element -- URL local (blob:) de la foto elegida */}
            <img src={vista} alt="Foto elegida" className="max-h-32 rounded-md object-cover" />
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="Quitar la foto"
              className="absolute top-1 right-1 size-11"
              onClick={() => setFoto(null)}
              disabled={enviando}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(ev) => {
              setFoto(ev.target.files?.[0] ?? null);
              ev.target.value = "";
            }}
          />
          <Button type="button" variant="outline" className="min-h-11" onClick={() => input.current?.click()} disabled={enviando}>
            <ImagePlus aria-hidden="true" />
            Foto
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-pressed={fijar}
            onClick={() => setFijar((f) => !f)}
            disabled={enviando}
          >
            <Pin aria-hidden="true" className={fijar ? "fill-current" : undefined} />
            {fijar ? "Fijada" : "Fijar"}
          </Button>
          {largo > TABLON_TEXTO_MAX - 200 ? (
            <span className={`text-xs tabular-nums ${largo > TABLON_TEXTO_MAX ? "text-destructive" : "text-muted-foreground"}`}>
              {largo}/{TABLON_TEXTO_MAX}
            </span>
          ) : null}
          <Button type="button" className="ml-auto min-h-11" onClick={publicar} disabled={!puede}>
            {enviando ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            Publicar
          </Button>
        </div>
      </div>

      {entradas.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border border-t border-border">
          {entradas.map((e) => (
            <li key={e.id} className="flex flex-col gap-2 py-2">
              <div className="flex items-start gap-2">
                {e.fijado ? <Pin aria-label="Fijada" className="mt-0.5 size-4 shrink-0 fill-current text-primary" /> : null}
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  {e.cuerpo ? <p className="text-sm break-words whitespace-pre-wrap">{e.cuerpo}</p> : null}
                  {e.adjunto_path ? <FotoDelTablon path={e.adjunto_path} /> : null}
                  <span className="text-xs text-muted-foreground tabular-nums">{formatearMomento(e.creado_en)}</span>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11"
                    onClick={() => cambiarFijado(e)}
                    disabled={ocupada === e.id}
                  >
                    {e.fijado ? "Soltar" : "Fijar"}
                  </Button>
                  <Button
                    type="button"
                    variant={confirmar === e.id ? "destructive" : "ghost"}
                    className="min-h-11"
                    onClick={() => borrar(e)}
                    onBlur={() => setConfirmar((c) => (c === e.id ? null : c))}
                    disabled={ocupada === e.id}
                  >
                    {confirmar === e.id ? "¿Borrar?" : "Borrar"}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
