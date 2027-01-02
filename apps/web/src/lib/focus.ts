/**
 * A ref that moves focus to a new screen's title, so that the keyboard and
 * screen readers follow. Needs tabIndex={-1}.
 */
export const focusOnMount = (element: HTMLElement | null) => element?.focus();
