import fs from "node:fs";
import path from "node:path";
import { buildPlayerId, INTERNATIONAL_TEAMS } from "../services/internationalTeams";

const USER_AGENT = "KrikbuzzLive/1.0 (https://github.com/sachinsingh999/krikbuzz; educational-demo)";

function cleanUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("utm_source");
    parsed.searchParams.delete("utm_campaign");
    parsed.searchParams.delete("utm_content");
    return parsed.toString();
  } catch {
    return url;
  }
}

function isUsablePortraitUrl(url?: string | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (!lower.startsWith("https://")) return false;
  if (lower.includes(".svg") || lower.includes("flag_of_") || lower.includes("commons-logo")) {
    return false;
  }
  return true;
}

async function fetchTheSportsDbPortrait(name: string): Promise<string | null> {
  const encoded = encodeURIComponent(name);
  const url = `https://www.thesportsdb.com/api/v1/json/123/searchplayers.php?p=${encoded}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      player?: Array<{
        strPlayer?: string;
        strSport?: string;
        strThumb?: string | null;
        strCutout?: string | null;
      }> | null;
    };
    const players = data.player ?? [];
    const target = name.toLowerCase().trim();
    const match = players.find(
      (pl) =>
        (pl.strSport ?? "").toLowerCase() === "cricket" &&
        (pl.strPlayer ?? "").toLowerCase().trim() === target &&
        (isUsablePortraitUrl(pl.strCutout) || isUsablePortraitUrl(pl.strThumb)),
    );
    if (!match) return null;
    return cleanUrl(match.strCutout || match.strThumb || "");
  } catch {
    return null;
  }
}

async function main() {
  const backendOut = path.resolve(__dirname, "../data/playerImages.json");
  const frontendOut = path.resolve(__dirname, "../../../frontend/src/data/playerImages.json");

  let existing: Record<string, string> = {};
  if (fs.existsSync(backendOut)) {
    try {
      existing = JSON.parse(fs.readFileSync(backendOut, "utf8")) as Record<string, string>;
    } catch {
      existing = {};
    }
  }

  // Clean existing URLs (strip utm_* query params)
  const imageMap: Record<string, string> = {};
  for (const [k, v] of Object.entries(existing)) {
    imageMap[k] = cleanUrl(v);
  }

  const missingJobs: Array<{ playerId: string; team: string; name: string }> = [];
  for (const team of INTERNATIONAL_TEAMS) {
    for (const pl of team.players) {
      const playerId = buildPlayerId(team.code, pl.name);
      if (!imageMap[playerId]) {
        missingJobs.push({ playerId, team: team.code, name: pl.name });
      }
    }
  }

  console.log(
    `Loaded ${Object.keys(imageMap).length} verified Wikimedia portraits. Checking ${missingJobs.length} remaining players on TheSportsDB...`,
  );

  let added = 0;
  for (let i = 0; i < missingJobs.length; i++) {
    const job = missingJobs[i];
    const url = await fetchTheSportsDbPortrait(job.name);
    if (url) {
      imageMap[job.playerId] = url;
      added += 1;
      console.log(`  + ${job.team} · ${job.name}`);
    }
    if ((i + 1) % 30 === 0 || i + 1 === missingJobs.length) {
      console.log(`Progress: ${i + 1}/${missingJobs.length} (total ${Object.keys(imageMap).length}/220)`);
    }
    await new Promise((r) => setTimeout(r, 450));
  }

  const sorted: Record<string, string> = {};
  for (const key of Object.keys(imageMap).sort()) {
    sorted[key] = imageMap[key];
  }

  fs.mkdirSync(path.dirname(backendOut), { recursive: true });
  fs.mkdirSync(path.dirname(frontendOut), { recursive: true });
  const json = JSON.stringify(sorted, null, 2) + "\n";
  fs.writeFileSync(backendOut, json, "utf8");
  fs.writeFileSync(frontendOut, json, "utf8");

  console.log(
    `\nDone! Added ${added} portraits from TheSportsDB. Total verified: ${Object.keys(sorted).length}/220.`,
  );
}

main().catch((err) => {
  console.error("Failed to sync player images:", err);
  process.exit(1);
});
