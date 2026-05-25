"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { createConversation } from "@/app/(app)/chat/actions";

interface NewConversationButtonProps {
  variant?:
    | "default"
    | "outline"
    | "secondary"
    | "ghost"
    | "destructive"
    | "link";
  size?: "default" | "xs" | "sm" | "lg" | "icon" | "icon-sm" | "icon-lg" | "icon-xs";
  children?: React.ReactNode;
}

export function NewConversationButton({
  variant = "default",
  size = "default",
  children,
}: NewConversationButtonProps) {
  const [pending, startTransition] = React.useTransition();

  return (
    <Button
      variant={variant}
      size={size}
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await createConversation();
          // createConversation redirects on success; result only returned on error.
          if (result && result.ok === false) {
            toast.error(result.error);
          }
        });
      }}
    >
      {children ?? (
        <>
          <Plus className="size-4" aria-hidden />
          Nueva conversación
        </>
      )}
    </Button>
  );
}
