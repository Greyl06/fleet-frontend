import React, { useRef, useState } from 'react';
import { Calendar, Clock, Info, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type { FieldType, FormField, FormValues } from './types';

export interface FieldRendererProps {
  field: FormField;
  value: FormValues[string];
  onChange: (value: FormValues[string]) => void;
  disabled?: boolean;
  /** Set once the field's error is shown to the user. */
  invalid?: boolean;
  /** Id of the element holding the field's error message. */
  describedBy?: string;
}

/** Accessibility state shared by every control that renders a field value. */
const ariaState = ({ invalid, describedBy }: FieldRendererProps) => ({
  'aria-invalid': invalid || undefined,
  'aria-describedby': describedBy,
});

type FieldRenderer = (props: FieldRendererProps) => React.ReactNode;

const renderInput = (props: FieldRendererProps, type: string) => {
  const { field, value, onChange, disabled } = props;
  return (
    <Input
      id={field.key}
      {...ariaState(props)}
      type={type}
      value={typeof value === 'string' || typeof value === 'number' ? value : ''}
      placeholder={field.placeholder}
      required={field.required}
      disabled={disabled}
      onChange={(event) =>
        onChange(type === 'number' ? Number(event.target.value) : event.target.value)
      }
    />
  );
};

function DateFieldRenderer(props: FieldRendererProps) {
  const { field, value, onChange, disabled } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const strValue = typeof value === 'string' ? value : '';

  const handleOpenPicker = () => {
    if (disabled) return;
    try {
      inputRef.current?.showPicker?.();
    } catch {
      inputRef.current?.focus();
    }
  };

  return (
    <div className="relative flex items-center">
      <Input
        ref={inputRef}
        id={field.key}
        {...ariaState(props)}
        type="date"
        value={strValue}
        required={field.required}
        disabled={disabled}
        onClick={handleOpenPicker}
        onChange={(event) => onChange(event.target.value)}
        className="w-full pr-10 cursor-pointer [color-scheme:dark] dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
      />
      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
        <Calendar className="h-4 w-4 text-primary" />
      </div>
    </div>
  );
}

function TimeFieldRenderer(props: FieldRendererProps) {
  const { field, value, onChange, disabled } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const strValue = typeof value === 'string' ? value : '';

  // Convert 12h format ("08:00 AM") to 24h format ("08:00") for native time inputs
  const to24h = (timeStr: string) => {
    if (!timeStr) return '';
    if (/^\d{2}:\d{2}$/.test(timeStr)) return timeStr;
    const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return timeStr;
    const [, hStr, mStr, meridiem] = match;
    let h = parseInt(hStr, 10);
    if (meridiem) {
      if (meridiem.toUpperCase() === 'PM' && h < 12) h += 12;
      if (meridiem.toUpperCase() === 'AM' && h === 12) h = 0;
    }
    return `${String(h).padStart(2, '0')}:${mStr}`;
  };

  // Convert 24h format ("08:00") to 12h format ("08:00 AM")
  const to12h = (time24: string) => {
    if (!time24) return '';
    const [hStr, mStr] = time24.split(':');
    const h = parseInt(hStr, 10);
    if (isNaN(h)) return time24;
    const meridiem = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${mStr || '00'} ${meridiem}`;
  };

  const handleOpenPicker = () => {
    if (disabled) return;
    try {
      inputRef.current?.showPicker?.();
    } catch {
      inputRef.current?.focus();
    }
  };

  return (
    <div className="relative flex items-center">
      <Input
        ref={inputRef}
        id={field.key}
        {...ariaState(props)}
        type="time"
        value={to24h(strValue)}
        required={field.required}
        disabled={disabled}
        onClick={handleOpenPicker}
        onChange={(event) => onChange(to12h(event.target.value))}
        className="w-full pr-10 cursor-pointer [color-scheme:dark] dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
      />
      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
        <Clock className="h-4 w-4 text-primary" />
      </div>
    </div>
  );
}

function SignatureFieldRenderer(props: FieldRendererProps) {
  const { field, value, onChange, disabled } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const strValue = typeof value === 'string' ? value : '';
  const isImage = strValue.startsWith('data:image/');
  const [typedMode, setTypedMode] = useState(() =>
    Boolean(strValue && !strValue.startsWith('data:image/')),
  );

  if (disabled) {
    if (!strValue) {
      return (
        <div className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-3 text-xs text-muted-foreground">
          No signature recorded
        </div>
      );
    }
    return isImage ? (
      <div className="rounded-md border border-border bg-white p-2 inline-block">
        <img src={strValue} alt={field.label} className="max-h-24 object-contain" />
      </div>
    ) : (
      <div className="rounded-md border border-border bg-muted/20 px-3 py-2 font-serif italic text-base text-foreground">
        {strValue}
      </div>
    );
  }

  const startDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    drawingRef.current = true;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo((event.clientX - rect.left) * scaleX, (event.clientY - rect.top) * scaleY);
  };

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    ctx.lineTo((event.clientX - rect.left) * scaleX, (event.clientY - rect.top) * scaleY);
    ctx.stroke();
  };

  const finishDrawing = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange('');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setTypedMode((prev) => !prev)}
          className="text-[11px] font-medium text-primary hover:underline"
        >
          {typedMode ? 'Switch to Draw Signature' : 'Type Name Instead'}
        </button>
        {strValue && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearCanvas}
            className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
          >
            <RotateCcw className="h-3 w-3" />
            Clear
          </Button>
        )}
      </div>

      {typedMode ? (
        <Input
          id={field.key}
          {...ariaState(props)}
          value={isImage ? '' : strValue}
          required={field.required}
          placeholder="Type full name to sign"
          className="font-serif italic"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <div className="space-y-1.5">
          <canvas
            ref={canvasRef}
            width={420}
            height={110}
            onPointerDown={startDrawing}
            onPointerMove={draw}
            onPointerUp={finishDrawing}
            onPointerLeave={finishDrawing}
            className="w-full h-24 rounded-md border border-input bg-white touch-none cursor-crosshair"
            aria-label={`${field.label} signature pad`}
            {...ariaState(props)}
          />
          {isImage && (
            <p className="text-xs text-success" role="status">Signature captured</p>
          )}
        </div>
      )}
    </div>
  );
}

export const fieldRegistry: Record<FieldType, FieldRenderer> = {
  text: (props) => renderInput(props, 'text'),
  number: (props) => renderInput(props, 'number'),
  date: (props) => <DateFieldRenderer {...props} />,
  time: (props) => <TimeFieldRenderer {...props} />,
  textarea: (props) => {
    const { field, value, onChange, disabled } = props;
    return (
      <textarea
        id={field.key}
        {...ariaState(props)}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        placeholder={field.placeholder}
        required={field.required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring aria-[invalid=true]:border-destructive"
      />
    );
  },
  select: (props) => {
    const { field, value, onChange, disabled } = props;
    return (
      <Select
        id={field.key}
        {...ariaState(props)}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        required={field.required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select {field.label.toLowerCase()}</option>
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  },
  radio: (props) => {
    const { field, value, onChange, disabled } = props;
    const selected = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    const isVertical = field.choiceLayout === 'vertical';
    return (
      // Named by the surrounding fieldset/legend in FormRenderer.
      <div id={field.key} className={isVertical ? 'flex flex-col gap-2' : 'flex flex-wrap gap-2'}>
        {(field.options ?? []).map((option) => {
          const checked = selected === option.value;
          return (
            <label
              key={option.value}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${
                checked
                  ? 'border-primary bg-primary/10 text-foreground font-semibold'
                  : 'border-input bg-background/60 text-muted-foreground hover:text-foreground hover:border-border'
              }`}
            >
              <input
                type="radio"
                name={field.key}
                value={option.value}
                checked={checked}
                required={field.required}
                disabled={disabled}
                {...ariaState(props)}
                onChange={() => onChange(option.value)}
                className="h-4 w-4 accent-primary"
              />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
    );
  },
  signature: (props) => <SignatureFieldRenderer {...props} />,
  lookup: (props) => {
    const { field, value, onChange, disabled } = props;
    return (
      <Select
        id={field.key}
        {...ariaState(props)}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        required={field.required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select {field.label.toLowerCase()}</option>
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  },
  entity_lookup: (props) => {
    const { field, value, onChange, disabled } = props;
    return (
      <Select
        id={field.key}
        {...ariaState(props)}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        required={field.required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select {field.label.toLowerCase()}</option>
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  },
  checkbox: (props) => {
    const { field, value, onChange, disabled } = props;
    return (
      // FormRenderer renders the visible label next to it (once).
      <input
        id={field.key}
        {...ariaState(props)}
        type="checkbox"
        checked={value === true}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
      />
    );
  },
  notice: ({ field }) => (
    <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-xs sm:text-sm text-foreground flex items-start gap-3">
      <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5">
        <Info className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="flex-1 text-muted-foreground leading-relaxed">{field.content}</div>
    </div>
  ),
  heading: ({ field }) => (
    <div className="pt-2 pb-1 border-b border-border/60">
      <h4 className="text-sm font-semibold text-foreground">{field.label}</h4>
      {field.content && <p className="mt-0.5 text-xs text-muted-foreground">{field.content}</p>}
    </div>
  ),
  repeater: () => null,
};
