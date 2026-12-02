/**
 * Le renderer ne peut lire et écrire que là où l'utilisateur l'a décidé : fichiers choisis dans
 * une boîte de dialogue, ouverts depuis le Finder, ou présents dans la bibliothèque de projets.
 */
export const allowedProjectPaths = new Set<string>()
export const allowedExportPaths = new Set<string>()
