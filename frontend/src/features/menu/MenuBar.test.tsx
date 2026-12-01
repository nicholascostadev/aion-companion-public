import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OverlayStatus } from '../../types/companion';
import { MenuBar } from './MenuBar';

const overlay: OverlayStatus = {
  locked: false,
  ready: true,
  visible: true,
  can_lock: true,
  saved_path: '',
  errors: [],
};

const renderBar = (status: Partial<OverlayStatus>, collapsed = false) => {
  const onEndInteraction = vi.fn<() => void>();
  render(
    <MenuBar
      native
      overlay={{ ...overlay, ...status }}
      known
      busy={false}
      error=""
      capture={{ state: 'waiting', durationMs: 0, message: '' }}
      onToggleDps={() => undefined}
      onLock={() => undefined}
      onWorkspace={() => undefined}
      onQuit={() => undefined}
      onAlerts={() => undefined}
      collapsed={collapsed}
      onCollapse={() => undefined}
      onEndInteraction={onEndInteraction}
    />,
  );
  return onEndInteraction;
};

afterEach(cleanup);

describe('Interact with overlays in the Companion bar', () => {
  it('shows nothing while off, or on an older native', () => {
    renderBar({ interacting: false, interact_key: 'Ctrl+Shift+F10' });
    expect(screen.queryByRole('button', { name: 'Back to game' })).toBeNull();
    expect(screen.queryByText('Interacting')).toBeNull();
  });

  it('marks the mode and ends it from the expanded or folded bar', () => {
    const end = renderBar({ interacting: true, interact_key: 'Ctrl+Shift+F10' });
    expect(screen.getByText('Interacting').closest('output')).not.toBeNull();
    const back = screen.getByRole('button', { name: 'Back to game' });
    expect(back.getAttribute('title')).toBe('Give control back to AION · Ctrl+Shift+F10');
    fireEvent.click(back);
    expect(end).toHaveBeenCalledTimes(1);
    cleanup();
    // Folded to the logo, the mode and its way out stay one click away.
    const folded = renderBar({ interacting: true, interact_key: '' }, true);
    const icon = screen.getByRole('button', { name: 'Back to game' });
    expect(icon.getAttribute('title')).toBe('Back to game');
    fireEvent.click(icon);
    expect(folded).toHaveBeenCalledTimes(1);
  });

  it('reports a refused entry in the status slot', () => {
    renderBar({ interacting: false, interact_denied: true, interact_key: 'Ctrl+Shift+F10' });
    expect(screen.getByLabelText('Menu status').textContent).toContain(
      'Windows kept AION in front. Press Ctrl+Shift+F10 again.',
    );
    expect(screen.queryByRole('button', { name: 'Back to game' })).toBeNull();
  });
});
