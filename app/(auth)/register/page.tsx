import Link from "next/link";
import { ArrowRight, Lock, MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PanelDeAcceso, claseBotonDeAcceso } from "@/components/auth/panel-de-acceso";

export default function RegisterPage() {
  return (
    <PanelDeAcceso
      antetitulo="Por invitación"
      icono={<Lock className="size-3" aria-hidden />}
      titulo="Registro por invitación"
      descripcion="Entrenos Online es una plataforma cerrada. El acceso se gestiona por invitación del administrador."
    >
      <div className="flex flex-col gap-5">
        <div className="flex gap-3 rounded-[18px] bg-background px-4 py-3.5">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-acento" aria-hidden />
          <p className="m-0 text-sm leading-relaxed text-muted-foreground">
            Si ya te han invitado, revisa tu bandeja de entrada y pulsa el
            enlace del email para activar la cuenta. Después podrás iniciar
            sesión con tu contraseña.
          </p>
        </div>
        <Button
          className={claseBotonDeAcceso}
          render={
            <Link href="/login">
              Volver al inicio de sesión
              <ArrowRight className="boton-lupa-icono size-4" aria-hidden />
            </Link>
          }
        />
      </div>
    </PanelDeAcceso>
  );
}
