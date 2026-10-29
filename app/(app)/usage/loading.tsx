import * as React from "react";

import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-8 px-6 py-6">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-24 rounded-[10px]" />
      <Skeleton className="h-56" />
      <Skeleton className="h-64" />
    </div>
  );
}
