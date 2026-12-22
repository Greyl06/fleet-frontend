import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FormLayout } from '../types';
import type { FormStep } from '../layout';
import { scrollBehavior } from '@/lib/motion';

type StepError = { path: string; message: string };

interface FormLayoutShellProps {
  layout: Required<FormLayout>;
  steps: FormStep[];
  stepErrors: StepError[][];
  renderStep: (step: FormStep) => React.ReactNode;
  /** Wizard review step body; receives a callback to jump back to a step. */
  renderReview: (steps: FormStep[], goToStep: (index: number) => void) => React.ReactNode;
  /** The submit bar. In wizard mode it shows only on the final step. */
  footer: React.ReactNode;
  /** Incremented by the renderer each time a submit is blocked by errors. */
  failedSubmitCount: number;
  /** Notifies the user when the wizard blocks Next. */
  onStepBlocked?: (message: string, errors: StepError[]) => void;
}

function scrollIntoViewSafe(element: HTMLElement | null) {
  if (element && typeof element.scrollIntoView === 'function') {
    element.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  }
}

function StepErrorList({ errors }: { errors: StepError[] }) {
  if (errors.length === 0) return null;
  return (
    <div
      role="alert"
      className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertCircle className="h-4 w-4 shrink-0" />
        {errors.length === 1
          ? '1 item on this step needs attention'
          : `${errors.length} items on this step need attention`}
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-9">
        {errors.slice(0, 6).map((error) => (
          <li key={`${error.path}:${error.message}`}>{error.message}</li>
        ))}
        {errors.length > 6 && <li>…and {errors.length - 6} more</li>}
      </ul>
    </div>
  );
}

function StatusDot({ errorCount, done }: { errorCount: number; done: boolean }) {
  if (errorCount > 0)
    return (
      <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-bold text-destructive-foreground">
        {errorCount}
      </span>
    );
  if (done) return <Check className="ml-1.5 h-3.5 w-3.5 text-success" />;
  return null;
}

// ---------------------------------------------------------------------------
// Wizard
// ---------------------------------------------------------------------------

function WizardLayout({
  layout,
  steps,
  stepErrors,
  renderStep,
  renderReview,
  footer,
  failedSubmitCount,
  onStepBlocked,
}: FormLayoutShellProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const hasReview = layout.showReviewStep;
  const totalSteps = steps.length + (hasReview ? 1 : 0);
  const [active, setActive] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [blockedStep, setBlockedStep] = useState<number | null>(null);
  const [flagErrors, setFlagErrors] = useState(false);
  const lastFailedSubmit = useRef(failedSubmitCount);
  // Back/Next/step clicks move focus to the new step's heading so keyboard and screen-reader
  // users land at the top of the step instead of on a button that may no longer exist.
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusStepOnChange = useRef(false);

  const activeIndex = Math.min(active, Math.max(totalSteps - 1, 0));
  const isReview = hasReview && activeIndex === steps.length;
  const isLast = activeIndex === totalSteps - 1;
  const labels = [...steps.map((step) => step.title), ...(hasReview ? ['Review & Submit'] : [])];

  const goTo = (index: number) => {
    focusStepOnChange.current = true;
    setActive(index);
    setBlockedStep(null);
    scrollIntoViewSafe(containerRef.current);
  };

  useEffect(() => {
    if (!focusStepOnChange.current) return;
    focusStepOnChange.current = false;
    stepHeadingRef.current?.focus({ preventScroll: true });
  }, [activeIndex]);

  const firstErrorStep = stepErrors.findIndex((errors) => errors.length > 0);

  // A blocked final submit sends the user to the first step with problems.
  useEffect(() => {
    if (failedSubmitCount === lastFailedSubmit.current) return;
    lastFailedSubmit.current = failedSubmitCount;
    if (firstErrorStep >= 0) {
      setFlagErrors(true);
      setActive(firstErrorStep);
      setBlockedStep(firstErrorStep);
      scrollIntoViewSafe(containerRef.current);
    }
  }, [failedSubmitCount, firstErrorStep]);

  const next = () => {
    const errors = stepErrors[activeIndex] ?? [];
    if (errors.length > 0) {
      setBlockedStep(activeIndex);
      setFlagErrors(true);
      onStepBlocked?.(errors[0].message, errors);
      return;
    }
    const target = Math.min(activeIndex + 1, totalSteps - 1);
    setFurthest((current) => Math.max(current, target));
    goTo(target);
  };

  const canJumpTo = (index: number) => index <= furthest;

  return (
    <div ref={containerRef} className="space-y-5 scroll-mt-24">
      {layout.showProgress && totalSteps > 1 && (
        <nav
          aria-label="Form progress"
          className="rounded-2xl border border-border/70 bg-card/80 p-3 sm:p-4"
        >
          {/* Compact header for phones */}
          <div className="sm:hidden space-y-2">
            <p className="text-xs font-semibold text-foreground">
              Step {activeIndex + 1} of {totalSteps} · {labels[activeIndex]}
            </p>
            <div className="h-1.5 w-full rounded-full bg-muted">
              <div
                className="h-1.5 rounded-full bg-primary transition-[width] duration-200 ease-out"
                style={{ width: `${((activeIndex + 1) / totalSteps) * 100}%` }}
              />
            </div>
          </div>
          <ol className="hidden sm:flex items-center gap-2">
            {labels.map((label, index) => {
              const done = index < activeIndex || (index <= furthest && index !== activeIndex);
              const current = index === activeIndex;
              const hasErrors =
                flagErrors &&
                index < steps.length &&
                index <= Math.max(furthest, activeIndex) &&
                (stepErrors[index]?.length ?? 0) > 0;
              return (
                <li key={label} className="flex flex-1 items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => canJumpTo(index) && goTo(index)}
                    disabled={!canJumpTo(index)}
                    aria-current={current ? 'step' : undefined}
                    className={`flex items-center gap-2 min-w-0 rounded-lg px-1.5 py-1 text-left transition-colors ${
                      canJumpTo(index) ? 'hover:bg-muted/60' : 'cursor-not-allowed opacity-60'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        hasErrors
                          ? 'border-destructive bg-destructive/10 text-destructive'
                          : current
                            ? 'border-primary bg-primary text-primary-foreground'
                            : done
                              ? 'border-primary/60 bg-primary/10 text-primary'
                              : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      {done && !current && !hasErrors ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span
                      className={`truncate text-xs ${
                        current ? 'font-bold text-foreground' : 'font-medium text-muted-foreground'
                      }`}
                    >
                      {label}
                    </span>
                  </button>
                  {index < labels.length - 1 && (
                    <span
                      aria-hidden
                      className={`h-px flex-1 min-w-3 ${index < activeIndex ? 'bg-primary/60' : 'bg-border'}`}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <h2 ref={stepHeadingRef} tabIndex={-1} className="sr-only">
        Step {activeIndex + 1} of {totalSteps}: {labels[activeIndex]}
      </h2>

      {blockedStep === activeIndex && !isReview && (
        <StepErrorList errors={stepErrors[activeIndex] ?? []} />
      )}

      {isReview ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            Review your request before submitting
          </div>
          {renderReview(steps, goTo)}
        </div>
      ) : (
        steps[activeIndex] && renderStep(steps[activeIndex])
      )}

      {isLast ? (
        <div className="space-y-3">
          {activeIndex > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => goTo(activeIndex - 1)}
              className="gap-1.5"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          )}
          {footer}
        </div>
      ) : (
        <div className="sticky bottom-4 z-20 flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card/95 p-3 sm:p-4 shadow-lg backdrop-blur-md">
          <Button
            type="button"
            variant="outline"
            onClick={() => goTo(activeIndex - 1)}
            disabled={activeIndex === 0}
            className="gap-1.5"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <span className="hidden sm:block text-xs text-muted-foreground">
            Step {activeIndex + 1} of {totalSteps}
          </span>
          <Button type="button" onClick={next} className="gap-1.5 font-semibold">
            <span>Next: {labels[activeIndex + 1]}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

function TabsLayout({
  steps,
  stepErrors,
  renderStep,
  footer,
  failedSubmitCount,
}: FormLayoutShellProps) {
  const [active, setActive] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const lastFailedSubmit = useRef(failedSubmitCount);
  const activeIndex = Math.min(active, Math.max(steps.length - 1, 0));
  const firstErrorStep = stepErrors.findIndex((errors) => errors.length > 0);

  useEffect(() => {
    if (failedSubmitCount === lastFailedSubmit.current) return;
    lastFailedSubmit.current = failedSubmitCount;
    setShowErrors(true);
    if (firstErrorStep >= 0) setActive(firstErrorStep);
  }, [failedSubmitCount, firstErrorStep]);

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Form sections"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-border/70 bg-card/80 p-1.5"
      >
        {steps.map((step, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={step.id}
              type="button"
              role="tab"
              id={`${step.id}-tab`}
              aria-selected={selected}
              aria-controls={`${step.id}-panel`}
              onClick={() => setActive(index)}
              className={`flex shrink-0 items-center rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                selected
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
              }`}
            >
              <span className="mr-1.5 text-[11px] opacity-70">{index + 1}.</span>
              {step.title}
              {showErrors && <StatusDot errorCount={stepErrors[index]?.length ?? 0} done={false} />}
            </button>
          );
        })}
      </div>
      {steps[activeIndex] && (
        <div
          role="tabpanel"
          id={`${steps[activeIndex].id}-panel`}
          aria-labelledby={`${steps[activeIndex].id}-tab`}
          className="space-y-4"
        >
          {showErrors && <StepErrorList errors={stepErrors[activeIndex] ?? []} />}
          {renderStep(steps[activeIndex])}
        </div>
      )}
      {footer}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Accordion
// ---------------------------------------------------------------------------

function AccordionLayout({
  steps,
  stepErrors,
  renderStep,
  footer,
  failedSubmitCount,
}: FormLayoutShellProps) {
  const [open, setOpen] = useState<number | null>(0);
  const [showErrors, setShowErrors] = useState(false);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const lastFailedSubmit = useRef(failedSubmitCount);
  const firstErrorStep = stepErrors.findIndex((errors) => errors.length > 0);

  useEffect(() => {
    if (failedSubmitCount === lastFailedSubmit.current) return;
    lastFailedSubmit.current = failedSubmitCount;
    setShowErrors(true);
    if (firstErrorStep >= 0) setOpen(firstErrorStep);
  }, [failedSubmitCount, firstErrorStep]);

  const toggle = (index: number) => {
    setOpen((current) => (current === index ? null : index));
    setVisited((current) => new Set(current).add(index));
  };

  return (
    <div className="space-y-3">
      {steps.map((step, index) => {
        const expanded = open === index;
        const errors = stepErrors[index] ?? [];
        const complete = errors.length === 0;
        return (
          <div
            key={step.id}
            className={`rounded-2xl border bg-card/80 transition-colors ${
              expanded ? 'border-primary/40' : 'border-border/70'
            }`}
          >
            <h3>
              <button
                type="button"
                id={`${step.id}-header`}
                aria-expanded={expanded}
                aria-controls={`${step.id}-body`}
                onClick={() => toggle(index)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 sm:px-5 text-left"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                      complete && visited.has(index)
                        ? 'border-success/50 bg-success/10 text-success'
                        : showErrors && !complete
                          ? 'border-destructive bg-destructive/10 text-destructive'
                          : 'border-border bg-background text-muted-foreground'
                    }`}
                  >
                    {complete && visited.has(index) ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  <span className="truncate text-sm font-semibold text-foreground">
                    {step.title}
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-[11px] ${
                      complete
                        ? 'text-success'
                        : showErrors
                          ? 'text-destructive'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {complete
                      ? 'Complete'
                      : `${errors.length} item${errors.length === 1 ? '' : 's'} left`}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>
            </h3>
            {expanded && (
              <div
                id={`${step.id}-body`}
                role="region"
                aria-labelledby={`${step.id}-header`}
                className="space-y-4 border-t border-border/50 p-3 sm:p-4"
              >
                {showErrors && <StepErrorList errors={errors} />}
                {renderStep(step)}
                {index < steps.length - 1 && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => toggle(index + 1)}
                      className="gap-1.5"
                    >
                      Continue to {steps[index + 1].title}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {footer}
    </div>
  );
}

export function FormLayoutShell(props: FormLayoutShellProps) {
  if (props.steps.length === 0) return <>{props.footer}</>;
  if (props.layout.mode === 'wizard') return <WizardLayout {...props} />;
  if (props.layout.mode === 'tabs') return <TabsLayout {...props} />;
  return <AccordionLayout {...props} />;
}
