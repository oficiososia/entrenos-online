import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-6 py-6">
      {/* Heading */}
      <Skeleton className="h-8 w-24" />

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border pb-0">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-t-md" />
        ))}
      </div>

      {/* Form cards */}
      {Array.from({ length: 2 }).map((_, card) => (
        <div key={card} className="rounded-lg border border-border p-6 space-y-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-64" />
          <div className="space-y-3 pt-2">
            {Array.from({ length: 3 }).map((_, field) => (
              <div key={field} className="space-y-1">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-9 w-full max-w-sm rounded-md" />
              </div>
            ))}
          </div>
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>
      ))}
    </div>
  );
}
