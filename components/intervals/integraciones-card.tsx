"use client";

/**
 * Ajustes → Integraciones: el estado de la conexión con intervals.icu a nivel
 * de APP (no de un atleta) y el botón para pedir el alta de OAuth.
 *
 * Por qué un botón y no un formulario: intervals.icu **no tiene alta
 * self-service**. Su OAuth se pide por correo a su autor con seis datos
 * concretos. Lo único útil que puede hacer la app es dejar ese correo escrito y
 * abrir el cliente de correo del entrenador — enviarlo lo hace él.
 */

import * as React from "react";
import { Check, Copy, ExternalLink, Mail, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export interface IntegracionesCardProps {
  /** ¿Está puesta `INTERVALS_ICU_API_KEY`? Es lo que publica hoy. */
  coachKeyConfigurada: boolean;
  /** ¿Están puestas `INTERVALS_ICU_CLIENT_ID` y `_SECRET`? */
  oauthConfigurado: boolean;
  /** La redirect URI que hay que declarar en el alta. */
  redirectUri: string;
  /** URL pública de la app, para el correo. */
  appUrl: string;
  /** Id del entrenador en intervals.icu, si lo sabemos (lo piden en el alta). */
  icuCoachId: string | null;
}

const EMAIL_ALTA = "david@intervals.icu";
const HILO_OAUTH = "https://forum.intervals.icu/t/intervals-icu-oauth-support/2759";

function Estado({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {ok ? (
        <Check
          className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      ) : (
        <X className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      )}
      <span className={ok ? "text-foreground" : "text-muted-foreground"}>{children}</span>
    </div>
  );
}

export function IntegracionesCard({
  coachKeyConfigurada,
  oauthConfigurado,
  redirectUri,
  appUrl,
  icuCoachId,
}: IntegracionesCardProps) {
  const cuerpo = [
    "Hola David,",
    "",
    "Me gustaría dar de alta una aplicación OAuth en intervals.icu.",
    "",
    "App name: Entrenos Online",
    "Description: plataforma de entrenamiento para entrenadores de triatlón: el entrenador planifica ahí la temporada y publica cada semana en el calendario de intervals.icu de su atleta, que la recibe en su reloj. También lee las actividades del atleta para seguir su carga.",
    `Website URL: ${appUrl}`,
    "Logo image URL (square, at least 128x128): ",
    "Privacy policy URL: ",
    `Redirect URIs: ${redirectUri}`,
    "Intervals.icu ID: " + (icuCoachId ?? "(el tuyo, de /settings)"),
    "",
    "Scopes que necesito: CALENDAR:WRITE, ACTIVITY:READ, SETTINGS:READ.",
    "",
    "Gracias,",
  ].join("\n");

  const mailto = `mailto:${EMAIL_ALTA}?subject=${encodeURIComponent(
    "OAuth application registration - Entrenos Online",
  )}&body=${encodeURIComponent(cuerpo)}`;

  async function copiar(texto: string, que: string) {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(`${que} copiado.`);
    } catch {
      toast.error("No se ha podido copiar.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Estado ok={coachKeyConfigurada}>
          {coachKeyConfigurada
            ? "Tu clave de entrenador está configurada: ya se puede publicar en el calendario de los atletas que te hayan aceptado como entrenador allí."
            : "Falta tu clave de entrenador (INTERVALS_ICU_API_KEY). Se genera en intervals.icu → Ajustes → Developer Settings."}
        </Estado>
        <Estado ok={oauthConfigurado}>
          {oauthConfigurado
            ? "El OAuth está configurado: cada atleta puede conectar su cuenta desde su ficha."
            : "El OAuth no está dado de alta todavía. Sin él, cada atleta tiene que aceptarte como entrenador dentro de intervals.icu y pegar su id en la ficha."}
        </Estado>
      </div>

      {!oauthConfigurado ? (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 px-3 py-3">
          <p className="text-xs leading-snug text-muted-foreground">
            intervals.icu no tiene formulario de alta: se pide por correo a su autor
            con seis datos. El botón te abre ese correo ya escrito — te falta poner
            la URL de un logo cuadrado (mínimo 128×128) y la de una política de
            privacidad, que son requisito suyo. Cuando te contesten con el{" "}
            <span className="font-mono text-foreground">client_id</span> y el{" "}
            <span className="font-mono text-foreground">client_secret</span>, van al
            entorno como{" "}
            <span className="font-mono text-foreground">INTERVALS_ICU_CLIENT_ID</span>{" "}
            y{" "}
            <span className="font-mono text-foreground">
              INTERVALS_ICU_CLIENT_SECRET
            </span>
            .
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="default" size="sm" render={<a href={mailto} />}>
              <Mail aria-hidden="true" />
              Pedir el alta por correo
            </Button>
            <Button
              variant="outline"
              size="sm"
              render={<a href={HILO_OAUTH} target="_blank" rel="noopener noreferrer" />}
            >
              <ExternalLink aria-hidden="true" />
              Ver qué piden
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">
          Redirect URI a declarar en el alta (y la que usa la vuelta del permiso):
        </span>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-xs text-foreground">
            {redirectUri}
          </code>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => copiar(redirectUri, "El redirect URI")}
          >
            <Copy aria-hidden="true" />
            Copiar
          </Button>
        </div>
        {redirectUri.startsWith("http://localhost") ? (
          <p className="text-xs leading-snug text-amber-700 dark:text-amber-300">
            Ojo: esto apunta a tu ordenador. Cuando la app esté publicada, pon
            NEXT_PUBLIC_SITE_URL y vuelve a declarar la URI definitiva (localhost lo
            aceptan siempre, así que sirve para probar).
          </p>
        ) : null}
      </div>
    </div>
  );
}
