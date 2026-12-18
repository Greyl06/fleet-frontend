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
      <p role="status" className="text-sm text-muted-foreground">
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
        <span>
          Couldn't load {what}: {state.message} The list below may be incomplete.
        </span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }
  return null;
}
