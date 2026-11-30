/**
 * LA PESTAÑA «CHAT» DEL EXPEDIENTE (decisión P-2 del dueño, 29-nov): el hilo
 * de «Pregúntale a tu carrera» que su atleta tuvo en Nexo sobre ESTE informe,
 * en tabla densa (cuándo, quién, qué). Solo lo POSTERIOR a que el atleta
 * aceptara la política nueva (lo filtra la RLS, migración 20261129130000;
 * `lib/preparacion-carrera/chat-del-atleta.ts`). La pregunta de salud sale
 * sin texto: Nexo no lo guarda. Lo que redactó la IA va marcado «IA» y, para
 * las máquinas, `data-ai-generated` (RIA art. 50.2). Bajo cada respuesta, sus
 * citas como se guardaron, con la regla y su grado: él sí los ve (al atleta,
 * Nexo le dice «Tu informe»).
 *
 * Sin estado ni efectos: la pinta la página en el servidor y la revisión
 * (`revision.tsx`) la enseña en su pestaña.
 */
import { cn } from "@/lib/utils";
import type { AutorDelMensaje, LecturaDelChat } from "@/lib/preparacion-carrera/chat-del-atleta";

import { fmtMomento } from "./etiquetas";

const AUTOR: Record<AutorDelMensaje, string> = { atleta: "Atleta", ia: "IA", reglas: "Reglas" };

export function ChatDelAtleta({ lectura }: { lectura: LecturaDelChat }) {
  return (
    <section aria-labelledby="t-chat" className="flex flex-col gap-2">
      <h2 id="t-chat" className="text-base font-semibold">
        Chat
      </h2>
      {!lectura.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          {lectura.sinActivar ? "Falta activar el chat en la base." : "No se pudo leer el chat."}
        </p>
      ) : lectura.mensajes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin mensajes desde que aceptó la política nueva.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2 font-medium">Cuándo</th>
                <th scope="col" className="px-2 py-2 font-medium">Quién</th>
                <th scope="col" className="px-2 py-2 font-medium">Mensaje</th>
              </tr>
            </thead>
            <tbody>
              {lectura.mensajes.map((m) => (
                <tr key={m.id} className="border-t border-border align-top" {...(m.autor === "ia" ? { "data-ai-generated": "true" } : {})}>
                  <td className="whitespace-nowrap px-2 py-1.5 text-xs tabular-nums">{fmtMomento(m.at)}</td>
                  <td className={cn("px-2 py-1.5 text-xs", m.autor === "atleta" && "font-medium")}>{AUTOR[m.autor]}</td>
                  <td className={cn("whitespace-pre-line px-2 py-1.5", m.deSalud && "italic text-muted-foreground")}>
                    {m.deSalud ? "Pregunta de salud (sin texto)" : m.texto}
                    {m.citas.length > 0 ? <span className="mt-1 block font-mono text-[11px] text-muted-foreground">{m.citas.join(" · ")}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
