import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56" />
          <div className="flex gap-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-24" />
          </div>
        </div>
        <Skeleton className="h-9 w-28 rounded-md" />
      </div>

      {/* Microcycle grid — header row */}
      <div className="overflow-x-auto">
        <div className="min-w-[640px] space-y-2">
          {/* Day-of-week header */}
          <div className="grid grid-cols-8 gap-1">
            <Skeleton className="h-8 w-full rounded" />
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full rounded" />
            ))}
          </div>

          {/* Microcycle rows */}
          {Array.from({ length: 4 }).map((_, row) => (
            <div key={row} className="grid grid-cols-8 gap-1">
              {/* Week label */}
              <Skeleton className="h-16 w-full rounded" />
              {/* 7 day cells */}
              {Array.from({ length: 7 }).map((_, col) => (
                <Skeleton key={col} className="h-16 w-full rounded" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
