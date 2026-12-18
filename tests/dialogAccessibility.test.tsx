// @vitest-environment jsdom
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog, DialogTitle } from '../src/components/ui/dialog';

afterEach(cleanup);

function Stacked() {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <button onClick={() => setOuter(true)}>Open outer</button>
      <Dialog open={outer} onOpenChange={setOuter}>
        <DialogTitle>Outer</DialogTitle>
        <input aria-label="Outer field" />
        <button onClick={() => setInner(true)}>Open inner</button>
        <Dialog open={inner} onOpenChange={setInner}>
          <DialogTitle>Inner</DialogTitle>
          <button>Inner action</button>
        </Dialog>
      </Dialog>
    </>
  );
}

describe('Dialog accessibility (F20)', () => {
  it('is named by its title, focuses its content and restores focus on close', async () => {
    vi.useFakeTimers();
    render(<Stacked />);
    const opener = screen.getByText('Open outer');
    opener.focus();
    fireEvent.click(opener);
    act(() => vi.runAllTimers());

    expect(screen.getByRole('dialog', { name: 'Outer' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Outer field'));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    vi.useRealTimers();
  });

  it('closes only the top dialog on Escape', () => {
    vi.useFakeTimers();
    render(<Stacked />);
    fireEvent.click(screen.getByText('Open outer'));
    act(() => vi.runAllTimers());
    fireEvent.click(screen.getByText('Open inner'));
    act(() => vi.runAllTimers());
    expect(screen.getAllByRole('dialog')).toHaveLength(2);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Outer' })).toBeTruthy();
    vi.useRealTimers();
  });
});
