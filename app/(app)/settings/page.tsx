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
import type { VoiceProvider } from "@/app/(app)/settings/actions";

export const metadata = {
  title: "Ajustes",
};

export default async function SettingsPage() {
  const user = await requireUser();
  const profile = await getCurrentProfile();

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
          Gestiona tu perfil, preferencias y cuenta.
        </p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Perfil</TabsTrigger>
          <TabsTrigger value="preferences">Preferencias</TabsTrigger>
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
              <CardTitle>Preferencias</CardTitle>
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
