/**
 * Whether the player is in the world. The frame loop reports it every frame, but a hidden tab gets no
 * frames, so hiding the tab counts as stepping out on its own.
 */
export interface PageVisibility {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
}

export function createPresence(page: PageVisibility, onChange: (active: boolean) => void) {
  let active = false;
  const set = (next: boolean) => {
    if (next === active) return;
    active = next;
    onChange(next);
  };
  page.addEventListener('visibilitychange', () => {
    if (page.hidden) set(false);
  });
  return { set };
}
