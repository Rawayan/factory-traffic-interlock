
interface ErrorBannerProps {
  message: string | null;
  onDismiss: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  if (!message) {
    return null;
  }

  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded px-2 text-xs font-semibold uppercase tracking-wide text-red-300 hover:bg-red-900/40"
      >
        Dismiss
      </button>
    </div>
  );
}
