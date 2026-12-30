/** Beside the board there is room for the panel. Below this width it is a sheet at the bottom. As in `src/styles/index.css`. */
export const WIDE = '(min-width: 1024px)'
/** Fingers, and so a keyboard on the screen. */
export const TOUCH = '(pointer: coarse)'

/** Whether the window is like this now. */
export const fits = (query: string, otherwise = false): boolean => globalThis.matchMedia?.(query).matches ?? otherwise
