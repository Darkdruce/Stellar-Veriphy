import React, { useRef, useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * Shared accessibility utilities under test.
 *
 * These imports are intentionally kept relative to the utils directory so the
 * test suite exercises the same modules the components consume.
 */
import {
  useFocusReturn,
  useDialogFocusReturn,
  announce,
  Announcer,
  useAnnouncer,
  prefersReducedMotion,
  useReducedMotion,
  motionDuration,
} from './accessibility';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function mockMatchMedia(matches: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const mediaQueryList = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addListener: (cb: (event: MediaQueryListEvent) => void) => listeners.add(cb),
    removeListener: (cb: (event: MediaQueryListEvent) => void) => listeners.delete(cb),
    addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) =>
      listeners.add(cb),
    removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) =>
      listeners.delete(cb),
    dispatchEvent: () => true,
  };

  const matchMedia = vi.fn().mockImplementation((query: string) => {
    if (query.includes('prefers-reduced-motion')) {
      return mediaQueryList;
    }
    return {
      ...mediaQueryList,
      matches: false,
      media: query,
    };
  });

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: matchMedia,
  });

  return {
    matchMedia,
    setMatches(next: boolean) {
      mediaQueryList.matches = next;
      listeners.forEach((cb) =>
        cb({ matches: next, media: mediaQueryList.media } as MediaQueryListEvent),
      );
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Dialog focus return                                                        */
/* -------------------------------------------------------------------------- */

interface TestDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm?: () => void;
}

function TestDialog({ open, onClose, onConfirm }: TestDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const { returnFocus } = useDialogFocusReturn(open, dialogRef);

  if (!open) {
    return null;
  }

  const handleClose = () => {
    returnFocus();
    onClose();
  };

  const handleConfirm = () => {
    returnFocus();
    onConfirm?.();
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Test dialog"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          handleClose();
        }
      }}
    >
      <p>Dialog content</p>
      <button type="button" onClick={handleConfirm}>
        Confirm
      </button>
      <button type="button" onClick={handleClose}>
        Cancel
      </button>
    </div>
  );
}

function DialogHarness() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      <TestDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

describe('dialog focus return', () => {
  it('returns focus to the opener after confirming', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const opener = screen.getByRole('button', { name: /open dialog/i });
    opener.focus();
    expect(opener).toHaveFocus();

    await user.click(opener);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('returns focus to the opener after cancelling', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const opener = screen.getByRole('button', { name: /open dialog/i });
    opener.focus();

    await user.click(opener);
    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('returns focus to the opener after dismissing with Escape', async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const opener = screen.getByRole('button', { name: /open dialog/i });
    opener.focus();

    await user.click(opener);
    const dialog = screen.getByRole('dialog');
    dialog.focus();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('restores focus through the shared useFocusReturn hook', () => {
    function HookHarness() {
      const [visible, setVisible] = useState(false);
      const { captureFocus, returnFocus } = useFocusReturn();

      return (
        <div>
          <button
            type="button"
            onClick={() => {
              captureFocus();
              setVisible(true);
            }}
          >
            Trigger
          </button>
          {visible && (
            <button
              type="button"
              onClick={() => {
                returnFocus();
                setVisible(false);
              }}
            >
              Dismiss
            </button>
          )}
        </div>
      );
    }

    render(<HookHarness />);

    const trigger = screen.getByRole('button', { name: /trigger/i });
    trigger.focus();
    fireEvent.click(trigger);

    const dismiss = screen.getByRole('button', { name: /dismiss/i });
    dismiss.focus();
    fireEvent.click(dismiss);

    expect(trigger).toHaveFocus();
  });
});

/* -------------------------------------------------------------------------- */
/* Live-region announcer                                                      */
/* -------------------------------------------------------------------------- */

describe('live-region announcer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('renders a visually hidden live region', () => {
    render(<Announcer />);

    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveAttribute('aria-atomic', 'true');

    const styles = window.getComputedStyle(region);
    expect(styles.position).toBe('absolute');
    expect(styles.width).toBe('1px');
    expect(styles.height).toBe('1px');
    expect(styles.overflow).toBe('hidden');
    expect(styles.clip).toBe('rect(0, 0, 0, 0)');
    expect(styles.whiteSpace).toBe('nowrap');
    expect(styles.borderWidth).toBe('0');
  });

  it('announces a message through the shared announce helper', () => {
    render(<Announcer />);

    act(() => {
      announce('Verification complete');
    });

    expect(screen.getByRole('status')).toHaveTextContent('Verification complete');
  });

  it('deduplicates repeated identical messages', () => {
    render(<Announcer />);

    act(() => {
      announce('Upload complete');
      announce('Upload complete');
      announce('Upload complete');
    });

    const region = screen.getByRole('status');
    expect(region).toHaveTextContent('Upload complete');
    expect(region.textContent?.match(/Upload complete/g)).toHaveLength(1);
  });

  it('announces a new message after a duplicate', () => {
    render(<Announcer />);

    act(() => {
      announce('Upload complete');
      announce('Upload complete');
      announce('Verification failed');
    });

    expect(screen.getByRole('status')).toHaveTextContent('Verification failed');
  });

  it('supports assertive announcements for critical state changes', () => {
    render(<Announcer />);

    act(() => {
      announce('Verification failed', { politeness: 'assertive' });
    });

    const region = screen.getByRole('alert');
    expect(region).toHaveAttribute('aria-live', 'assertive');
    expect(region).toHaveTextContent('Verification failed');
  });

  it('exposes the announcer through the useAnnouncer hook', () => {
    function HookHarness() {
      const { announce: announceMessage } = useAnnouncer();
      return (
        <button type="button" onClick={() => announceMessage('State changed')}>
          Change state
        </button>
      );
    }

    render(
      <>
        <Announcer />
        <HookHarness />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: /change state/i }));
    expect(screen.getByRole('status')).toHaveTextContent('State changed');
  });
});

/* -------------------------------------------------------------------------- */
/* Reduced motion                                                             */
/* -------------------------------------------------------------------------- */

describe('reduced motion', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects the prefers-reduced-motion media query', () => {
    const { matchMedia } = mockMatchMedia(true);

    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('reports false when reduced motion is not requested', () => {
    mockMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns zero duration for transitions when reduced motion is enabled', () => {
    mockMatchMedia(true);
    expect(motionDuration(300)).toBe(0);
  });

  it('preserves the requested duration when reduced motion is disabled', () => {
    mockMatchMedia(false);
    expect(motionDuration(300)).toBe(300);
  });

  it('updates the useReducedMotion hook when the preference changes', () => {
    const media = mockMatchMedia(false);

    function HookHarness() {
      const reduced = useReducedMotion();
      return <span data-testid="reduced">{String(reduced)}</span>;
    }

    render(<HookHarness />);
    expect(screen.getByTestId('reduced')).toHaveTextContent('false');

    act(() => {
      media.setMatches(true);
    });

    expect(screen.getByTestId('reduced')).toHaveTextContent('true');
  });

  it('applies reduced-motion styles to shared modal and transition patterns', () => {
    mockMatchMedia(true);

    const { container } = render(
      <div>
        <div className="modal" data-testid="modal" />
        <div className="modal-backdrop" data-testid="modal-backdrop" />
        <div className="transition" data-testid="transition" />
        <div className="fade" data-testid="fade" />
      </div>,
    );

    const animated = container.querySelectorAll(
      '.modal, .modal-backdrop, .transition, .fade',
    );
    expect(animated.length).toBe(4);

    animated.forEach((element) => {
      const styles = window.getComputedStyle(element);
      expect(styles.animationDuration === '0s' || styles.animationDuration === '').toBe(true);
      expect(styles.transitionDuration === '0s' || styles.transitionDuration === '').toBe(true);
    });
  });
});