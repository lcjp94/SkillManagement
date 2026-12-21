// Les valeurs permises dans le catalogue des équipes. Fichier sans données : l'interface peut l'importer sans embarquer le catalogue.
export const EQUIPES = ['attack', 'recon', 'reverse', 'code', 'guard'] as const
export type EquipeId = (typeof EQUIPES)[number]
export const NATURES = ['collection-de-skills', 'extension-claude', 'serveur-mcp', 'outil', 'extension-logiciel-tiers', 'lecture'] as const
/** Comment l'élément se poserait. « guide » : l'application explique, la personne installe. */
export const VOIES = ['plugin', 'skills', 'npm', 'uv', 'guide', 'lien', 'aucune'] as const
/** « a-decider » : plusieurs dépôts ou un doute non levé, le choix revient à la personne qui porte le projet. */
export const STATUTS = ['retenu', 'retenu-guide', 'a-decider', 'ecarte'] as const
