export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-linha p-12 text-center">
      <h1 className="text-lg font-semibold text-texto-forte">{title}</h1>
      <p className="max-w-md text-sm text-texto-suave">{description}</p>
    </div>
  )
}
