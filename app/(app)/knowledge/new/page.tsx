import { requireUser, getCurrentProfile } from "@/lib/auth";
import { redirect } from "next/navigation";
import { KnowledgeEditorClient } from "../editor-client";

export default async function NewKnowledgePage() {
  await requireUser();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    redirect("/knowledge");
  }

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
      <KnowledgeEditorClient />
    </div>
  );
}
