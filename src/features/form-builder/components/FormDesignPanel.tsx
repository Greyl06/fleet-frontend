import React from 'react';
import {
  Check,
  Columns3,
  Eye,
  LayoutGrid,
  ListOrdered,
  PanelTop,
  Rows3,
  Table2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormRenderer } from '../FormRenderer';
import {
  LAYOUT_PRESETS,
  MAX_STEP_NAME_LENGTH,
  listStepNames,
  resolveLayout,
  resolveRepeaterDisplay,
  sectionStepName,
} from '../layout';
import type { LayoutPreset } from '../layout';
import type {
  FormDefinition,
  FormField,
  FormLayout,
  FormLayoutMode,
  RepeaterDisplay,
} from '../types';

interface FormDesignPanelProps {
  definition: FormDefinition;
  onLayoutChange: (layout: FormLayout) => void;
  onSectionStepChange: (sectionId: string, step: string | undefined) => void;
  onResetSteps: () => void;
  onRepeaterDisplayChange: (fieldId: string, display: RepeaterDisplay) => void;
}

/** Tiny schematic thumbnails so admins can see each template at a glance. */
function PresetThumbnail({ mode }: { mode: FormLayoutMode }) {
  const bar = 'rounded-sm bg-muted-foreground/25';
  if (mode === 'wizard')
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1">
          {[0, 1, 2, 3].map((index) => (
            <React.Fragment key={index}>
              <span
                className={`h-2.5 w-2.5 rounded-full ${index < 2 ? 'bg-primary' : 'bg-muted-foreground/30'}`}
              />
              {index < 3 && <span className="h-px flex-1 bg-muted-foreground/30" />}
            </React.Fragment>
          ))}
        </div>
        <div className="rounded border border-border/70 p-1.5 space-y-1">
          <div className={`h-1.5 w-3/4 ${bar}`} />
          <div className={`h-1.5 w-1/2 ${bar}`} />
        </div>
        <div className="flex justify-between">
          <span className="h-2 w-6 rounded-sm bg-muted-foreground/30" />
          <span className="h-2 w-8 rounded-sm bg-primary/70" />
        </div>
      </div>
    );
  if (mode === 'tabs')
    return (
      <div className="space-y-1.5">
        <div className="flex gap-1">
          <span className="h-2.5 w-8 rounded-sm bg-primary" />
          <span className="h-2.5 w-8 rounded-sm bg-muted-foreground/30" />
          <span className="h-2.5 w-8 rounded-sm bg-muted-foreground/30" />
        </div>
        <div className="rounded border border-border/70 p-1.5 space-y-1">
          <div className={`h-1.5 w-3/4 ${bar}`} />
          <div className={`h-1.5 w-2/3 ${bar}`} />
          <div className={`h-1.5 w-1/2 ${bar}`} />
        </div>
      </div>
    );
  if (mode === 'accordion')
    return (
      <div className="space-y-1">
        <div className="rounded border border-border/70 px-1.5 py-1 flex justify-between">
          <span className={`h-1.5 w-1/2 ${bar}`} />
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/70" />
        </div>
        <div className="rounded border border-primary/50 px-1.5 py-1 space-y-1">
          <span className={`block h-1.5 w-1/2 ${bar}`} />
          <span className={`block h-1.5 w-3/4 ${bar}`} />
        </div>
        <div className="rounded border border-border/70 px-1.5 py-1">
          <span className={`block h-1.5 w-1/3 ${bar}`} />
        </div>
      </div>
    );
  return (
    <div className="space-y-1">
      {[0, 1, 2].map((index) => (
        <div key={index} className="rounded border border-border/70 p-1.5 space-y-1">
          <div className={`h-1.5 w-1/2 ${bar}`} />
          <div className={`h-1.5 w-3/4 ${bar}`} />
        </div>
      ))}
    </div>
  );
}

function Toggle({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/70 p-3 hover:bg-muted/30"
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 accent-primary"
      />
      <span>
        <span className="block text-xs font-semibold text-foreground">{label}</span>
        <span className="block text-[11px] text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

function SettingsCard({
  icon: Icon,
  title,
  description,
  children,
  muted = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <section
      className={`rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-4 ${muted ? 'opacity-70' : ''}`}
    >
      <header className="flex items-start gap-3">
        <span className="rounded-lg bg-primary/10 p-2 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <h3 className="text-sm font-bold text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

export function FormDesignPanel({
  definition,
  onLayoutChange,
  onSectionStepChange,
  onResetSteps,
  onRepeaterDisplayChange,
}: FormDesignPanelProps) {
  const layout = resolveLayout(definition);
  const stepNames = listStepNames(definition.sections);
  const repeaters = definition.sections.flatMap((section) =>
    section.fields
      .filter((field) => field.type === 'repeater')
      .map((field) => ({ field, sectionTitle: section.title })),
  );
  const stepNumberByName = new Map(stepNames.map((name, index) => [name.toLowerCase(), index + 1]));
  const usesSteps = layout.mode !== 'single_page';
  const datalistId = 'form-design-step-names';

  const selectPreset = (preset: LayoutPreset) =>
    onLayoutChange(
      preset.id === 'wizard'
        ? {
            ...preset.layout,
            showReviewStep: layout.showReviewStep,
            showProgress: layout.showProgress,
          }
        : preset.layout,
    );

  const setAllRepeaters = (display: RepeaterDisplay) =>
    repeaters.forEach(({ field }) => onRepeaterDisplayChange(field.id, display));

  // Remount the preview when the structure changes so wizard/tab state starts fresh.
  const previewKey = JSON.stringify([
    layout,
    definition.sections.map((section) => [section.id, section.step]),
    repeaters.map(({ field }) => field.repeaterDisplay),
  ]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)] items-start gap-5">
      <div className="space-y-4">
        <SettingsCard
          icon={LayoutGrid}
          title="Layout template"
          description="Choose how requesters move through this form when filling it in."
        >
          <div
            role="radiogroup"
            aria-label="Layout template"
            className="grid gap-2.5 sm:grid-cols-2"
          >
            {LAYOUT_PRESETS.map((preset) => {
              const selected = layout.mode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => selectPreset(preset)}
                  className={`relative rounded-xl border p-3 text-left transition-all ${
                    selected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border/70 hover:border-border hover:bg-muted/30'
                  }`}
                >
                  {selected && (
                    <span className="absolute right-2 top-2 rounded-full bg-primary p-0.5 text-primary-foreground">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                  <div className="mb-2.5 rounded-lg bg-muted/40 p-2">
                    <PresetThumbnail mode={preset.id} />
                  </div>
                  <p className="text-xs font-bold text-foreground">{preset.label}</p>
                  <p className="text-[11px] font-medium text-primary">{preset.tagline}</p>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
          {layout.mode === 'wizard' && (
            <div className="grid gap-2">
              <Toggle
                id="layout-show-review"
                label="Add a Review & Submit step"
                description="Shows a read-only summary of every answer before the requester submits."
                checked={layout.showReviewStep}
                onChange={(checked) => onLayoutChange({ ...layout, showReviewStep: checked })}
              />
              <Toggle
                id="layout-show-progress"
                label="Show progress stepper"
                description="Numbered step indicator at the top of the form."
                checked={layout.showProgress}
                onChange={(checked) => onLayoutChange({ ...layout, showProgress: checked })}
              />
            </div>
          )}
        </SettingsCard>

        <SettingsCard
          icon={ListOrdered}
          title="Steps & grouping"
          description={
            usesSteps
              ? 'Sections with the same step name are shown together on one step / tab / panel.'
              : 'Only used by the Wizard, Tabs and Accordion templates.'
          }
          muted={!usesSteps}
        >
          <datalist id={datalistId}>
            {stepNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <ol className="space-y-2">
            {definition.sections.map((section) => {
              const stepName = sectionStepName(section);
              return (
                <li
                  key={section.id}
                  className="flex items-center gap-2.5 rounded-lg border border-border/60 p-2.5"
                >
                  <span
                    title={`Step ${stepNumberByName.get(stepName.toLowerCase())}`}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary"
                  >
                    {stepNumberByName.get(stepName.toLowerCase())}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {section.title}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {section.fields.length} field{section.fields.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <Input
                    aria-label={`Step name for ${section.title}`}
                    list={datalistId}
                    maxLength={MAX_STEP_NAME_LENGTH}
                    value={section.step ?? ''}
                    placeholder={section.title}
                    disabled={!usesSteps}
                    onChange={(event) =>
                      onSectionStepChange(
                        section.id,
                        event.target.value === '' ? undefined : event.target.value,
                      )
                    }
                    className="h-8 w-40 text-xs"
                  />
                </li>
              );
            })}
          </ol>
          {usesSteps && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                {stepNames.length} step{stepNames.length === 1 ? '' : 's'}: {stepNames.join(' · ')}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onResetSteps}
                className="h-7 text-xs"
              >
                One step per section
              </Button>
            </div>
          )}
        </SettingsCard>

        <SettingsCard
          icon={Table2}
          title="Line items"
          description="How repeater fields (e.g. Stops, Passengers, Cargo) are entered."
        >
          {repeaters.length === 0 ? (
            <p className="text-xs text-muted-foreground">This form has no repeater fields.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {repeaters.map(({ field, sectionTitle }) => (
                  <RepeaterDisplayRow
                    key={field.id}
                    field={field}
                    sectionTitle={sectionTitle}
                    onChange={(display) => onRepeaterDisplayChange(field.id, display)}
                  />
                ))}
              </ul>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAllRepeaters('table')}
                  className="h-7 text-xs"
                >
                  Set all to Table
                </Button>
              </div>
            </>
          )}
        </SettingsCard>
      </div>

      <section className="xl:sticky xl:top-4 rounded-2xl border border-border/70 bg-muted/20 p-3 sm:p-4 space-y-3">
        <header className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Eye className="h-4 w-4 text-primary" />
            Live preview
          </h3>
          <span className="text-[11px] text-muted-foreground">
            Requester view · no data is saved
          </span>
        </header>
        <div className="max-h-[75vh] overflow-y-auto rounded-xl bg-background p-3 sm:p-4">
          <FormRenderer key={previewKey} definition={definition} validationOnly />
        </div>
      </section>
    </div>
  );
}

function RepeaterDisplayRow({
  field,
  sectionTitle,
  onChange,
}: {
  field: FormField;
  sectionTitle: string;
  onChange: (display: RepeaterDisplay) => void;
}) {
  const display = resolveRepeaterDisplay(field);
  const options: Array<{ value: RepeaterDisplay; label: string; icon: typeof Rows3 }> = [
    { value: 'table', label: 'Table', icon: Columns3 },
    { value: 'cards', label: 'Cards', icon: PanelTop },
  ];
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-2.5">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-foreground">{field.label}</p>
        <p className="text-[10px] text-muted-foreground">
          {sectionTitle} · {field.rowFields?.length ?? 0} columns
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label={`${field.label} display`}
        className="flex shrink-0 rounded-lg bg-muted p-0.5"
      >
        {options.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={display === value}
            onClick={() => onChange(value)}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-all ${
              display === value
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="h-3 w-3" />
            {label}
          </button>
        ))}
      </div>
    </li>
  );
}
