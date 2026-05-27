import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton for the grouped grid view of the library. Renders a few group
 * headers each followed by a row of card placeholders.
 */
export function LibraryGroupedGridSkeleton({
  groups = 3,
  cardsPerGroup = 4,
}: {
  groups?: number;
  cardsPerGroup?: number;
}) {
  return (
    <div className="flex flex-col gap-6">
      {Array.from({ length: groups }).map((_, gi) => (
        <section key={gi} className="flex flex-col gap-2">
          <div className="flex items-center gap-2 border-b border-border py-2">
            <Skeleton className="h-6 w-12" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {Array.from({ length: cardsPerGroup }).map((_, ci) => (
              <div
                key={ci}
                className="flex h-40 flex-col gap-3 rounded-lg border border-border bg-card p-4"
              >
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-5 w-5 rounded-full" />
                  <Skeleton className="h-5 w-8" />
                  <Skeleton className="h-5 w-10" />
                </div>
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-[90%]" />
                <Skeleton className="h-3 w-[60%]" />
                <div className="mt-auto flex items-center gap-3 pt-2">
                  <Skeleton className="h-3 w-12" />
                  <Skeleton className="h-3 w-12" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Backwards-compat alias for any leftover import sites. */
export const LibraryTableSkeleton = LibraryGroupedGridSkeleton;
