import { getOrCreateLibraryConversation } from "@/lib/ai/library-conversation";
import { LibraryWorkspace } from "@/components/library/library-workspace";

export default async function LibraryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { conversationId, initialMessages } =
    await getOrCreateLibraryConversation();

  return (
    <LibraryWorkspace
      conversationId={conversationId}
      initialMessages={initialMessages}
    >
      {children}
    </LibraryWorkspace>
  );
}
