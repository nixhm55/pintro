export interface ToastMessage {
  id: number
  text: string
  actionLabel?: string
  onAction?: () => void
}

export interface ToastProps {
  toast: ToastMessage | null
  onDismiss: () => void
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/12 bg-[#161616]/95 px-4 py-2 text-xs font-medium text-neutral-200 shadow-2xl backdrop-blur-md"
    >
      <span>{toast.text}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.()
            onDismiss()
          }}
          className="cursor-pointer rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-black transition-colors hover:bg-neutral-200"
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  )
}
