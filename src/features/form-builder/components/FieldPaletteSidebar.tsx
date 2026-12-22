import React from 'react';
import {
  Search,
  Plus,
  Type,
  AlignLeft,
  Hash,
  Calendar,
  Clock,
  ListFilter,
  CheckSquare,
  Layers,
  Database,
  Truck,
  Info,
  Heading,
  CircleDot,
  PenTool,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { TabList, tabPanelProps } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import type { FieldType, FormDefinition } from '../types';
import { scrollBehavior } from '@/lib/motion';

export const PALETTE: Array<{ type: FieldType; label: string }> = [
  { type: 'text', label: 'Text' },
  { type: 'textarea', label: 'Textarea' },
  { type: 'number', label: 'Number' },
  { type: 'date', label: 'Date' },
  { type: 'time', label: 'Time' },
  { type: 'select', label: 'Select' },
  { type: 'radio', label: 'Choice Group' },
  { type: 'checkbox', label: 'Checkbox' },
  { type: 'repeater', label: 'Repeater' },
  { type: 'lookup', label: 'LOV Lookup' },
  { type: 'entity_lookup', label: 'Entity / PIN Lookup' },
  { type: 'signature', label: 'Signature' },
  { type: 'notice', label: 'Notice' },
  { type: 'heading', label: 'Sub-heading / Label' },
];

export const PALETTE_META: Record<
  FieldType,
  { label: string; icon: React.ComponentType<{ className?: string }>; description: string }
> = {
  text: { label: 'Text Input', icon: Type, description: 'Single line text' },
  textarea: { label: 'Long Text', icon: AlignLeft, description: 'Multi-line notes' },
  number: { label: 'Number', icon: Hash, description: 'Numeric & calculated' },
  date: { label: 'Date', icon: Calendar, description: 'Calendar picker' },
  time: { label: 'Time', icon: Clock, description: 'Time selector' },
  select: { label: 'Select Dropdown', icon: ListFilter, description: 'Predefined choices' },
  radio: { label: 'Choice Group', icon: CircleDot, description: 'Horizontal / vertical boxes' },
  checkbox: { label: 'Checkbox', icon: CheckSquare, description: 'Yes / No toggle' },
  repeater: { label: 'Repeater Table', icon: Layers, description: 'Dynamic row items' },
  lookup: { label: 'LOV Lookup', icon: Database, description: 'System reference & PINs' },
  entity_lookup: {
    label: 'Entity / PIN Lookup',
    icon: Truck,
    description: 'PINs, BOQ items, vehicles, drivers',
  },
  signature: { label: 'Signature Pad', icon: PenTool, description: 'Drawn or typed sign-off' },
  notice: { label: 'Notice Banner', icon: Info, description: 'Read-only guidance' },
  heading: {
    label: 'Sub-heading / Label',
    icon: Heading,
    description: 'Visual group label & divider',
  },
};

export interface FieldPaletteSidebarProps {
  id?: string;
  /** Extra classes, e.g. grid placement and desktop visibility from the page layout. */
  className?: string;
  mobileStudioView: 'canvas' | 'palette' | 'properties' | 'config';
  sidebarTab: 'palette' | 'outline';
  setSidebarTab: (tab: 'palette' | 'outline') => void;
  paletteSearch: string;
  setPaletteSearch: (search: string) => void;
  definition: FormDefinition;
  selectedId: string | null;
  addField: (type: FieldType) => void;
  selectFieldAndScroll: (fieldId: string) => void;
}

export const FieldPaletteSidebar: React.FC<FieldPaletteSidebarProps> = React.memo(
  ({
    id,
    className,
    mobileStudioView,
    sidebarTab,
    setSidebarTab,
    paletteSearch,
    setPaletteSearch,
    definition,
    selectedId,
    addField,
    selectFieldAndScroll,
  }) => {
    return (
      <div
        id={id}
        role="region"
        aria-labelledby="field-palette-heading"
        className={cn(
          'sticky top-0 self-start max-h-[calc(100vh-8.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm',
          mobileStudioView === 'palette' ? 'flex' : 'hidden lg:flex',
          className,
        )}
      >
        <div className="p-3 border-b border-border bg-muted/20 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 id="field-palette-heading" className="text-sm font-semibold text-foreground">
              Components
            </h2>
            <TabList
              label="Component sidebar view"
              idBase="field-palette"
              variant="pill"
              size="sm"
              value={sidebarTab}
              onValueChange={setSidebarTab}
              items={[
                { value: 'palette', label: 'Library' },
                { value: 'outline', label: 'Outline' },
              ]}
            />
          </div>
          {sidebarTab === 'palette' && (
            <div className="relative">
              <Search
                className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Filter components"
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                placeholder="Filter components..."
                className="h-9 pl-8 text-xs bg-background"
              />
            </div>
          )}
        </div>

        <div
          {...tabPanelProps('field-palette', sidebarTab)}
          className="flex-1 overflow-y-auto p-2.5 space-y-1.5 focus-visible:outline-none"
        >
          {sidebarTab === 'palette' ? (
            PALETTE.filter(
              (item) =>
                item.label.toLowerCase().includes(paletteSearch.toLowerCase()) ||
                item.type.toLowerCase().includes(paletteSearch.toLowerCase()),
            ).map((item) => {
              const meta = PALETTE_META[item.type] || {
                label: item.label,
                icon: Type,
                description: '',
              };
              const Icon = meta.icon;
              return (
                <div
                  key={item.type}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('field-type', item.type);
                  }}
                  className="group flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-2 text-left text-sm transition-colors hover:border-primary/50 hover:bg-muted/40 cursor-grab active:cursor-grabbing shadow-2xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium leading-tight truncate">{meta.label}</p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {meta.description}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 group-hover:text-primary group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                    aria-label={`Add ${meta.label}`}
                    title={`Add ${meta.label}`}
                    onClick={() => addField(item.type)}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              );
            })
          ) : (
            <div className="space-y-3 p-1">
              {definition.sections.map((sec, secIdx) => (
                <div key={sec.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      document.getElementById(sec.id)?.scrollIntoView({ behavior: scrollBehavior() });
                    }}
                    className="w-full text-left flex min-h-8 items-center justify-between text-xs font-semibold py-1 px-1.5 rounded hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="truncate">
                      §{secIdx + 1} {sec.title}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground font-normal bg-muted px-1.5 py-0.5 rounded">
                      {sec.fields.length}
                    </span>
                  </button>
                  <div className="pl-3 space-y-0.5 border-l border-border/60 ml-2">
                    {sec.fields.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => selectFieldAndScroll(f.id)}
                        aria-current={selectedId === f.id ? 'true' : undefined}
                        className={`w-full text-left text-xs min-h-8 py-1.5 px-1.5 rounded truncate transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          selectedId === f.id
                            ? 'bg-primary/10 text-primary font-medium'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/30'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  },
);

FieldPaletteSidebar.displayName = 'FieldPaletteSidebar';
