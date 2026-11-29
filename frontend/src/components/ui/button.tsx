import type { ComponentProps } from "react"
import { Slot } from "@radix-ui/react-slot"
import { cn } from "@/utilities/cn"

type Props = ComponentProps<"button"> & {
  asChild?: boolean
  variant?: "primary" | "secondary" | "ghost"
}

export function Button({ asChild, variant = "secondary", className, ...props }: Props) {
  const Component = asChild ? Slot : "button"
  return <Component className={cn("btn", "btn-" + variant, className)} {...props} />
}
