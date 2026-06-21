import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="w-full px-4 py-4 sm:px-6">
      {/* Header */}
      <div className="mb-4 flex flex-col gap-3 border-b pb-4">
        <div className="flex items-start justify-between">
          <div>
            <Skeleton className="h-7 w-44" />
            <Skeleton className="mt-2 h-4 w-72" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>
        {/* Horizontal type switcher */}
        <Skeleton className="h-9 w-80" />
      </div>

      {/* Content — full width */}
      <div className="w-full min-w-0">
        <div className="mb-3 flex gap-4 border-b pb-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-20" />
          ))}
        </div>
        <div className="overflow-hidden rounded-md border">
          <div className="space-y-2 p-4">
            <Skeleton className="h-8 w-full" />
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
