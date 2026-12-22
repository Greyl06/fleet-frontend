/** Shown while a route's code chunk loads. Invisible for the first 150ms so fast loads never flash. */
export function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center h-full min-h-[200px]" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 animate-delayed-reveal">
        <div
          aria-hidden="true"
          className="h-7 w-7 rounded-full border-2 border-primary border-t-transparent animate-spin [animation-duration:700ms]"
        />
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    </div>
  );
}
