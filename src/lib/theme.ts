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
  /** Background of windows, when the card colour is too see-through for them. */
  modalBg?: string;
  /** A plain background: text needs no shadow (shadows are for text over a picture). */
  flat?: boolean;
}

/** The built-in dark look: graphite glass with a white accent. */
export const GRAPHITE: ThemeConfig = {
  bg:             'radial-gradient(circle at 15% 10%,#3f3f46,transparent 45%),radial-gradient(circle at 90% 85%,#27272a,transparent 50%),#101012',
  accent:         '#e4e4e7',
  accentSoft:     '#a1a1aa',
  cardBg:         'rgba(255,255,255,0.07)',
  cardBorder:     'rgba(255,255,255,0.16)',
  modalBg:        'rgba(30,30,34,0.90)',
  flat:           true,
  textPrimary:    '#fafafa',
  textMuted:      'rgba(250,250,250,0.60)',
  sparkline:      '#e4e4e7',
  nowPlayingColor:'#e4e4e7',
  banner:         '',
  bannerBg:       'transparent',
  bannerBorder:   'transparent',
  bannerText:     '#fafafa',
  photo:          '',
};
