import Link from "next/link"

import { getCurrentProfile } from "@/lib/auth"
import { fetchCurrentAthlete } from "@/lib/athletes/current-athlete"
import { fetchAthleteWithFieldOrigins } from "@/lib/athletes/field-actions"
import { ProfileForm } from "@/components/profile/profile-form"
import { ProfilePmcCard } from "@/components/profile/profile-pmc-card"
import { SelfMessagesCard } from "@/components/messages/self-messages-card"

import { fetchSelfPmcCurrent } from "./fetch-self-pmc"
import { fetchSelfMessages } from "./fetch-self-messages"

const PMC_LOOKBACK_DAYS = 90

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function daysAgo(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

export default async function PerfilPage() {
  const athlete = await fetchCurrentAthlete()

  if (!athlete) {
    // Esta pantalla es del ATLETA, pero un entrenador llega a ella (por URL, o
    // por un enlace viejo) y se le decía «contacta con tu entrenador para que
    // te vincule»: la app mandando al entrenador a hablar con su entrenador, y
    // sin un solo control con el que hacer nada. El texto ahora depende de
    // QUIÉN entra. Una cuenta de atleta no tiene fila en `profiles`, así que
    // `role` viene vacío — mismo criterio que el menú de cuenta.
    const profile = await getCurrentProfile()
    const esCoach = profile?.role === "coach" || profile?.role === "admin"

    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">
            {esCoach ? "Esta pantalla es la del atleta" : "Tu perfil"}
          </h1>
          {esCoach ? (
            <p className="text-sm text-muted-foreground">
              Aquí cada atleta mantiene sus datos. Tu nombre y tus preferencias
              de entrenador se editan en{" "}
              <Link
                href="/settings"
                className="touch-target font-medium text-foreground underline underline-offset-2"
              >
                Ajustes
              </Link>
              , y los datos de un atleta desde{" "}
              <Link
                href="/athletes"
                className="touch-target font-medium text-foreground underline underline-offset-2"
              >
                su ficha
              </Link>
              .
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              No tienes perfil de atleta asociado a tu cuenta. Contacta con tu
              entrenador para que te vincule.
            </p>
          )}
        </header>
      </div>
    )
  }

  const toDate = today()
  const fromDate = daysAgo(toDate, PMC_LOOKBACK_DAYS)

  // La card de mensajes va en el MISMO Promise.all: es una lectura más del
  // atleta, y con la migración sin aplicar devuelve `available:false` sin
  // romper nada (fail-soft de `fetchChannelWindow`).
  const [originsResult, pmc, messages] = await Promise.all([
    fetchAthleteWithFieldOrigins({ athleteId: athlete.id }),
    fetchSelfPmcCurrent(athlete.id, fromDate, toDate),
    fetchSelfMessages(athlete.id),
  ])

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Tu perfil</h1>
        <p className="text-sm text-muted-foreground">
          Mantén tu información actualizada. Tu entrenador verá los cambios al
          instante.
        </p>
      </header>

      <div className="flex flex-col gap-4">
        <ProfileForm
          athleteId={athlete.id}
          initial={originsResult?.athlete ?? null}
        />
        <ProfilePmcCard pmc={pmc} />
        {/* `available:false` = la feature aún no está desplegada: la card NO se
            monta (mejor ausente que mintiendo "no tienes mensajes"). */}
        {messages.available ? (
          <SelfMessagesCard
            threads={messages.threads}
            unread={messages.unread}
          />
        ) : null}
      </div>
    </div>
  )
}
