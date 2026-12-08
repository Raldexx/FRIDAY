import type { ArtistTheme } from '@/lib/theme';

// ── Artist Background — only photo + dark veil, zero decorations ─────────────
export function ArtistBackground({ theme, photo }: { theme: NonNullable<ArtistTheme>; photo: string }) {
  return (
    <div style={{ position:'absolute', inset:0, pointerEvents:'none', overflow:'hidden', zIndex:0, borderRadius:'inherit' }}>
      {/* key={photo} forces React to remount the img on every photo change → CSS fade-in plays */}
      <img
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
          objectPosition: theme === 'icardi' ? 'center 15%' : 'center 30%',
          opacity: 0.85,
          filter: 'brightness(0.70) saturate(1.0)',
          pointerEvents: 'none',
          userSelect: 'none',
          animation: 'photoFadeIn 1.5s ease-in-out forwards',
        }}
      />
      {/* Single dark overlay so text stays readable */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'rgba(0,0,0,0.28)',
        pointerEvents: 'none',
      }} />
    </div>
  );
}
