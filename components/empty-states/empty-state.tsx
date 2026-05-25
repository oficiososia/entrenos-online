"use client";

import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export interface EmptyStateAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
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
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  children,
  className,
}: EmptyStateProps) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <Icon
          className="size-8 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-[18px] font-semibold leading-snug text-foreground">
          {title}
        </p>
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
