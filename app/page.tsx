import Link from "next/link";
import { Button } from "@/components/ui/button";
import { NexoLogo } from "@/components/brand/nexo-logo";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <h1>
        <NexoLogo size={48} />
      </h1>
      <p className="max-w-md text-lg text-muted-foreground">
        Planifica tus entrenamientos y sigue tu progreso.
      </p>
      <div className="flex gap-3">
        <Button render={<Link href="/login">Empezar</Link>} />
        <Button
          variant="outline"
          render={<Link href="/dashboard">Mi panel</Link>}
        />
      </div>
    </main>
  );
}
