import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-sm border border-linha-forte bg-superficie px-2.5 py-2 text-base text-texto-forte transition-colors outline-none placeholder:text-texto-apagado focus-visible:border-destaque focus-visible:ring-2 focus-visible:ring-destaque/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-alerta aria-invalid:ring-2 aria-invalid:ring-alerta/20 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
