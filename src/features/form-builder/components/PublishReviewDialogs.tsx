import { AlertCircle, ArrowRight, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { FormVersionChange } from '../versionDiff';
import type { PublishProblem, PublishProblemTarget } from '../publishProblems';

export function VersionChangeList({ changes }: { changes: FormVersionChange[] }) {
  return (
    <ul className="space-y-1.5 text-xs text-muted-foreground">
      {changes.map((change, index) => (
        <li key={`${change.kind}-${change.path}-${index}`} className="flex items-start gap-1.5">
          <span className="font-semibold text-foreground capitalize">{change.action}</span>
          <span>
            {change.kind}{' '}
            <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px] text-foreground">
              {change.path}
            </code>
          </span>
          {change.details && change.details.length > 0 && (
            <span className="text-muted-foreground">({change.details.join(', ')})</span>
          )}
        </li>
      ))}
    </ul>
  );
}

const TARGET_LABEL: Record<PublishProblemTarget['kind'], string> = {
  field: 'Show field',
  section: 'Show section',
  workflow: 'Open workflow',
};

export function PublishProblemsDialog({
  problems,
  onClose,
  onShow,
}: {
  problems: PublishProblem[];
  onClose: () => void;
  onShow: (target: PublishProblemTarget) => void;
}) {
  return (
    <Dialog open={problems.length > 0} onOpenChange={(open) => !open && onClose()}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-destructive" aria-hidden="true" />
          {problems.length === 1
            ? 'Fix 1 problem before publishing'
            : `Fix ${problems.length} problems before publishing`}
        </DialogTitle>
        <DialogDescription>
          Nothing was published. The draft is saved; correct these and publish again.
        </DialogDescription>
      </DialogHeader>
      <ol className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
        {problems.map((problem, index) => (
          <li
            key={`${index}:${problem.message}`}
            className="flex items-start justify-between gap-3 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs"
          >
            <span className="text-foreground">{problem.message}</span>
            {problem.target && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 shrink-0 gap-1 text-[11px]"
                onClick={() => onShow(problem.target!)}
              >
                {TARGET_LABEL[problem.target.kind]}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ol>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

export function PublishReviewDialog({
  open,
  onOpenChange,
  onConfirm,
  changes,
  liveVersion,
  isLoading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  changes: FormVersionChange[];
  /** The version requesters use today; null when nothing has been published yet. */
  liveVersion: number | null;
  isLoading?: boolean;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      variant="primary"
      icon={Send}
      isLoading={isLoading}
      title={liveVersion === null ? 'Publish the first version?' : 'Publish these changes?'}
      description={
        liveVersion === null
          ? 'Requesters will start using this form as soon as it is published.'
          : `New requests will use this version instead of live v${liveVersion}. Requests already submitted keep the version they were filed on.`
      }
      confirmText="Publish"
    >
      {liveVersion !== null &&
        (changes.length === 0 ? (
          <p className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            No differences from live v{liveVersion} were found.
          </p>
        ) : (
          <div className="max-h-[40vh] overflow-y-auto rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
            <p className="mb-1.5 text-xs font-semibold text-foreground">
              {changes.length === 1 ? '1 change' : `${changes.length} changes`} compared with live v
              {liveVersion}
            </p>
            <VersionChangeList changes={changes} />
          </div>
        ))}
    </ConfirmDialog>
  );
}
