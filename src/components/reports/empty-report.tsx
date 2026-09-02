export function EmptyReport({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-200 p-12 text-center">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <p className="max-w-md text-sm text-gray-500">{description}</p>
    </div>
  )
}
