"use client";

/**
 * Tarjeta de conexiones con intervals.icu, en la ficha del atleta.
 *
 * Lo que resuelve: hasta ahora el botón «Al reloj» publicaba a ciegas. El plan
 * llega al calendario de intervals.icu, pero de ahí al reloj solo baja si el
 * atleta ha enlazado allí su Garmin, su COROS o su Wahoo — y eso no se veía en
 * ningún sitio. Esta tarjeta enseña la cadena entera y dice la verdad cuando
 * está rota, que es el caso por defecto.
 *
 * Regla de voz: nunca promete. Si una plataforma acepta entrenos pero no hemos
 * confirmado que intervals.icu se los empuje sola, se dice tal cual.
 */

import * as React from "react";
import { Download, ExternalLink, Link2Off, RefreshCw, Search, Watch } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  buscarAtletaEnIcu,
  desconectarIcu,
  enlazarCuentaIcu,
  refrescarConexionesIcu,
  traerActividadesIcu,
} from "@/app/(app)/athletes/[id]/conexiones-actions";
import {
  ICU_CONNECTIONS_URL,
  ICU_PLATFORMS,
  ICU_SIGNUP_URL,
  COMO_ACTIVAR_GARMIN_ENTRENOS,
  type IcuPlatform,
} from "@/lib/intervals/platforms";

export interface ConexionesIcuCardProps {
  athleteId: string;
  /** Id en intervals.icu. `null` = ni enlazado. */
  icuAthleteId: string | null;
  /** ¿Nos ha dado permiso OAuth? Si no, se publica con la clave del entrenador. */
  hasToken: boolean;
  /** Plataformas enlazadas según la última comprobación. `null` = nunca se miró. */
  conectadas: IcuPlatform[] | null;
  /** ¿Hay al menos un destino confirmado que le baje el entreno? */
  llegaAlDispositivo: boolean;
  /** Frase de estado ya redactada (`frasePorCadena`). */
  frase: string | null;
  platformsCheckedAt: string | null;
  /** La consulta a la BD falló: no confundir con "no hay nada". */
  readError?: boolean;
}

/** Los destinos que sí llevan el entreno al dispositivo, para la ayuda. */
const DESTINOS_CONFIRMADOS = ICU_PLATFORMS.filter((p) => p.recibePlan === "si");

function haceCuanto(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const min = Math.round(ms / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const horas = Math.round(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.round(horas / 24);
  return dias === 1 ? "hace 1 día" : `hace ${dias} días`;
}

export function ConexionesIcuCard({
  athleteId,
  icuAthleteId,
  hasToken,
  conectadas,
  llegaAlDispositivo,
  frase,
  platformsCheckedAt,
  readError = false,
}: ConexionesIcuCardProps) {
  const [pending, startTransition] = React.useTransition();

  /** Qué botón está en marcha, para que cada uno diga lo suyo mientras espera. */
  const [enMarcha, setEnMarcha] = React.useState<"comprobar" | "traer" | null>(null);

  function comprobar() {
    setEnMarcha("comprobar");
    startTransition(async () => {
      const result = await refrescarConexionesIcu(athleteId);
      setEnMarcha(null);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });
  }

  /** Lo que ha entrenado, de intervals.icu a su carga (últimos 90 días). */
  function traer() {
    setEnMarcha("traer");
    startTransition(async () => {
      const result = await traerActividadesIcu(athleteId);
      setEnMarcha(null);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });
  }

  /**
   * Cuentas de intervals.icu del entrenador entre las que elegir, cuando el
   * emparejado por email no ha dado. Vacío = todavía no se ha buscado, o el
   * enlace ya está hecho.
   */
  const [candidatos, setCandidatos] = React.useState<
    Array<{ id: string; name: string | null; email: string | null }>
  >([]);

  function buscarCuenta() {
    startTransition(async () => {
      const result = await buscarAtletaEnIcu(athleteId);
      if (result.ok) {
        setCandidatos([]);
        toast.success(result.message);
        return;
      }
      // El aviso NO es un error a secas: si su lista tiene gente, la respuesta
      // es elegir, y para eso hay que enseñarla.
      setCandidatos(result.candidatos ?? []);
      toast.error(result.message);
    });
  }

  /**
   * Sin id, la ficha lo intenta SOLA una vez al abrirse (la misma regla que el
   * «Ya lo he hecho» del atleta y el cron: `emparejado-automatico.ts`). En
   * silencio: si no aparece, no hay aviso — el botón sigue ahí. Si encaja,
   * lo dice y la ficha se refresca.
   */
  const intentado = React.useRef(false);
  React.useEffect(() => {
    if (icuAthleteId || readError || intentado.current) return;
    intentado.current = true;
    startTransition(async () => {
      const result = await buscarAtletaEnIcu(athleteId).catch(() => null);
      if (result?.ok) toast.success(result.message);
    });
  }, [athleteId, icuAthleteId, readError]);

  function enlazarCon(icuId: string) {
    startTransition(async () => {
      const result = await enlazarCuentaIcu(athleteId, icuId);
      if (result.ok) {
        setCandidatos([]);
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    });
  }

  function quitarPermiso() {
    startTransition(async () => {
      const result = await desconectarIcu(athleteId);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });
  }

  if (readError) {
    return (
      <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300">
        No se ha podido leer el estado de la conexión (fallo temporal de la base de
        datos). No significa que esté desconectado.
      </p>
    );
  }

  const comprobado = haceCuanto(platformsCheckedAt);

  return (
    <div className="flex flex-col gap-4">
      {/* 1. El enlace con intervals.icu */}
      <div className="flex flex-wrap items-center gap-2">
        {icuAthleteId ? (
          <>
            <Badge variant="secondary" className="font-mono">
              {icuAthleteId}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {hasToken
                ? "Permiso del atleta (OAuth)"
                : "Tu clave de entrenador"}
            </span>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Sin enlazar</span>
        )}
      </div>

      {/* 2. ¿La cadena llega al reloj? Es la pregunta que importa. */}
      <div
        data-ayuda="icu-estado"
        className={
          llegaAlDispositivo
            ? "flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs leading-snug text-emerald-700 dark:text-emerald-300"
            : "flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-snug text-amber-700 dark:text-amber-300"
        }
      >
        <Watch className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          {conectadas === null
            ? "Sin comprobar qué tiene enlazado en intervals.icu"
            : frase}
        </span>
      </div>

      {/* 3. Qué tiene enchufado */}
      {conectadas && conectadas.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {conectadas.map((p) => (
            <Badge
              key={p.key}
              variant={p.recibePlan === "si" ? "default" : "outline"}
              title={
                p.recibePlan === "si"
                  ? "Le baja el entreno planificado"
                  : p.recibePlan === "quiza"
                    ? "Acepta entrenos, pero no está confirmado que se los empuje solo"
                    : "Solo trae datos; no lleva el entreno"
              }
            >
              {p.label}
            </Badge>
          ))}
        </div>
      ) : null}

      {/* 4. Qué hacer cuando la cadena está rota */}
      {conectadas !== null && !llegaAlDispositivo ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-3 py-2.5">
          {conectadas.some((p) => p.key === "garmin_health") ? (
            <p className="text-xs leading-snug text-muted-foreground">
              Para que su Garmin reciba los entrenos:{" "}
              <span className="text-foreground">{COMO_ACTIVAR_GARMIN_ENTRENOS}</span>
            </p>
          ) : (
            <p className="text-xs leading-snug text-muted-foreground">
              Falta enlazar en su intervals.icu:{" "}
              <span className="text-foreground">
                {DESTINOS_CONFIRMADOS.map((p) => p.label).join(" · ")}
              </span>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              render={
                <a
                  href={ICU_CONNECTIONS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              <ExternalLink aria-hidden="true" />
              Abrir Conexiones en intervals.icu
            </Button>
            <Button
              variant="ghost"
              size="sm"
              render={
                <a href={ICU_SIGNUP_URL} target="_blank" rel="noopener noreferrer" />
              }
            >
              ¿No tiene cuenta? Crearla
            </Button>
          </div>
        </div>
      ) : null}

      {/* 4-bis. Elegir de la lista, cuando el email no ha emparejado */}
      {candidatos.length > 0 && !icuAthleteId ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-3 py-2.5">
          <p className="text-xs leading-snug text-muted-foreground">
            Tus atletas en intervals.icu
          </p>
          <ul className="flex flex-col gap-1">
            {candidatos.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => enlazarCon(c.id)}
                  disabled={pending}
                >
                  {c.name ?? c.id}
                </Button>
                <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
                {c.email ? (
                  <span className="text-xs text-muted-foreground">· {c.email}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* 5. Acciones */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Enlazar sin pedirle el id: su lista de atletas de intervals.icu trae
            correo y nombre, así que la app lo encuentra sola (y lo intenta al
            abrir la ficha). Solo se ofrece cuando falta el enlace. */}
        {!icuAthleteId ? (
          <Button variant="default" size="sm" onClick={buscarCuenta} disabled={pending} data-ayuda="icu-buscar">
            <Search aria-hidden="true" />
            {pending ? "Buscando…" : "Buscar su cuenta"}
          </Button>
        ) : null}

        <Button
          variant="outline"
          size="sm"
          onClick={comprobar}
          disabled={pending || !icuAthleteId}
          data-ayuda="icu-comprobar"
          title={
            icuAthleteId
              ? "Preguntarle a intervals.icu qué tiene enlazado ahora mismo"
              : "Primero hay que enlazar su cuenta"
          }
        >
          <RefreshCw aria-hidden="true" />
          {pending && enMarcha === "comprobar" ? "Comprobando…" : "Comprobar ahora"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={traer}
          disabled={pending || !icuAthleteId}
          data-ayuda="icu-traer"
          title={
            icuAthleteId
              ? "Traer de intervals.icu lo que ha entrenado en los últimos 90 días"
              : "Primero hay que enlazar su cuenta"
          }
        >
          <Download aria-hidden="true" />
          {pending && enMarcha === "traer" ? "Trayendo…" : "Traer actividades"}
        </Button>

        {hasToken ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={quitarPermiso}
            disabled={pending}
          >
            <Link2Off aria-hidden="true" />
            Quitar permiso
          </Button>
        ) : null}

        {comprobado ? (
          <span className="text-xs text-muted-foreground">
            Comprobado {comprobado}
          </span>
        ) : null}
      </div>

    </div>
  );
}
