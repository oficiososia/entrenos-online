"use client";

/**
 * Ajustes › Integraciones: el alta de Nexo en intervals.icu (de la APP, no de
 * un atleta). Sin ella ningún atleta puede conectar su cuenta. SOLO la ve quien
 * administra Nexo: `app/(app)/settings/page.tsx` lo comprueba en el servidor y a
 * los demás entrenadores les pinta `ConexionDeTusAtletas`.
 *
 * El alta se pide en el formulario de intervals.icu y vale cuando la aprueban.
 * Aquí van el enlace y los datos que piden, para copiarlos; rellenarlo y
 * enviarlo lo hace esa persona, con su cuenta de allí. Hasta el 27-dic-2026
 * esta tarjeta mandaba a pedirla por correo, que ya no es el camino.
 */

import * as React from "react";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListaAgrupada } from "@/components/ui/lista-agrupada";

export interface IntegracionesCardProps {
  /** ¿Está Nexo dada de alta en intervals.icu? */
  altaHecha: boolean;
  /** El formulario de alta (`ICU_ALTA_URL`). */
  altaUrl: string;
  /** La dirección de vuelta que hay que declarar. */
  redirectUri: string;
  /** Los permisos que pide Nexo (`ICU_OAUTH_SCOPES`). */
  permisos: string;
  /** La web del producto (`WEB_DEL_PRODUCTO_URL`). */
  websiteUrl: string;
  /** Correo de contacto (`CONTACTO_ALTAS`). */
  contacto: string;
  logoUrl: string;
  politicaUrl: string;
  terminosUrl: string;
}

export function IntegracionesCard({
  altaHecha,
  altaUrl,
  redirectUri,
  permisos,
  websiteUrl,
  contacto,
  logoUrl,
  politicaUrl,
  terminosUrl,
}: IntegracionesCardProps) {
  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Copiado.");
    } catch {
      toast.error("No se ha podido copiar.");
    }
  }

  const datos = [
    { etiqueta: "Dirección de vuelta (redirect URI)", valor: redirectUri },
    { etiqueta: "Permisos (scopes)", valor: permisos },
    { etiqueta: "Web", valor: websiteUrl },
    { etiqueta: "Logotipo", valor: logoUrl },
    { etiqueta: "Privacidad", valor: politicaUrl },
    { etiqueta: "Condiciones", valor: terminosUrl },
    { etiqueta: "Correo de contacto", valor: contacto },
  ];

  return (
    <div className="flex flex-col gap-6">
      <ListaAgrupada titulo="Nexo en intervals.icu">
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <p className="m-0 min-w-0 flex-1 text-[15px] leading-snug text-foreground">
              {altaHecha
                ? "Nexo está registrada. Cada atleta conecta su cuenta en su app: Integraciones → «Conectar intervals.icu»."
                : "Falta registrar Nexo en intervals.icu. Hasta que lo aprueben, ningún atleta puede conectar su cuenta."}
            </p>
            <Badge variant={altaHecha ? "exito" : "aviso"} className="mt-0.5">{altaHecha ? "Registrada" : "Pendiente"}</Badge>
          </div>
          {!altaHecha ? (
            <>
              <p className="m-0 text-[13px] leading-snug text-muted-foreground">
                Se pide en la web de intervals.icu, con tu cuenta de allí y los datos de abajo. Cuando lo aprueben te darán un identificador y un
                secreto: el identificador va en las dos apps; el secreto, solo en la del atleta.
              </p>
              <Button className="min-h-11 self-start" render={<a href={altaUrl} target="_blank" rel="noopener noreferrer" />}>
                <ExternalLink aria-hidden="true" />
                Pedir el registro
              </Button>
            </>
          ) : null}
        </div>
      </ListaAgrupada>

      {!altaHecha ? (
        <ListaAgrupada titulo="Datos para el registro">
          {datos.map((d) => (
            <div key={d.etiqueta} className="flex min-h-[50px] items-center gap-3 py-1 pr-2 pl-4">
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="text-[13px] text-muted-foreground">{d.etiqueta}</span>
                <span className="text-[15px] break-words text-foreground [overflow-wrap:anywhere]">{d.valor}</span>
              </span>
              <Button variant="ghost" className="size-11 shrink-0" onClick={() => copiar(d.valor)} aria-label={`Copiar: ${d.etiqueta}`}>
                <Copy aria-hidden="true" />
              </Button>
            </div>
          ))}
        </ListaAgrupada>
      ) : null}
    </div>
  );
}
