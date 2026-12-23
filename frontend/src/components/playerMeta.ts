import type { InternationalTeam, TeamPlayer } from "../types";
import staticPlayerImages from "../data/playerImages.json";

const STATIC_PLAYER_IMAGES = staticPlayerImages as Record<string, string>;

const BATTER_STYLES: Record<string, string> = {
  "Rohit Sharma": "RHB",
  "Yashasvi Jaiswal": "LHB",
  "Virat Kohli": "RHB",
  "Suryakumar Yadav": "RHB",
  "Rishabh Pant": "LHB",
  "Hardik Pandya": "RHB",
  "Ravindra Jadeja": "LHB",
  "Axar Patel": "LHB",
  "Kuldeep Yadav": "LHB",
  "Jasprit Bumrah": "RHB",
  "Arshdeep Singh": "LHB",
  "Travis Head": "LHB",
  "Mitchell Marsh": "RHB",
  "Steve Smith": "RHB",
  "Glenn Maxwell": "RHB",
  "Marcus Stoinis": "RHB",
  "Tim David": "RHB",
  "Josh Inglis": "RHB",
  "Pat Cummins": "RHB",
  "Mitchell Starc": "LHB",
  "Adam Zampa": "RHB",
  "Josh Hazlewood": "LHB",
};

const BOWLER_STYLES: Record<string, string> = {
  "Jasprit Bumrah": "RF",
  "Arshdeep Singh": "LFM",
  "Hardik Pandya": "RFM",
  "Kuldeep Yadav": "LAC",
  "Axar Patel": "SLO",
  "Ravindra Jadeja": "SLO",
  "Mitchell Starc": "LF",
  "Josh Hazlewood": "RFM",
  "Pat Cummins": "RFM",
  "Adam Zampa": "LBG",
  "Glenn Maxwell": "OB",
  "Marcus Stoinis": "RM",
};

export const TEAM_LINEUPS: Record<string, readonly string[]> = {
  IND: [
    "Rohit Sharma",
    "Yashasvi Jaiswal",
    "Virat Kohli",
    "Suryakumar Yadav",
    "Rishabh Pant",
    "Hardik Pandya",
    "Ravindra Jadeja",
    "Axar Patel",
    "Kuldeep Yadav",
    "Jasprit Bumrah",
    "Arshdeep Singh",
  ],
  AUS: [
    "Travis Head",
    "Mitchell Marsh",
    "Steve Smith",
    "Glenn Maxwell",
    "Marcus Stoinis",
    "Tim David",
    "Josh Inglis",
    "Pat Cummins",
    "Mitchell Starc",
    "Adam Zampa",
    "Josh Hazlewood",
  ],
};

const dynamicCatalog = new Map<string, InternationalTeam>();
const playerById = new Map<string, TeamPlayer>();
const playerIdByTeamAndName = new Map<string, string>();
const playerImageCache = new Map<string, string | null>();

export function buildPlayerSlugId(team: string, name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${team.toLowerCase()}-${slug}`;
}

/** Hydrates the frontend lineup & ID-mapped player photo cache from GET /api/teams. */
export function registerTeamsCatalog(teams: InternationalTeam[]): void {
  dynamicCatalog.clear();
  playerById.clear();
  playerIdByTeamAndName.clear();
  playerImageCache.clear();
  for (const t of teams) {
    const code = t.code.toUpperCase();
    dynamicCatalog.set(code, t);
    for (const pl of t.players) {
      const pid = pl.id?.trim() || buildPlayerSlugId(code, pl.name);
      playerById.set(pid, { ...pl, id: pid });
      playerIdByTeamAndName.set(`${code}::${pl.name.toLowerCase()}`, pid);
      playerImageCache.set(pid, pl.imageUrl?.trim() || null);
    }
  }
}

export function resolvePlayerId(team: string, name: string): string {
  const key = `${team.toUpperCase()}::${name.toLowerCase()}`;
  return playerIdByTeamAndName.get(key) ?? buildPlayerSlugId(team, name);
}

export function getPlayerById(playerId: string): TeamPlayer | null {
  return playerById.get(playerId) ?? null;
}

export function getPlayerImageUrlById(playerId: string): string | null {
  if (playerImageCache.has(playerId)) {
    const cached = playerImageCache.get(playerId);
    if (cached) return cached;
  }
  return STATIC_PLAYER_IMAGES[playerId] ?? null;
}

export function getTeamInfo(code: string): InternationalTeam | null {
  return dynamicCatalog.get(code.toUpperCase()) ?? null;
}

export function getTeamPlayers(code: string): TeamPlayer[] {
  const team = dynamicCatalog.get(code.toUpperCase());
  if (!team) return [];
  return [...team.players].sort((a, b) => a.battingOrder - b.battingOrder);
}

export function getBatterStyle(name: string): string {
  return BATTER_STYLES[name] ?? "BAT";
}

export function getBowlerStyle(name: string): string {
  return BOWLER_STYLES[name] ?? "BOWL";
}

export function getTeamBattingLineup(team: string): readonly string[] {
  const dynamic = dynamicCatalog.get(team.toUpperCase());
  if (dynamic) {
    return [...dynamic.players]
      .sort((a, b) => a.battingOrder - b.battingOrder)
      .map((p) => p.name);
  }
  return TEAM_LINEUPS[team.toUpperCase()] ?? TEAM_LINEUPS.IND;
}
