// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ConditionalRulesEditor,
  FieldOptionsEditor,
  VisibilityEditor,
} from '../src/features/form-builder/components/FieldLogicEditors';
import type { FormOption } from '../src/features/form-builder/fieldConfiguration';
import type { FormField } from '../src/features/form-builder/types';
import type { ConditionalNode, FieldRule } from '../src/features/form-builder/rules';

afterEach(cleanup);

describe('form field logic editors', () => {
  it('authors nested AND/OR groups and saves multiple option values instead of labels', () => {
    const changed = vi.fn();
    const sources: FormField[] = [
      {
        id: 'entity',
        key: 'select_1',
        type: 'select',
        label: 'Entity',
        section: 'input',
        options: [
          { value: 'GVE', label: 'Company One' },
          { value: 'GVI', label: 'Company Two' },
        ],
      },
    ];
    function Editor() {
      const [node, setNode] = useState<ConditionalNode>({
        visibility: {
          mode: 'show_when',
          match: 'all',
          conditions: [{ field: 'select_1', operator: 'exists' }],
        },
      });
      return (
        <VisibilityEditor
          id="details"
          node={node}
          sources={sources}
          section
          onChange={(updates) => {
            const next = { ...node, ...updates };
            changed(next);
            setNode(next);
          }}
        />
      );
    }
    render(<Editor />);
    fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'in' } });
    const values = screen.getByLabelText('Match Value') as HTMLSelectElement;
    for (const option of Array.from(values.options)) option.selected = true;
    fireEvent.change(values);
    fireEvent.click(screen.getByRole('button', { name: 'Add AND/OR group' }));
    const group = screen.getByRole('group', { name: 'Nested condition group 1' });
    fireEvent.change(within(group).getByLabelText('Condition'), { target: { value: 'is_empty' } });
    expect(changed).toHaveBeenLastCalledWith({
      visibility: {
        mode: 'show_when',
        match: 'all',
        conditions: [
          { field: 'select_1', operator: 'in', value: ['GVE', 'GVI'] },
          {
            match: 'any',
            conditions: [{ field: 'select_1', operator: 'is_empty', value: undefined }],
          },
        ],
      },
    });
  });
  it('explicitly converts legacy visibility, keeps other effects and uses saved option values', () => {
    const changed = vi.fn();
    const sources: FormField[] = [
      {
        id: 'entity',
        key: 'entity',
        label: 'Entity',
        type: 'select',
        section: 'input',
        options: [{ value: 'GVE', label: 'Green Ventures' }],
      },
    ];
    function Editor() {
      const [node, setNode] = useState<ConditionalNode>({
        rules: [
          { when: { field: 'entity', operator: 'eq', value: 'GVE' }, show: true, required: true },
        ],
      });
      return (
        <VisibilityEditor
          id="note"
          node={node}
          sources={sources}
          onChange={(updates) => {
            const next = { ...node, ...updates };
            changed(next);
            setNode(next);
          }}
        />
      );
    }
    render(<Editor />);
    expect(changed).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Visibility') as HTMLSelectElement).value).toBe('legacy');
    fireEvent.click(screen.getByRole('button', { name: 'Replace legacy visibility' }));
    expect(changed).toHaveBeenLastCalledWith({
      rules: [{ when: { field: 'entity', operator: 'eq', value: 'GVE' }, required: true }],
      visibility: {
        mode: 'show_when',
        match: 'all',
        conditions: [{ field: 'entity', operator: 'eq', value: 'GVE' }],
      },
    });
    expect(screen.getByRole('option', { name: 'Green Ventures (GVE)' })).toBeTruthy();
  });

  it('removes exact redundant field visibility without removing requiredness effects', () => {
    const inherited: ConditionalNode = {
      visibility: {
        mode: 'show_when',
        match: 'all',
        conditions: [{ field: 'entity', operator: 'eq', value: 'GVE' }],
      },
    };
    const rules: FieldRule[] = [{ when: { field: 'entity', operator: 'exists' }, required: true }];
    const onChange = vi.fn();
    render(
      <VisibilityEditor
        id="note"
        node={{ ...inherited, rules }}
        sources={[]}
        inherited={inherited}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove redundant field visibility' }));
    expect(onChange).toHaveBeenCalledWith({ visibility: undefined, rules });
  });

  it('keeps newlines and unfinished labels while editing, without saving unchanged options', () => {
    const changed = vi.fn();
    function Editor() {
      const [options, setOptions] = useState<FormOption[]>([{ value: 'one', label: 'One' }]);
      return (
        <FieldOptionsEditor
          options={options}
          onChange={(next) => {
            changed(next);
            setOptions(next);
          }}
        />
      );
    }

    render(<Editor />);
    const input = screen.getByLabelText('Options (one per line)') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'one:One\n' } });
    expect(input.value).toBe('one:One\n');
    expect(changed).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'one:One\ntwo:' } });
    expect(input.value).toBe('one:One\ntwo:');
    expect(changed).toHaveBeenLastCalledWith([
      { value: 'one', label: 'One' },
      { value: 'two', label: 'two' },
    ]);

    fireEvent.change(input, { target: { value: 'one:One\ntwo:Second option' } });
    expect(input.value).toBe('one:One\ntwo:Second option');
    expect(changed).toHaveBeenLastCalledWith([
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Second option' },
    ]);
  });

  it('reflects externally restored options after an edit', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FieldOptionsEditor options={[{ value: 'a', label: 'A' }]} onChange={onChange} />,
    );
    const input = screen.getByLabelText('Options (one per line)') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'a:A\nb:B' } });
    rerender(<FieldOptionsEditor options={[{ value: 'old', label: 'Old' }]} onChange={onChange} />);
    expect(input.value).toBe('old:Old');
  });

  it('explains why a rule needs another input, then adds a meaningful rule', () => {
    const field: FormField = {
      id: 'target',
      key: 'target',
      label: 'Target',
      type: 'text',
      section: 'general',
    };
    const source: FormField = {
      id: 'source',
      key: 'source',
      label: 'Source',
      type: 'text',
      section: 'general',
    };
    const onChange = vi.fn();
    const { rerender } = render(
      <ConditionalRulesEditor id={field.id} rules={[]} sources={[]} onChange={onChange} />,
    );
    const button = screen.getByRole('button', { name: 'Add Rule' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/Add another input field first/)).toBeTruthy();

    rerender(
      <ConditionalRulesEditor id={field.id} rules={[]} sources={[source]} onChange={onChange} />,
    );
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onChange).toHaveBeenCalledWith([
      { when: { field: 'source', operator: 'exists' }, show: false },
    ]);
  });

  it('stores numeric and checkbox condition values with their real types', () => {
    const sources: FormField[] = [
      { id: 'count', key: 'count', label: 'Count', type: 'number', section: 'input' },
      { id: 'flag', key: 'flag', label: 'Flag', type: 'checkbox', section: 'input' },
    ];
    const changed = vi.fn();
    function Editor() {
      const [rules, setRules] = useState<FieldRule[]>([
        { when: { field: 'count', operator: 'exists' }, show: false },
      ]);
      return (
        <ConditionalRulesEditor
          id="details"
          rules={rules}
          sources={sources}
          onChange={(next) => {
            changed(next);
            setRules(next);
          }}
          section
        />
      );
    }
    render(<Editor />);
    fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'eq' } });
    fireEvent.change(screen.getByLabelText('Match Value'), { target: { value: '10' } });
    expect(changed).toHaveBeenLastCalledWith([
      { when: { field: 'count', operator: 'eq', value: 10 }, show: false },
    ]);
    fireEvent.change(screen.getByLabelText('When Field'), { target: { value: 'flag' } });
    fireEvent.change(screen.getByLabelText('Match Value'), { target: { value: 'false' } });
    expect(changed).toHaveBeenLastCalledWith([
      { when: { field: 'flag', operator: 'eq', value: false }, show: false },
    ]);
  });
});
