-- La modération : signaler un joueur, l'avertir, garder les annonces envoyées à tout le site ; et un index pour les
-- statistiques de l'admin.
-- Les règles (raisons, limites, durées) sont dans src/shared/playerReport.ts.

-- Un joueur en signale un autre. Le contexte vient du serveur (la table, la dernière partie jouée ensemble) ; les messages
-- du chat viennent de celui qui signale, tels qu'il les a vus, et s'effacent au bout de 90 jours. Le signalement part au
-- bout d'un an. Le compte signalé supprimé emporte ses signalements ; celui de l'auteur laisse le signalement sans auteur.
CREATE TABLE player_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- insultes, triche, antijeu, pseudo, spam ou autre
  reason TEXT NOT NULL,
  comment TEXT,
  room_code TEXT,
  -- Le jeu de la table ou de la dernière partie commune, pour filtrer
  game TEXT,
  -- JSON : PlayerReportContext
  context TEXT,
  -- JSON : ReportedChatLine[], effacé au bout de 90 jours
  chat TEXT,
  -- new, dismissed, warned ou banned
  status TEXT NOT NULL DEFAULT 'new',
  handled_at INTEGER,
  handled_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX player_reports_by_target ON player_reports (target_id, created_at);
CREATE INDEX player_reports_by_reporter ON player_reports (reporter_id, created_at);
CREATE INDEX player_reports_by_status ON player_reports (status, created_at);

-- Les avertissements de l'admin : le joueur les lit une fois, à sa prochaine visite. Gardés un an.
CREATE TABLE player_warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  from_name TEXT,
  created_at INTEGER NOT NULL,
  seen_at INTEGER
);

CREATE INDEX player_warnings_by_user ON player_warnings (user_id, created_at);

-- Les statistiques et les dernières parties de l'admin lisent les parties par date de fin
CREATE INDEX IF NOT EXISTS games_by_end ON games (ended_at);

-- Les annonces envoyées à tout le site (le hub ne garde que celle en cours) : pour les relire et en renvoyer une
CREATE TABLE announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  from_name TEXT,
  created_at INTEGER NOT NULL
);
