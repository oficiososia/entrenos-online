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
  /** La web del producto (`WEB_DEL_PRODUCTO_URL`): la «Website URL» del alta. */
  websiteUrl: string;
  /** Correo al que intervals.icu contesta (`CONTACTO_ALTAS`). */
  contacto: string;
  /** Logo cuadrado ≥128 px, requisito suyo. */
  logoUrl: string;
  /** Política de privacidad, el otro requisito. */
  politicaUrl: string;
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
  websiteUrl,
  contacto,
  logoUrl,
  politicaUrl,
  icuCoachId,
}: IntegracionesCardProps) {
  // En INGLÉS a propósito: es la lengua del foro y de su documentación, y el
  // alta la lee una persona. Y con los seis datos ya rellenos — un correo al
  // que hay que añadirle cosas es un correo que se queda sin enviar.
  const cuerpo = [
    "Hi David,",
    "",
    "I'd like to register an OAuth application on intervals.icu.",
    "",
    "App name: Entrenos Online",
    "Description: a training platform for triathlon coaches, operated by OficiosOsIA on a non-commercial basis. The coach plans the season in our app and publishes each week to the athlete's intervals.icu calendar, so it reaches their watch. We also read the athlete's activities to follow their training load. Each athlete connects their own account from the athlete app and can revoke it at any time.",
    `Website URL: ${websiteUrl}`,
    `Logo image URL (square, 512x512): ${logoUrl}`,
    `Privacy policy URL: ${politicaUrl}`,
    `Redirect URIs: ${redirectUri}`,
    `Intervals.icu ID: ${icuCoachId ?? "(mine, from /settings)"}`,
    `Contact email: ${contacto}`,
    "",
    "Scopes needed: CALENDAR:WRITE, ACTIVITY:READ, SETTINGS:READ.",
    "",
    "Thanks!",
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
          {/* Decía «desde su ficha», y su ficha es ESTA app. El atleta conecta
              desde la SUYA, en Ajustes — aquí no puede autorizar nadie en su
              nombre. Mandarle a la ficha era mandarle al sitio equivocado. */}
          {oauthConfigurado
            ? "El OAuth está configurado: cada atleta ya puede conectar su cuenta desde Ajustes, en su propia app."
            : "El OAuth no está dado de alta todavía. Sin él, cada atleta tiene que aceptarte como entrenador dentro de intervals.icu y pegar su id en la ficha."}
        </Estado>
      </div>

      {!oauthConfigurado ? (
        <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 px-3 py-3">
          <p className="text-xs leading-snug text-muted-foreground">
            intervals.icu no tiene formulario de alta: se pide por correo a su autor
            con seis datos. El botón te abre ese correo <strong>ya completo</strong> —
            web, logo, política de privacidad, redirect y tu id.
          </p>

          {/* DÓNDE VA CADA COSA, que es lo que faltaba por escribir: son DOS
              despliegues distintos y el secreto solo puede vivir en uno.
              Medido el 2026-08-29: hoy no está en ninguno de los dos. */}
          <div className="flex flex-col gap-1.5 text-xs leading-snug text-muted-foreground">
            <p>
              Cuando te contesten, las dos claves van al entorno —y no al mismo
              sitio, que son dos despliegues:
            </p>
            <ul className="ml-4 flex list-disc flex-col gap-1">
              <li>
                En la app del <strong>atleta</strong>, las dos:{" "}
                <span className="font-mono text-foreground">
                  INTERVALS_ICU_CLIENT_ID
                </span>{" "}
                y{" "}
                <span className="font-mono text-foreground">
                  INTERVALS_ICU_CLIENT_SECRET
                </span>
                . Es la que cambia el código por el token, así que el secreto vive
                ahí y en ningún otro lado.
              </li>
              <li>
                Aquí, solo{" "}
                <span className="font-mono text-foreground">
                  INTERVALS_ICU_CLIENT_ID
                </span>{" "}
                — que no es secreto y solo sirve para que esta pantalla sepa que
                el alta ya está hecha.
              </li>
            </ul>
          </div>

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
