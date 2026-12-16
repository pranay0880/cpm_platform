/** Text that fades out when the desktop rail is collapsed (stays readable by screen readers). */
export const COLLAPSIBLE_TEXT =
  'transition-opacity duration-150 lg:group-data-[expanded=false]/side:pointer-events-none lg:group-data-[expanded=false]/side:opacity-0';

/** Row padding that centres a 16px icon in the 48px-wide collapsed rail ((48 - 16) / 2 = 16px each side). */
export const RAIL_ROW = 'lg:group-data-[expanded=false]/side:px-4';
