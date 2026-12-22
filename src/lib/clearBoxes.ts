// "Clear boxes": the background picture is blurred and the dashboard boxes show it sharp.
// Each box paints the same picture fixed to the window, so it lines up with the background.

/** Dark layer the veil is added to; the same as ArtistBackground's brightness 0.70 × opacity 0.85. */
const SHOWN = 0.7 * 0.85;

/** Where the picture is anchored, for the background and the boxes alike. */
export function photoPosition(theme: string): string {
  return theme === 'icardi' ? 'center 15%' : 'center 30%';
}

/** The `background` of a clear box. The picture comes from the `--photo` variable on the root. */
export function boxBackground(theme: string, veil: number): string {
  const dim = `rgba(0,0,0,${(1 - SHOWN * (1 - veil)).toFixed(3)})`;
  return `linear-gradient(${dim},${dim}) fixed, var(--photo) ${photoPosition(theme)} / cover no-repeat fixed`;
}
