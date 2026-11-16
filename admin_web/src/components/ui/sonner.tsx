import { Toaster as Sonner, type ToasterProps } from "sonner"
import {
  IoAlertCircleOutline,
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
  IoInformationCircleOutline,
  IoReloadOutline,
} from "react-icons/io5"

// Chỉ có giao diện sáng, nên không dùng next-themes.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      icons={{
        success: <IoCheckmarkCircleOutline className="size-4" />,
        info: <IoInformationCircleOutline className="size-4" />,
        warning: <IoAlertCircleOutline className="size-4" />,
        error: <IoCloseCircleOutline className="size-4" />,
        loading: <IoReloadOutline className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
