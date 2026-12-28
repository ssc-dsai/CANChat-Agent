// Monochrome line icons (Feather-style, MIT) for the composer. They inherit the
// button's currentColor, so they follow the theme and hover/disabled states.
const svgProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
  'aria-hidden': true,
};

/** Screenshot of the visible part of the tab. */
export const IconCamera = () => (
  <svg {...svgProps}>
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.5" r="3.5" />
  </svg>
);

/** Whole-page capture: a page with a downward scroll arrow. */
export const IconFullPage = () => (
  <svg {...svgProps}>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <path d="M12 8v8" />
    <path d="m9 13 3 3 3-3" />
  </svg>
);

export const IconMic = () => (
  <svg {...svgProps}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </svg>
);

export const IconStop = () => (
  <svg {...svgProps}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </svg>
);

/** Speech bubble with a spark, shown above the empty chat. */
export const IconChatSpark = () => (
  <svg {...svgProps} width={26} height={26} stroke-width={1.75}>
    <path d="M20 12.5V15a3 3 0 0 1-3 3h-6l-4.5 3v-3A3 3 0 0 1 4 15V8a3 3 0 0 1 3-3h5" />
    <path d="M18 2.5 19.2 6 22.5 7.2 19.2 8.4 18 11.8 16.8 8.4 13.5 7.2 16.8 6Z" />
  </svg>
);
