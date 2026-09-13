import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-sm border border-linha-forte bg-superficie px-2.5 py-1 text-base text-texto-forte transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-texto-forte placeholder:text-texto-apagado focus-visible:border-destaque focus-visible:ring-2 focus-visible:ring-destaque/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-alerta aria-invalid:ring-2 aria-invalid:ring-alerta/20 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Input }
