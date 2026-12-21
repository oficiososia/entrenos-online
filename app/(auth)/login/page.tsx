import { LoginForm } from "@/components/auth/login-form";
import { PanelDeAcceso } from "@/components/auth/panel-de-acceso";

export default function LoginPage() {
  return (
    <PanelDeAcceso
      antetitulo="Entrenadores"
      titulo="Iniciar sesión"
      descripcion="Entra en tu panel para planificar la temporada y seguir a tus atletas."
    >
      <LoginForm />
    </PanelDeAcceso>
  );
}
