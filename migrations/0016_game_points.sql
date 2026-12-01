-- Ce qu'une partie a rapporté à chaque joueur, gardé avec la partie. Depuis ce barème, les points suivent le temps joué
-- (src/shared/ranking.ts, gamePoints) : on ne peut plus les recalculer d'après la seule place, il faut les noter.
-- NULL pour les parties d'avant : leur historique les recalcule avec l'ancien barème (rankingPoints), celui qu'elles ont
-- vraiment rapporté.
ALTER TABLE game_players ADD COLUMN points INTEGER;
