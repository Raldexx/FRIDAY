import { ICARDI_IMG, ICARDI_IMG2 } from '@/assets/icardi';
import { MADISON_IMG, MADISON_IMG2 } from '@/assets/madison';

export type ArtistTheme = 'madison' | 'icardi' | null;

// ── Artist theme detection ────────────────────────────────────────────────────
export function getArtistTheme(artist: string, track: string): ArtistTheme {
  const a = artist.toLowerCase();
  const t = track.toLowerCase();
  if (a.includes('madison beer')) return 'madison';
  if (a.includes('simge') || t.includes('aşkın olayım') || t.includes('icardi')) return 'icardi';
  return null;
}

// ── Theme config ──────────────────────────────────────────────────────────────
export interface ThemeConfig {
  bg: string;
  accent: string;
  accentSoft: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textMuted: string;
  sparkline: string;
  nowPlayingColor: string;
  banner: string;
  bannerBg: string;
  bannerBorder: string;
  bannerText: string;
  photo: string;
  photo2?: string;
}

export const THEME_CFG: Record<NonNullable<ArtistTheme>, ThemeConfig> = {
  madison: {
    bg:             'linear-gradient(160deg,#0d0018 0%,#1a0030 45%,#2d0a1a 100%)',
    accent:         '#e879f9',
    accentSoft:     '#a21caf',
    cardBg:         'rgba(10,0,20,0.18)',
    cardBorder:     'rgba(232,121,249,0.25)',
    textPrimary:    '#f5d0fe',
    textMuted:      'rgba(245,208,254,0.50)',
    sparkline:      '#e879f9',
    nowPlayingColor:'#e879f9',
    banner:         '💜 Madison Beer mode',
    bannerBg:       'rgba(168,85,247,0.15)',
    bannerBorder:   'rgba(168,85,247,0.30)',
    bannerText:     '#d8b4fe',
    photo:          MADISON_IMG,
  },
  icardi: {
    bg:             'linear-gradient(160deg,#0a0000 0%,#1f0400 38%,#2e0c00 70%,#1a0900 100%)',
    accent:         '#fbbf24',
    accentSoft:     '#dc2626',
    cardBg:         'rgba(15,3,0,0.18)',
    cardBorder:     'rgba(251,191,36,0.28)',
    textPrimary:    '#fef3c7',
    textMuted:      'rgba(254,243,199,0.50)',
    sparkline:      '#f59e0b',
    nowPlayingColor:'#fbbf24',
    banner:         '⚽ Galatasaray — İcardi #99',
    bannerBg:       'rgba(220,38,38,0.18)',
    bannerBorder:   'rgba(251,191,36,0.38)',
    bannerText:     '#fbbf24',
    photo:          ICARDI_IMG,  // will be randomised at runtime
    photo2:         ICARDI_IMG2,
  },
};
