"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  deleteConversation,
  renameConversation,
} from "@/app/(app)/chat/actions";

interface ChatHeaderProps {
  conversationId: string;
  title: string | null;
}

export function ChatHeader({ conversationId, title }: ChatHeaderProps) {
  const router = useRouter();
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [draftTitle, setDraftTitle] = React.useState(title ?? "");
  const [pending, startTransition] = React.useTransition();

  function openRename() {
    setDraftTitle(title ?? "");
    setRenameOpen(true);
  }

  return (
    <>
      <div className="flex h-[var(--header-height,56px)] shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-sm font-semibold text-foreground">
            {title?.trim() || "Conversación sin título"}
          </h1>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label="Opciones">
                <MoreHorizontal className="size-4" aria-hidden />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={openRename}>
              <Pencil className="size-4" aria-hidden />
              Renombrar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="size-4" aria-hidden />
              Borrar conversación
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Rename dialog */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renombrar conversación</DialogTitle>
            <DialogDescription>
              Elige un título corto que te ayude a encontrarla.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="p. ej. Planificar microciclo Marta"
            maxLength={120}
            autoFocus
          />
          <DialogFooter>
            <DialogClose
              render={
                <Button variant="ghost" disabled={pending}>
                  Cancelar
                </Button>
              }
            />
            <Button
              disabled={pending || draftTitle.trim().length === 0}
              onClick={() => {
                startTransition(async () => {
                  const result = await renameConversation(
                    conversationId,
                    draftTitle.trim(),
                  );
                  if (result.ok) {
                    toast.success("Conversación renombrada.");
                    router.refresh();
                    setRenameOpen(false);
                  } else {
                    toast.error(result.error);
                  }
                });
              }}
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar esta conversación?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se borrarán también todos los
              mensajes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                startTransition(async () => {
                  const result = await deleteConversation(conversationId);
                  if (result.ok) {
                    toast.success("Conversación borrada.");
                    setDeleteOpen(false);
                    router.push("/chat");
                  } else {
                    toast.error(result.error);
                  }
                });
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
