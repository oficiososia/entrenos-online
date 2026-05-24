import Link from "next/link";
import { Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function RegisterPage() {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-5 text-muted-foreground" aria-hidden />
          Registro por invitación
        </CardTitle>
        <CardDescription>
          Entrenos Online es una plataforma cerrada. El acceso se gestiona por
          invitación del administrador.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Si ya te han invitado, revisa tu bandeja de entrada y pulsa el enlace
          del email para activar la cuenta. Después podrás iniciar sesión con tu
          contraseña.
        </p>
        <Button render={<Link href="/login">Volver al inicio de sesión</Link>} />
      </CardContent>
    </Card>
  );
}
