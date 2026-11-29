
const fs = require("node:fs");

const {
  matchInjuryPlayer
} = require("./nfl_injury_matching.js");

const data = JSON.parse(
  fs.readFileSync(
    "./nfl_injuries_combined.json",
    "utf8"
  )
);

async function main() {
  const response = await fetch(
    "https://api.sleeper.app/v1/players/nfl"
  );

  if (!response.ok) {
    throw new Error(
      `Sleeper API returned HTTP ${response.status}`
    );
  }

  const sleeperPlayers = await response.json();

  let matched = 0;
  let unmatched = 0;

  const examples = [];
  const matchedRecords = new Set();

  for (const [id, player] of Object.entries(
    sleeperPlayers
  )) {
    if (!player?.team) continue;

    const sleeper = {
      name: player.full_name ||
        [player.first_name, player.last_name]
          .filter(Boolean).join(" "),
      team: player.team,
      position: player.position
    };

    const result = matchInjuryPlayer(
      sleeper,
      data.teams
    );

    if (result) {
      matched++;

      matchedRecords.add(
        `${result.team}|` +
        `${result.player.player}|` +
        `${result.player.position}`
      );

      if (examples.length < 15) {
        examples.push({
          sleeper_id: id,
          name: sleeper.name,
          team: sleeper.team,
          position: sleeper.position,
          injury: result.player.injury
        });
      }
    } else {
      unmatched++;
    }
  }

  console.log("\nNFL/SLEEPER MATCH DIAGNOSTIC");
  console.log(
    "NFL injury records:",
    data.coverage.total_players
  );
  console.log(
    "Matched Sleeper players:",
    matched
  );
  console.log(
    "Unique NFL records matched:",
    matchedRecords.size
  );
  console.log(
    "Other Sleeper players checked:",
    unmatched
  );

  console.table(examples);
}

main().catch(error => {
  console.error(
    "Matching diagnostic failed:",
    error.message
  );
  process.exitCode = 1;
});
