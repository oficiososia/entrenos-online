import * as React from "react";

import { getCurrentProfile, requireUser } from "@/lib/auth";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

import { AccountCard } from "@/components/settings/account-card";
import { PreferencesCard } from "@/components/settings/preferences-card";
import { ProfileForm } from "@/components/settings/profile-form";
import { VoiceProviderCard } from "@/components/settings/voice-provider-card";
import { FuncionesEnReservaCard } from "@/components/settings/funciones-en-reserva-card";
import { IntegracionesCard } from "@/components/intervals/integraciones-card";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import {
  altaOauthHecha,
  athleteAppUrl,
  ICU_COACH_ID,
  icuRedirectUri,
  logoUrl,
  politicaPrivacidadUrl,
} from "@/lib/intervals/oauth";
import { coachApiKey } from "@/lib/intervals/credentials";
import type { VoiceProvider } from "@/app/(app)/settings/actions";

export const metadata = {
  title: "Ajustes",
};

const VALID_TABS = ["profile", "preferences", "account", "integraciones", "reserva"];

interface SettingsPageProps {
  /** `?tab=…` — lo usa la vuelta del OAuth para caer en Integraciones. */
  searchParams: Promise<{ tab?: string }>;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const user = await requireUser();
  const [profile, funcionesEnReserva] = await Promise.all([
    getCurrentProfile(),
    leerFuncionesEnReserva(),
  ]);
  const { tab } = await searchParams;
  const defaultTab = tab && VALID_TABS.includes(tab) ? tab : "profile";

  const initialDisplayName =
    profile?.display_name?.trim() ||
    user.email?.split("@")[0] ||
    "";
  const email = user.email ?? "";
  const role = profile?.role ?? "coach";
  const emailConfirmed = Boolean(user.email_confirmed_at);
  const voiceProvider: VoiceProvider =
    profile?.voice_provider === "browser" ? "browser" : "server";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Ajustes
        </h1>
        <p className="text-sm text-muted-foreground">
          Gestiona tu perfil, apariencia y cuenta.
        </p>
      </div>

      <Tabs defaultValue={defaultTab}>
        <TabsList>
          <TabsTrigger value="profile">Perfil</TabsTrigger>
          <TabsTrigger value="preferences">Apariencia</TabsTrigger>
          <TabsTrigger value="integraciones">Integraciones</TabsTrigger>
          <TabsTrigger value="reserva">En reserva</TabsTrigger>
          <TabsTrigger value="account">Cuenta</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Perfil</CardTitle>
              <CardDescription>
                Actualiza la información que verán tus atletas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileForm
                initialDisplayName={initialDisplayName}
                email={email}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="preferences" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Apariencia</CardTitle>
              <CardDescription>
                Personaliza la apariencia y notificaciones.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PreferencesCard />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Voz</CardTitle>
              <CardDescription>
                Cómo se reconoce el dictado por voz en el chat.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <VoiceProviderCard initialValue={voiceProvider} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integraciones" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>intervals.icu</CardTitle>
              <CardDescription>
                El puente hasta el reloj del atleta: por aquí sale el plan hacia
                Garmin Connect, COROS, Wahoo, Suunto o Hammerhead, y por aquí
                vuelve lo que entrena. Es la única vía abierta hoy — el programa
                de desarrolladores de Garmin lleva cerrado desde marzo de 2026.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <IntegracionesCard
                coachKeyConfigurada={coachApiKey() !== null}
                oauthConfigurado={altaOauthHecha()}
                redirectUri={icuRedirectUri()}
                // La web que ve intervals.icu es la del ATLETA, que es la que
                // está desplegada y la que va a abrir su equipo.
                appUrl={athleteAppUrl()}
                logoUrl={logoUrl()}
                politicaUrl={politicaPrivacidadUrl()}
                icuCoachId={ICU_COACH_ID}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reserva" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>En reserva</CardTitle>
              <CardDescription>
                Funciones de planificación que no estás usando. Están guardadas,
                no borradas: salen de tu vista diaria y puedes volver a
                mostrar cualquiera donde estaba.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FuncionesEnReservaCard inicial={funcionesEnReserva} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="account" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Cuenta</CardTitle>
              <CardDescription>
                Información de tu cuenta y opciones de sesión.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AccountCard role={role} emailConfirmed={emailConfirmed} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
