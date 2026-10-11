/**
 * Route handler de cierre de sesión: hace `signOut` en Supabase (SSR, limpia las
 * cookies) y redirige a /login. Acepta POST y GET.
 *
 * Lo llama lib/auth/logout-form.ts, que envía un `<form>` POST real a `/logout`
 * (usado desde components/auth/account-menu-content.tsx, components/settings/account-card.tsx
 * y components/layout/command-palette.tsx).
 */

import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

async function handle(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/login", request.url), {
    status: 303,
  });
}

export async function POST(request: NextRequest) {
  return handle(request);
}

export async function GET(request: NextRequest) {
  return handle(request);
}
