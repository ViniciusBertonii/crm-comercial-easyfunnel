export default function Loading() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-linha p-4">
            <div className="h-3 w-20 animate-pulse rounded bg-superficie-2" />
            <div className="h-7 w-28 animate-pulse rounded bg-superficie-2" />
            <div className="h-3 w-16 animate-pulse rounded bg-superficie-2" />
          </div>
        ))}
      </div>
      <div className="h-72 w-full animate-pulse rounded-lg border border-linha bg-superficie-2" />
      <div className="h-56 w-full animate-pulse rounded-lg border border-linha bg-superficie-2" />
    </div>
  )
}
