import { Button } from '@/components/ui/button';

export type LoadState = { status: 'loading' | 'ready' | 'error'; message?: string };

/** Loading line, or an error banner with Retry, shown above a list that comes from the server. */
export function DataLoadNotice({
  state,
  what,
  onRetry,
}: {
  state: LoadState;
  what: string;
  onRetry: () => void;
}) {
  if (state.status === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 rounded-full border-2 border-muted-foreground/60 border-t-transparent animate-spin [animation-duration:700ms]"
        />
        Loading {what}…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        <span className="min-w-0">
          <strong className="font-semibold">Couldn't load {what}.</strong> {state.message} The list
          below may be incomplete.
        </span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }
  return null;
}
