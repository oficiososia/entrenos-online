"use client";

/**
 * EL CORREO TAL COMO LO RECIBIRÁ LA PERSONA, antes de entregar: remitente,
 * destinatario y asunto encima, y el cuerpo (el HTML de
 * `lib/preparacion-carrera/correo-html.ts`, que sale del mismo `Correo` de
 * `correo.ts`) en un `<iframe srcDoc>` sin scripts, que crece con el correo.
 * «Texto» enseña la versión en texto plano que va con él (los clientes que
 * no pintan HTML): el mismo contenido. Solo se ve: el envío real es de la
 * fase 4. Lo monta la revisión (`revision.tsx`).
 */
import * as React from "react";

import { OptionButton } from "@/components/athletes/athlete-fields";
import type { CorreoParaVer } from "@/lib/preparacion-carrera/correo-html";

export function VistaDelCorreo({ correo }: { correo: CorreoParaVer }) {
  const [ver, setVer] = React.useState<"html" | "texto">("html");
  const marco = React.useRef<HTMLIFrameElement>(null);
  const [alto, setAlto] = React.useState(0);
  const medir = () => {
    const d = marco.current?.contentDocument;
    if (d) setAlto(d.documentElement.scrollHeight);
  };
  return (
    <div className="flex flex-col gap-2">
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
                <td className={k === "Asunto" ? "break-words px-3 py-2 font-semibold" : "break-all px-3 py-2"}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {ver === "html" ? (
          <iframe
            ref={marco}
            title="Correo"
            srcDoc={correo.html.replace("<head>", '<head><base target="_blank">')}
            sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            onLoad={medir}
            className="block w-full border-0"
            style={{ height: alto || 900 }}
          />
        ) : (
          <pre className="whitespace-pre-wrap break-words bg-muted/30 px-4 py-3 font-mono text-[13px] leading-relaxed text-foreground">{correo.texto}</pre>
        )}
      </div>
      <div role="radiogroup" aria-label="Formato del correo" className="flex flex-wrap gap-1.5">
        <OptionButton selected={ver === "html"} onClick={() => setVer("html")} className="min-h-11 px-4 text-sm">
          Como se ve
        </OptionButton>
        <OptionButton selected={ver === "texto"} onClick={() => setVer("texto")} className="min-h-11 px-4 text-sm">
          Texto
        </OptionButton>
      </div>
    </div>
  );
}
