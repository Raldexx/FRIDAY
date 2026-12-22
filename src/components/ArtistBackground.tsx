import type { ArtistTheme } from '@/lib/theme';
import { photoPosition } from '@/lib/clearBoxes';

// ── Artist Background — only photo + dark veil, zero decorations ─────────────
// `veil` is the strength of the dark layer; a custom picture sets its own so text stays readable.
export function ArtistBackground({ theme, photo, veil = 0.28, blurred = false }: { theme: NonNullable<ArtistTheme> | 'custom'; photo: string; veil?: number; blurred?: boolean }) {
  return (
    <div style={{ position:'absolute', inset:0, pointerEvents:'none', overflow:'hidden', zIndex:0, borderRadius:'inherit' }}>
      {/* key={photo} forces React to remount the img on every photo change → CSS fade-in plays */}
      {photo && <img
        key={photo}
        src={photo}
        alt=""
        draggable={false}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: photoPosition(theme),
          opacity: 0.85,
          filter: blurred ? 'brightness(0.70) blur(14px)' : 'brightness(0.70) saturate(1.0)',
          // hides the soft edge a blur leaves
          transform: blurred ? 'scale(1.08)' : undefined,
          pointerEvents: 'none',
          userSelect: 'none',
          animation: 'photoFadeIn 1.5s ease-in-out forwards',
        }}
      />}
      {/* Single dark overlay so text stays readable */}
      <div style={{
        position: 'absolute', inset: 0,
        background: `rgba(0,0,0,${veil})`,
        pointerEvents: 'none',
      }} />
    </div>
  );
}
