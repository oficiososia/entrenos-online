import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { PanelDeAcceso } from "@/components/auth/panel-de-acceso";

export default function ForgotPasswordPage() {
  return (
    <PanelDeAcceso
      antetitulo="Tu cuenta"
      titulo="Recuperar contraseña"
      descripcion="Introduce tu email y te enviaremos un enlace para restablecer la contraseña."
    >
      <ForgotPasswordForm />
    </PanelDeAcceso>
  );
}
