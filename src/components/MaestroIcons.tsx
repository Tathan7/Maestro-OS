import type { SVGProps } from 'react';

export interface MaestroIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
  accent?: boolean;
}

const STAR_NODE = '#F5F7FF';

function baseProps(
  size = 16,
  className = '',
  rest: SVGProps<SVGSVGElement> = {}
): SVGProps<SVGSVGElement> {
  return {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    className: `shrink-0 ${className}`.trim(),
    ...rest,
  };
}

/** Sphères & Modules (orbite constellation + micro-nœuds) */
export function MaestroModulesIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="3.2" />
      <ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-28 12 12)" />
      <circle cx="19.2" cy="8.2" r="1.25" fill={STAR_NODE} stroke="none" />
      <circle cx="4.8" cy="15.8" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** IA Mozart (ondes harmoniques + nœud central lumineux) */
export function MaestroMozartIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="2.2" fill={STAR_NODE} stroke="none" />
      <path d="M12 4a8 8 0 0 1 8 8" />
      <path d="M12 20a8 8 0 0 1-8-8" />
      <circle cx="12" cy="4" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="20" cy="12" r="1.15" fill={STAR_NODE} stroke="none" />
      <circle cx="4" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="20" r="1.15" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Comptabilité & Finance (colonnes structurées + sommet constellation) */
export function MaestroComptaIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M4 19.5h16" />
      <path d="M7 16V11" />
      <path d="M12 16V7.5" />
      <path d="M17 16V5" />
      <path d="M7 11l5-3.5L17 5" strokeOpacity="0.6" />
      <circle cx="7" cy="11" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="7.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="5" r="1.3" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Terminal & Code (chevrons géométriques + nœuds de ligne) */
export function MaestroCodeIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M7.5 9.5L10.5 12l-3 2.5" />
      <path d="M13 14.5h3.5" />
      <circle cx="17.5" cy="8.5" r="1.1" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Connecteurs & Ponts Cloud (nœuds reliés en constellation) */
export function MaestroConnectorsIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M7.5 14.5l4.5-6 4.5 6" />
      <path d="M7.5 14.5h9" strokeOpacity="0.55" />
      <circle cx="12" cy="6.5" r="2.1" />
      <circle cx="6.2" cy="16" r="2.1" />
      <circle cx="17.8" cy="16" r="2.1" />
      <circle cx="12" cy="6.5" r="1" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Statistiques & Économétrie (courbe analytique + points de repère) */
export function MaestroStatsIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M4 5v14.5h16" />
      <path d="M6.5 15l4.2-4.5 3.6 2.3L18.5 7" />
      <circle cx="6.5" cy="15" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10.7" cy="10.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.3" cy="12.8" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="7" r="1.3" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Paramètres & Outils (hexagone de précision + nœud central) */
export function MaestroSettingsIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M12 3.5l7 4v9l-7 4-7-4v-9z" />
      <circle cx="12" cy="12" r="2.4" />
      <circle cx="12" cy="3.5" r="1.1" fill={STAR_NODE} stroke="none" />
      <circle cx="19" cy="16.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Partition Studio (partition ouverte + baguette diagonale style Orchestra) */
export function MaestroPartitionIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M4.5 17.5L6.5 9.5l5.5 1.2 5.5-1.2 2 8-7.5 1.4z" />
      <path d="M12 10.7v8.2" />
      <path d="M13 8.5L19 3.5" />
      <circle cx="19" cy="3.5" r="1.3" fill={STAR_NODE} stroke="none" />
      <circle cx="12" cy="10.7" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Ambiance Nuit Cosmique (croissant fin + étoiles circulaires) */
export function MaestroThemeNightIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M19 14.5A7.2 7.2 0 0 1 9.5 5a7.2 7.2 0 1 0 9.5 9.5z" />
      <circle cx="17.5" cy="6.2" r="1.15" fill={STAR_NODE} stroke="none" />
      <circle cx="14.5" cy="9" r="0.95" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Ambiance Coucher de Soleil (horizon doré + arc solaire) */
export function MaestroThemeSunsetIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M4 16.5h16" />
      <path d="M7.5 16.5a4.5 4.5 0 0 1 9 0" />
      <path d="M12 6.5v2" />
      <path d="M6.8 9.2l1.3 1.3" />
      <path d="M17.2 9.2l-1.3 1.3" />
      <circle cx="12" cy="5.5" r="1.1" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Ambiance Jour (soleil épuré + rayons fins) */
export function MaestroThemeDayIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 3.5v2" />
      <path d="M12 18.5v2" />
      <path d="M3.5 12h2" />
      <path d="M18.5 12h2" />
      <path d="M6 6l1.4 1.4" />
      <path d="M16.6 16.6L18 18" />
      <path d="M18 6l-1.4 1.4" />
      <path d="M7.4 16.6L6 18" />
    </svg>
  );
}

/** Surface Blanc Éditorial (feuille sobre à liseré fin) */
export function MaestroSurfaceEditorialIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2" />
      <path d="M8 8.5h8" />
      <path d="M8 12.5h8" strokeOpacity="0.65" />
      <path d="M8 16.5h5" strokeOpacity="0.5" />
    </svg>
  );
}

/** Mode Très Visuel 3D (astre orbital avec nœud) */
export function MaestroVisualRichIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="8" strokeDasharray="3 3" />
      <circle cx="17.6" cy="6.4" r="1.25" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Mode Simple & Épuré (cadre minimaliste divisé) */
export function MaestroVisualCleanIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <rect x="4" y="4.5" width="16" height="15" rx="2.5" />
      <path d="M10 4.5v15" />
      <circle cx="15" cy="9.5" r="1.1" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Révision / Lecture Cours (livre ouvert géométrique + nœud) */
export function MaestroStudyIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M3.5 6.5h6a2.5 2.5 0 0 1 2.5 2.5v10a2 2 0 0 0-2-2h-6.5z" />
      <path d="M20.5 6.5h-6A2.5 2.5 0 0 0 12 9v10a2 2 0 0 1 2-2h6.5z" />
      <circle cx="12" cy="5" r="1.15" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Clé API BYOK (profil clé géométrique + nœud constellation) */
export function MaestroKeyIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="8" cy="12" r="3.5" />
      <path d="M11.5 12h8.5" />
      <path d="M17 12v2.8" />
      <path d="M19.8 12v2" />
      <circle cx="8" cy="12" r="1.1" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Cartouches & Builds (.maestro) */
export function MaestroBuildsIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z" />
      <path d="M4.5 7.7L12 12l7.5-4.3" />
      <path d="M12 12v8.5" />
      <circle cx="12" cy="12" r="1.2" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Interconnexion Bridge (anneaux jumeaux) */
export function MaestroBridgeIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="7.5" cy="12" r="3.5" />
      <circle cx="16.5" cy="12" r="3.5" />
      <path d="M11 12h2" />
      <circle cx="12" cy="12" r="1.1" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Portail & Modèles (grille 4 quadrants + étoile centrale) */
export function MaestroPortalIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <circle cx="12" cy="12" r="1.25" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Tutoriel & Guide (boussole géométrique) */
export function MaestroTutorialIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M14.8 9.2l-1.8 4.4-4.4 1.8 1.8-4.4z" />
      <circle cx="12" cy="12" r="1.05" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Recentrage Galaxie (viseur orbital + cœur sage) */
export function MaestroRecenterIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5v3" />
      <path d="M12 18.5v3" />
      <path d="M2.5 12h3" />
      <path d="M18.5 12h3" />
      <circle cx="12" cy="12" r="1.5" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}

/** Synthèse & Génération IA (constellation 4 branches fine) */
export function MaestroSparkIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <path d="M12 3.5v17" />
      <path d="M3.5 12h17" />
      <path d="M6.8 6.8l10.4 10.4" strokeOpacity="0.45" />
      <path d="M17.2 6.8L6.8 17.2" strokeOpacity="0.45" />
      <circle cx="12" cy="12" r="1.8" fill={STAR_NODE} stroke="none" />
      <circle cx="12" cy="3.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Projet A à Z (système orbital étoile centrale + anneaux carmin + nœuds jalons) */
export function MaestroProjectIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg {...baseProps(size, className, rest)}>
      <circle cx="12" cy="12" r="3.1" fill={STAR_NODE} stroke="none" />
      <circle cx="12" cy="12" r="6.5" strokeOpacity="0.65" />
      <ellipse cx="12" cy="12" rx="9.5" ry="4.4" transform="rotate(-24 12 12)" />
      <circle cx="18.2" cy="8.1" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="5.8" cy="15.9" r="1.2" fill={STAR_NODE} stroke="none" />
      <circle cx="12" cy="5.5" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Moteurs IA (noyau IA / étoile orbitale à 4 branches entourée d'un anneau Éclipse) */
export function MaestroAiCoreIcon({
  size = 16,
  className = '',
  ...rest
}: MaestroIconProps) {
  return (
    <svg
      {...baseProps(size, className, rest)}
      strokeWidth={1.3}
    >
      <circle cx="12" cy="12" r="8.6" strokeOpacity="0.62" />
      <ellipse
        cx="12"
        cy="12"
        rx="10.2"
        ry="4.2"
        transform="rotate(-26 12 12)"
        strokeOpacity="0.45"
      />
      <path d="M12 5.4Q12.85 11.15 18.6 12Q12.85 12.85 12 18.6Q11.15 12.85 5.4 12Q11.15 11.15 12 5.4Z" />
      <circle cx="12" cy="12" r="1.35" fill={STAR_NODE} stroke="none" />
      <circle cx="18.4" cy="6.1" r="1.05" fill={STAR_NODE} stroke="none" />
    </svg>
  );
}
