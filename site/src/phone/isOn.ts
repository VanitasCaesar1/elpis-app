/** Whether someone is on it, with the keyboard or with a pointer that can rest there. After a tap `:hover` stays, for good. */
export const isOn = (el: HTMLElement) => !!el.querySelector(':focus-visible') || (matchMedia('(hover: hover)').matches && el.matches(':hover'))
