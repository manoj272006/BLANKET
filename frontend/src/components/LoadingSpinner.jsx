export default function LoadingSpinner({ label = 'Loading...', fullScreen = false }) {
  const inner = (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-forest-100 border-t-forest-700" />
      {label && <p className="text-sm font-medium text-ink-500">{label}</p>}
    </div>
  );

  if (fullScreen) {
    return <div className="flex min-h-screen items-center justify-center bg-cream-100">{inner}</div>;
  }
  return inner;
}
