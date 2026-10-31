import { requireCoachPage, getCurrentProfile } from "@/lib/auth";
import { redirect } from "next/navigation";
import { KnowledgeEditorClient } from "../editor-client";
import { getMethodologyOptions } from "../knowledge-actions";

export default async function NewKnowledgePage() {
  await requireCoachPage();
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "coach" && profile.role !== "admin")) {
    redirect("/knowledge");
  }

  const methodologies = await getMethodologyOptions();

  return (
    <div className="w-full h-full flex flex-col min-h-0 px-4 py-4 sm:px-6 overflow-hidden">
      <KnowledgeEditorClient methodologies={methodologies} />
    </div>
  );
}
