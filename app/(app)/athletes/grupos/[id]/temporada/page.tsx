import { notFound, redirect } from "next/navigation";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * `/athletes/grupos/[id]/temporada` — el mapa de temporada del grupo vive
 * desde el 15-oct-2026 en su ficha, pestaña Temporada (`?tab=temporada`):
 * aquí solo se redirige, conservando `?plan=` y `?nuevo=1`.
 */
export default async function TemporadaDelGrupoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ plan?: string; nuevo?: string }>;
}) {
  const { id } = await params;
  const { plan, nuevo } = await searchParams;
  if (!UUID.test(id)) notFound();
  const p = new URLSearchParams({ tab: "temporada" });
  if (plan && UUID.test(plan)) p.set("plan", plan);
  if (nuevo === "1") p.set("nuevo", "1");
  redirect(`/athletes/grupos/${id}?${p.toString()}`);
}
