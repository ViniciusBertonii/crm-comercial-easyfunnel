export default function Loading() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-24 animate-pulse rounded bg-superficie-2" />
        <div className="h-4 w-72 animate-pulse rounded bg-superficie-2" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-lg border border-linha p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="h-4 w-28 animate-pulse rounded bg-superficie-2" />
                <div className="h-3 w-20 animate-pulse rounded bg-superficie-2" />
              </div>
              <div className="h-5 w-16 animate-pulse rounded-sm bg-superficie-2" />
            </div>
            <div className="h-2 w-full animate-pulse rounded-sm bg-superficie-2" />
            <div className="h-3 w-40 animate-pulse rounded bg-superficie-2" />
          </div>
        ))}
      </div>
    </div>
  )
}
