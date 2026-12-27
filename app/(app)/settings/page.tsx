import * as React from "react";

import { esSuperAdmin, getCurrentProfile, requireCoachPage } from "@/lib/auth";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

import { AccountCard } from "@/components/settings/account-card";
import { EncargoCard } from "@/components/settings/encargo-card";
import { PreferencesCard } from "@/components/settings/preferences-card";
import { ProfileForm } from "@/components/settings/profile-form";
import { VoiceProviderCard } from "@/components/settings/voice-provider-card";
import { FuncionesEnReservaCard } from "@/components/settings/funciones-en-reserva-card";
import { ConexionDeTusAtletas } from "@/components/intervals/conexion-de-tus-atletas";
import { EstadoDeLaImportacion } from "@/components/intervals/estado-de-la-importacion";
import { IntegracionesCard } from "@/components/intervals/integraciones-card";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import {
  altaOauthHecha,
  CONTACTO_ALTAS,
  ICU_ALTA_URL,
  ICU_OAUTH_SCOPES,
  icuRedirectUri,
  logoUrl,
  politicaPrivacidadUrl,
  terminosUrl,
  WEB_DEL_PRODUCTO_URL,
} from "@/lib/intervals/oauth";
import { leerImportacionDeMisAtletas } from "@/lib/intervals/estado-de-la-traida-queries";
import { hoyEnMadrid } from "@/lib/periodization/utils";
import { leerEstadoDelEncargo } from "@/lib/consentimientos/encargo-queries";
import { createClient } from "@/lib/supabase/server";
import type { VoiceProvider } from "@/app/(app)/settings/actions";
import { CabeceraDeMarca } from "@/components/layout/cabecera-de-marca";

export const metadata = {
  title: "Ajustes",
};

// Pestañas en línea (subrayado, 44 px de alto): el activo lo dice la raya.
// El segmentado de iOS (barrido de estilo, 21-dic-2026): antes eran pestañas
// subrayadas grises. Cinco no caben a 375 px: el carril se desliza.
const TAB_CLASS = "flex-none px-3.5 text-[15px]";

const VALID_TABS = ["profile", "preferences", "account", "integraciones", "reserva"];

interface SettingsPageProps {
  /** `?tab=…` — lo usa la vuelta del OAuth para caer en Integraciones. */
  searchParams: Promise<{ tab?: string }>;
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const user = await requireCoachPage();
  const [profile, funcionesEnReserva, encargo, importacion, administraNexo] = await Promise.all([
    getCurrentProfile(),
    leerFuncionesEnReserva(),
    createClient().then((c) => leerEstadoDelEncargo(c, user.id)),
    leerImportacionDeMisAtletas(),
    esSuperAdmin(),
  ]);
  const { tab } = await searchParams;
  const registroHecho = importacion?.registroHecho ?? altaOauthHecha();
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
    // El mismo ancho y relleno que el resto de pantallas (la cabecera de marca
    // quedaba más estrecha y descentrada); lo que se lee va a 3xl dentro.
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-4 px-4 py-4 sm:px-6">
      <CabeceraDeMarca comoH1 compacta titulo="Ajustes" />

      <Tabs defaultValue={defaultTab} className="max-w-3xl">
        {/* Desliza de lado sin barra a la vista (a 375 px no caben las cinco).
            `overflow-y-hidden`: con solo `overflow-x-auto` el área táctil de
            los segmentos desbordaba en vertical y salía una barra con flechas. */}
        <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsTrigger value="profile" className={TAB_CLASS}>Perfil</TabsTrigger>
          <TabsTrigger value="preferences" className={TAB_CLASS}>Apariencia</TabsTrigger>
          <TabsTrigger value="integraciones" className={TAB_CLASS}>Integraciones</TabsTrigger>
          <TabsTrigger value="reserva" className={TAB_CLASS}>En reserva</TabsTrigger>
          <TabsTrigger value="account" className={TAB_CLASS}>Cuenta</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-4 max-w-xl">
          <ProfileForm
            initialDisplayName={initialDisplayName}
            email={email}
          />
        </TabsContent>

        <TabsContent value="preferences" className="mt-4 flex max-w-xl flex-col gap-8">
          <PreferencesCard />
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-semibold text-foreground">Voz</h2>
            <VoiceProviderCard initialValue={voiceProvider} />
          </section>
        </TabsContent>

        <TabsContent value="integraciones" className="mt-4 flex flex-col gap-8">
          <EstadoDeLaImportacion importacion={importacion} hoy={hoyEnMadrid()} />
          {/* El registro de Nexo y sus datos son de quien la administra: a los
              demás ni se les mandan (se decide aquí, en el servidor). */}
          {administraNexo ? (
            <IntegracionesCard
              altaHecha={registroHecho}
              altaUrl={ICU_ALTA_URL}
              redirectUri={icuRedirectUri()}
              permisos={ICU_OAUTH_SCOPES.join(", ")}
              // La web que ve intervals.icu es la del ATLETA, que es la que
              // está desplegada y la que va a abrir su equipo.
              websiteUrl={WEB_DEL_PRODUCTO_URL}
              contacto={CONTACTO_ALTAS}
              logoUrl={logoUrl()}
              politicaUrl={politicaPrivacidadUrl()}
              terminosUrl={terminosUrl()}
            />
          ) : (
            <ConexionDeTusAtletas disponible={registroHecho} />
          )}
        </TabsContent>

        <TabsContent value="reserva" className="mt-4">
          <FuncionesEnReservaCard inicial={funcionesEnReserva} />
        </TabsContent>

        <TabsContent value="account" className="mt-4 max-w-xl">
          <div className="flex flex-col gap-8">
            <AccountCard role={role} emailConfirmed={emailConfirmed} />
            {/* El encargo del tratamiento (art. 28): sin él no se lanzan informes. */}
            <EncargoCard aceptadoAt={encargo?.vigente ? (encargo.ultima?.aceptado_at ?? null) : null} noSePudoLeer={encargo === null} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
