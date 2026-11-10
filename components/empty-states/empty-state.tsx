"use client";

import * as React from "react";
import Link from "next/link";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export interface EmptyStateAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface EmptyStateProps {
  /** Pass a rendered icon node, e.g. `<MapPin className="size-8 text-muted-foreground" />` */
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  /** El título es el `h1` de la página cuando el estado vacío ES la página (404). */
  titleAs?: "p" | "h1";
  /** Optional extra content rendered between description and actions. */
  children?: React.ReactNode;
  className?: string;
}

function renderAction(
  action: EmptyStateAction | undefined,
  variant: "default" | "outline",
) {
  if (!action) return null;
  if (action.href) {
    return (
      <Button variant={variant} render={<Link href={action.href} />}>
        {action.label}
      </Button>
    );
  }
  return (
    <Button variant={variant} onClick={action.onClick} type="button">
      {action.label}
    </Button>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  children,
  className,
  titleAs: Titulo = "p",
}: EmptyStateProps) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        {icon}
        <Titulo className="text-[18px] font-semibold leading-snug text-foreground">
          {title}
        </Titulo>
        {description ? (
          <p className="max-w-md text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
        {children}
        {action || secondaryAction ? (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {renderAction(action, "default")}
            {renderAction(secondaryAction, "outline")}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
