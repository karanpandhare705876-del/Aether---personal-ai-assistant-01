export interface GamingMatchRecord {
  id: string;
  date?: string;
  mode?: string;
  result: "win" | "loss" | "draw";
  kills?: number;
  deaths?: number;
  assists?: number;
  score?: number;
  rating?: number;
  durationMin?: number;
}

export interface GamingTelemetryReport {
  sourceLabel: string;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePercent: number;
  avgScore: number | null;
  avgKda: number | null;
  latestRating: number | null;
  ratingDelta: number | null;
  trendDirection: "improving" | "declining" | "steady" | "insufficient_data";
  strengths: string[];
  weaknesses: string[];
  matchComparison: {
    recentWindowAvgScore: number | null;
    previousWindowAvgScore: number | null;
    recentWinRatePercent: number;
    previousWinRatePercent: number;
  };
  recentMatches: GamingMatchRecord[];
}

export interface PublicGamingStatsResponse {
  platform: "chess_com" | "opendota";
  handleOrId: string;
  displayName: string;
  fetchedAt: number;
  summaryMetrics: Array<{ label: string; value: string }>;
  strengths: string[];
  weaknesses: string[];
}

function parseResultToken(raw: unknown): "win" | "loss" | "draw" {
  const s = String(raw ?? "").trim().toLowerCase();
  if (["w", "win", "won", "victory", "1", "true"].includes(s)) return "win";
  if (["d", "draw", "tie", "0.5"].includes(s)) return "draw";
  return "loss";
}

function toNum(v: unknown): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error("CSV data needs a header row and at least one match row.");
  }
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  return lines.slice(1, 501).map((line) => {
    const cols = line.split(",").map((c) => c.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? "";
    });
    return row;
  });
}

export function parseGamingTelemetryPayload(
  rawText: string
): GamingMatchRecord[] {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Match dataset is empty.");
  }

  let rawRecords: Array<Record<string, unknown>>;
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { matches?: unknown[] }).matches)
      ? (parsed as { matches: unknown[] }).matches
      : null;
    if (!arr || arr.length === 0) {
      throw new Error("JSON dataset must be an array of match objects or { matches: [...] }.");
    }
    rawRecords = arr.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null);
  } else {
    rawRecords = parseCsvRows(trimmed);
  }

  if (rawRecords.length === 0) {
    throw new Error("No valid match records found.");
  }

  return rawRecords.slice(0, 500).map((r, idx) => ({
    id: String(r.id ?? r.match_id ?? `match-${idx + 1}`),
    date: r.date ? String(r.date) : r.played_at ? String(r.played_at) : undefined,
    mode: r.mode ? String(r.mode) : r.game ? String(r.game) : undefined,
    result: parseResultToken(r.result ?? r.outcome ?? r.win),
    kills: toNum(r.kills ?? r.k),
    deaths: toNum(r.deaths ?? r.d),
    assists: toNum(r.assists ?? r.a),
    score: toNum(r.score ?? r.points ?? r.accuracy),
    rating: toNum(r.rating ?? r.mmr ?? r.elo),
    durationMin: toNum(r.duration_min ?? r.duration ?? r.minutes),
  }));
}

export function analyzeMatchDataset(
  matches: GamingMatchRecord[],
  sourceLabel = "Uploaded Telemetry"
): GamingTelemetryReport {
  if (!Array.isArray(matches) || matches.length === 0) {
    throw new Error("At least one match record is required for analysis.");
  }

  const totalMatches = matches.length;
  const wins = matches.filter((m) => m.result === "win").length;
  const losses = matches.filter((m) => m.result === "loss").length;
  const draws = matches.filter((m) => m.result === "draw").length;
  const winRatePercent = Math.round((wins / totalMatches) * 100);

  const scores = matches.map((m) => m.score).filter((v): v is number => typeof v === "number");
  const avgScore =
    scores.length > 0
      ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1))
      : null;

  const kdas = matches
    .filter((m) => typeof m.kills === "number" && typeof m.deaths === "number")
    .map((m) => ((m.kills ?? 0) + (m.assists ?? 0)) / Math.max(1, m.deaths ?? 1));
  const avgKda =
    kdas.length > 0
      ? Number((kdas.reduce((a, b) => a + b, 0) / kdas.length).toFixed(2))
      : null;

  const ratings = matches.map((m) => m.rating).filter((v): v is number => typeof v === "number");
  const latestRating = ratings.length > 0 ? ratings[ratings.length - 1] : null;
  const ratingDelta =
    ratings.length >= 2 ? Number((ratings[ratings.length - 1] - ratings[0]).toFixed(1)) : null;

  const half = Math.max(1, Math.floor(totalMatches / 2));
  const firstHalf = matches.slice(0, half);
  const secondHalf = matches.slice(half);

  const previousWinRatePercent = Math.round(
    (firstHalf.filter((m) => m.result === "win").length / firstHalf.length) * 100
  );
  const recentWinRatePercent =
    secondHalf.length > 0
      ? Math.round((secondHalf.filter((m) => m.result === "win").length / secondHalf.length) * 100)
      : previousWinRatePercent;

  const firstScores = firstHalf.map((m) => m.score).filter((v): v is number => typeof v === "number");
  const secondScores = secondHalf.map((m) => m.score).filter((v): v is number => typeof v === "number");
  const previousWindowAvgScore =
    firstScores.length > 0
      ? Number((firstScores.reduce((a, b) => a + b, 0) / firstScores.length).toFixed(1))
      : null;
  const recentWindowAvgScore =
    secondScores.length > 0
      ? Number((secondScores.reduce((a, b) => a + b, 0) / secondScores.length).toFixed(1))
      : previousWindowAvgScore;

  let trendDirection: GamingTelemetryReport["trendDirection"] = "insufficient_data";
  if (totalMatches >= 2) {
    if (ratingDelta !== null && ratingDelta >= 15) trendDirection = "improving";
    else if (ratingDelta !== null && ratingDelta <= -15) trendDirection = "declining";
    else if (recentWinRatePercent - previousWinRatePercent >= 8) trendDirection = "improving";
    else if (recentWinRatePercent - previousWinRatePercent <= -8) trendDirection = "declining";
    else trendDirection = "steady";
  }

  const strengths: string[] = [];
  const weaknesses: string[] = [];

  if (winRatePercent >= 55) strengths.push(`Strong overall win rate (${winRatePercent}% across ${totalMatches} matches).`);
  else if (winRatePercent < 45) weaknesses.push(`Low overall win rate (${winRatePercent}%); review loss causes before ranked queues.`);

  if (avgKda !== null) {
    if (avgKda >= 2.5) strengths.push(`High combat efficiency with ${avgKda} average KDA.`);
    else if (avgKda < 1.4) weaknesses.push(`High death rate suppressing KDA (${avgKda}); tighten positioning and disengagement.`);
  }

  if (trendDirection === "improving") {
    strengths.push("Recent match window outperforms earlier baseline.");
  } else if (trendDirection === "declining") {
    weaknesses.push("Recent match performance dipped compared to earlier matches.");
  }

  if (strengths.length === 0) {
    strengths.push("Consistent match participation logged cleanly for longitudinal tracking.");
  }
  if (weaknesses.length === 0) {
    weaknesses.push("No severe statistical drop detected; upload larger datasets for deeper mode breakdown.");
  }

  return {
    sourceLabel,
    totalMatches,
    wins,
    losses,
    draws,
    winRatePercent,
    avgScore,
    avgKda,
    latestRating,
    ratingDelta,
    trendDirection,
    strengths,
    weaknesses,
    matchComparison: {
      recentWindowAvgScore,
      previousWindowAvgScore,
      recentWinRatePercent,
      previousWinRatePercent,
    },
    recentMatches: matches.slice(-8).reverse(),
  };
}

export async function fetchPublicGamingStats(params: {
  platform: "chess_com" | "opendota";
  handleOrId: string;
}): Promise<PublicGamingStatsResponse> {
  const cleanId = params.handleOrId.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    if (params.platform === "chess_com") {
      if (!/^[a-zA-Z0-9_-]{2,40}$/.test(cleanId)) {
        throw new Error("Chess.com username must be 2-40 letters, numbers, '-' or '_'.");
      }
      const url = `https://api.chess.com/pub/player/${encodeURIComponent(cleanId.toLowerCase())}/stats`;
      const resp = await fetch(url, {
        headers: { "User-Agent": "AETHER-Personal-AI-OS/1.0" },
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw new Error(`Chess.com public stats API returned HTTP ${resp.status}.`);
      }
      const data = (await resp.json()) as {
        chess_rapid?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
        chess_blitz?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
        chess_bullet?: { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } };
      };
      const modes = [
        { label: "Rapid", entry: data.chess_rapid },
        { label: "Blitz", entry: data.chess_blitz },
        { label: "Bullet", entry: data.chess_bullet },
      ];
      const summaryMetrics: Array<{ label: string; value: string }> = [];
      const strengths: string[] = [];
      const weaknesses: string[] = [];

      for (const m of modes) {
        const rating = m.entry?.last?.rating;
        const w = m.entry?.record?.win ?? 0;
        const l = m.entry?.record?.loss ?? 0;
        const d = m.entry?.record?.draw ?? 0;
        const total = w + l + d;
        const wr = total > 0 ? Math.round((w / total) * 100) : 0;
        if (typeof rating === "number") {
          summaryMetrics.push({
            label: `${m.label} Rating`,
            value: `${rating} (${wr}% WR · ${total} games)`,
          });
          if (wr >= 53) strengths.push(`${m.label} shows positive net win rate (${wr}% across ${total} games).`);
          else if (total >= 20 && wr < 47) weaknesses.push(`${m.label} win rate (${wr}%) lags behind other time controls.`);
        }
      }

      if (summaryMetrics.length === 0) {
        summaryMetrics.push({ label: "Public Modes", value: "No rated rapid/blitz/bullet games yet" });
      }
      if (strengths.length === 0) strengths.push("Public Chess.com profile telemetry retrieved live.");
      if (weaknesses.length === 0) weaknesses.push("Export PGN/JSON match logs for per-move blunder breakdown.");

      return {
        platform: "chess_com",
        handleOrId: cleanId,
        displayName: `Chess.com · ${cleanId}`,
        fetchedAt: Date.now(),
        summaryMetrics,
        strengths,
        weaknesses,
      };
    }

    if (!/^[0-9]{4,14}$/.test(cleanId)) {
      throw new Error("OpenDota Account ID must be a numeric Steam32 ID (4-14 digits).");
    }
    const [playerResp, wlResp] = await Promise.all([
      fetch(`https://api.opendota.com/api/players/${cleanId}`, { signal: controller.signal }),
      fetch(`https://api.opendota.com/api/players/${cleanId}/wl`, { signal: controller.signal }),
    ]);
    if (!playerResp.ok || !wlResp.ok) {
      throw new Error(`OpenDota API returned HTTP ${playerResp.status}/${wlResp.status}.`);
    }
    const player = (await playerResp.json()) as {
      profile?: { personaname?: string };
      rank_tier?: number | null;
      leaderboard_rank?: number | null;
    };
    const wl = (await wlResp.json()) as { win?: number; lose?: number };
    const win = wl.win ?? 0;
    const lose = wl.lose ?? 0;
    const total = win + lose;
    const wr = total > 0 ? Math.round((win / total) * 100) : 0;

    return {
      platform: "opendota",
      handleOrId: cleanId,
      displayName: player.profile?.personaname || `OpenDota #${cleanId}`,
      fetchedAt: Date.now(),
      summaryMetrics: [
        { label: "Total Matches", value: String(total) },
        { label: "Win / Loss", value: `${win}W - ${lose}L (${wr}% WR)` },
        { label: "Rank Tier", value: player.rank_tier ? String(player.rank_tier) : "Unranked / Private" },
      ],
      strengths:
        wr >= 52
          ? [`Positive lifetime win rate (${wr}% across ${total} matches).`]
          : ["Public OpenDota match summary retrieved live."],
      weaknesses:
        wr < 49 && total >= 15
          ? [`Win rate sits at ${wr}%; upload recent match CSV/JSON to isolate role/KDA gaps.`]
          : ["For hero-specific mechanics, upload exported match telemetry JSON/CSV."],
    };
  } finally {
    clearTimeout(timer);
  }
}
