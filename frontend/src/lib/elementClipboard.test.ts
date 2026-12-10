import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyElementImage } from './elementClipboard';

type Box = { width: number; height: number };

function rect({ width, height }: Box): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    width,
    height,
    toJSON() {},
  };
}

describe('copying an element as an image', () => {
  let write: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let shot: HTMLElement;

  beforeEach(() => {
    write = vi.fn<() => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { write },
      configurable: true,
    });
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(readonly items: Record<string, Promise<Blob>>) {}
      },
    );
    document.body.innerHTML =
      '<main><div id="panel"><div data-capture><span id="row">Row</span></div></div></main>';
    shot = document.querySelector<HTMLElement>('[data-capture]')!;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  /** Sizes the element as given; anything else (the staged copy) reports its stage. */
  function measure(size: Box) {
    const stages: {
      wrapper: HTMLElement;
      copy: HTMLElement;
      after: Element | null;
    }[] = [];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this === shot) return rect(size);
      const wrapper = document.querySelector<HTMLElement>('[data-screenshot-stage]');
      if (wrapper)
        stages.push({
          wrapper,
          copy: this,
          after: wrapper.previousElementSibling,
        });
      // Nothing to draw: the render stops here, as a failed one would.
      return rect({ width: 0, height: 0 });
    });
    return stages;
  }

  it('lays a wider element out at the cap beside itself, and clears it away when the copy fails', async () => {
    const stages = measure({ width: 1004, height: 300 });
    const copying = copyElementImage(shot, { maxWidth: 720 });
    // The clipboard write starts in the press itself, before anything renders.
    expect(write).toHaveBeenCalledTimes(1);
    await expect(copying).rejects.toThrow('There is nothing to capture');

    expect(stages).toHaveLength(1);
    const { wrapper, copy, after } = stages[0]!;
    // Next to the element, so it inherits the same styles, but inert and out of sight.
    expect(after).toBe(shot);
    expect(wrapper.hasAttribute('inert')).toBe(true);
    expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    expect(wrapper.style.width).toBe('720px');
    expect(wrapper.style.position).toBe('fixed');
    expect(copy.parentElement).toBe(wrapper);
    expect(copy.textContent).toBe('Row');
    expect(copy.querySelector('[id]')).toBeNull();
    // Gone again, leaving the element and the page as they were.
    expect(document.querySelector('[data-screenshot-stage]')).toBeNull();
    expect(shot.parentElement?.children).toHaveLength(1);
    expect(document.getElementById('row')?.closest('[data-capture]')).toBe(shot);
  });

  it('keeps a narrower element as it shows', async () => {
    const stages = measure({ width: 500, height: 0 });
    await expect(copyElementImage(shot, { maxWidth: 720 })).rejects.toThrow(
      'There is nothing to capture',
    );
    expect(stages).toHaveLength(0);
    expect(document.querySelector('[data-screenshot-stage]')).toBeNull();
  });
});
