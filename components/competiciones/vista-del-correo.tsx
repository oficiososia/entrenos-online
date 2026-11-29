"use client";

/**
 * EL CORREO TAL COMO LO RECIBIRÁ LA PERSONA, antes de entregar: remitente,
 * destinatario y asunto encima, y el cuerpo (el HTML de
 * `lib/preparacion-carrera/correo-html.ts`, que sale del mismo `Correo` de
 * `correo.ts`) en un `<iframe srcDoc>` sin scripts. Solo se ve: el envío real
 * es de la fase 4. Lo monta la revisión (`revision.tsx`).
 */
import type { CorreoParaVer } from "@/lib/preparacion-carrera/correo-html";

export function VistaDelCorreo({ correo }: { correo: CorreoParaVer }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full text-sm">
        <tbody>
          {(
            [
              ["De", correo.de],
              ["Para", correo.para],
              ["Asunto", correo.asunto],
            ] as const
          ).map(([k, v]) => (
            <tr key={k} className="border-b border-border">
              <th scope="row" className="w-20 px-3 py-2 text-left font-medium text-muted-foreground">
                {k}
              </th>
              <td className={k === "Asunto" ? "px-3 py-2 font-semibold" : "px-3 py-2"}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <iframe title="Correo" srcDoc={correo.html.replace("<head>", '<head><base target="_blank">')} sandbox="allow-popups allow-popups-to-escape-sandbox" className="block h-[640px] w-full border-0" />
    </div>
  );
}
