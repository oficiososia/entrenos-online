import { LibraryGroupedGridSkeleton } from "@/components/library/library-table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col">
      <div className="mx-auto w-full max-w-screen-2xl px-6 py-6">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="mt-2 h-4 w-48" />
      </div>
      <div className="sticky top-[var(--header-height)] z-20 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-3 px-6 py-3">
          <Skeleton className="h-8 w-80" />
          <Skeleton className="h-6 w-full max-w-xl" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-screen-2xl px-6 py-4">
        <LibraryGroupedGridSkeleton groups={3} cardsPerGroup={4} />
      </div>
    </div>
  );
}
