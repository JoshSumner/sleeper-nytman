/*
 * NFL staging snapshot preservation.
 * Never approves records for production.
 */

"use strict";

function validateSnapshot(snapshot) {
  if (
    !snapshot ||
    snapshot.staging_only !== true ||
    snapshot.production_verified !== 0 ||
    !Number.isInteger(snapshot.season) ||
    !Number.isInteger(snapshot.week) ||
    !["REG", "PRE", "POST"].includes(snapshot.season_type) ||
    !Array.isArray(snapshot.events) ||
    !Number.isFinite(Date.parse(snapshot.generated_at))
  ) {
    throw new Error("Invalid staging snapshot");
  }

  const keys = new Set();

  for (const event of snapshot.events) {
    if (
      event.production_eligible !== false ||
      !event.team ||
      !event.game_id ||
      !event.player ||
      !/^\d{4}-\d{2}-\d{2}$/.test(
        event.practice_date || ""
      ) ||
      !Array.isArray(event.observations) ||
      !event.observations.length
    ) {
      throw new Error("Invalid staging event");
    }

    for (const observation of event.observations) {
      if (
        observation.season !== snapshot.season ||
        observation.week !== snapshot.week ||
        observation.season_type !== snapshot.season_type ||
        observation.team !== event.team ||
        observation.game_id !== event.game_id ||
        observation.practice_date !== event.practice_date
      ) {
        throw new Error("Mixed reporting context");
      }
    }

    const key = eventKey(event);

    if (keys.has(key)) {
      throw new Error("Duplicate staging event");
    }

    keys.add(key);
  }
}

function eventKey(event) {
  return JSON.stringify([
    event.team,
    String(event.game_id),
    String(event.player).trim().toLowerCase(),
    event.practice_date
  ]);
}

function samePeriod(first, second) {
  return (
    first.season === second.season &&
    first.week === second.week &&
    first.season_type === second.season_type
  );
}

function copyEvent(event, fields) {
  return {
    ...structuredClone(event),
    ...fields,
    production_eligible: false
  };
}

function mergeStagingSnapshots(previous, current) {
  validateSnapshot(current);

  if (previous != null) {
    validateSnapshot(previous);

    if (
      Date.parse(previous.generated_at) >
      Date.parse(current.generated_at)
    ) {
      throw new Error("Current snapshot is older than previous snapshot");
    }
  }

  const preservePrevious =
    previous != null &&
    samePeriod(previous, current);

  const priorEvents = new Map();

  if (preservePrevious) {
    for (const event of previous.events) {
      priorEvents.set(eventKey(event), event);
    }
  }

  const events = [];

  const preservation = {
    added: 0,
    refreshed: 0,
    retained: 0,
    conflicts: 0,
    period_reset: previous != null && !preservePrevious
  };

  for (const event of current.events) {
    const key = eventKey(event);
    const old = priorEvents.get(key);

    priorEvents.delete(key);

    if (!old) {
      preservation.added++;

      events.push(copyEvent(event, {
        preservation_status: "NEW",
        first_seen_at: current.generated_at,
        last_seen_at: current.generated_at
      }));

      continue;
    }

    const identityConflict =
      old.sleeper_id != null &&
      event.sleeper_id != null &&
      old.sleeper_id !== event.sleeper_id;

    const participationConflict =
      old.status !== event.status;

    const unresolvedConflict =
      old.preservation_status === "CONFLICT" ||
      event.preservation_status === "CONFLICT";

    const oldEvidence = [
      ...(old.prior_observations || []),
      ...old.observations
    ];

    const evidence = [
      ...oldEvidence,
      ...event.observations
    ];

    const uniqueEvidence = [
      ...new Map(
        evidence.map(item => [
          JSON.stringify(item),
          item
        ])
      ).values()
    ];

    const estimates = new Set(
      uniqueEvidence
        .map(item => item.estimated)
        .filter(value => typeof value === "boolean")
    );

    const estimatedConflict = estimates.size > 1;

    if (
      identityConflict ||
      participationConflict ||
      estimatedConflict ||
      unresolvedConflict
    ) {
      preservation.conflicts++;

      events.push(copyEvent(event, {
        preservation_status: "CONFLICT",
        status: null,
        prior_observations: uniqueEvidence,
        first_seen_at:
          old.first_seen_at ||
          previous.generated_at,
        last_seen_at: current.generated_at,
        conflict_details: {
          identity: identityConflict,
          participation: participationConflict,
          estimated: estimatedConflict,
          previously_unresolved: unresolvedConflict
        }
      }));

      continue;
    }

    preservation.refreshed++;

    events.push(copyEvent(event, {
      preservation_status: "REFRESHED",
      prior_observations: uniqueEvidence,
      first_seen_at:
        old.first_seen_at ||
        previous.generated_at,
      last_seen_at: current.generated_at
    }));
  }

  for (const event of priorEvents.values()) {
    const conflicted =
      event.preservation_status === "CONFLICT";

    preservation.retained++;

    if (conflicted) {
      preservation.conflicts++;
    }

    events.push(copyEvent(event, {
      preservation_status:
        conflicted ? "CONFLICT" : "RETAINED",
      first_seen_at:
        event.first_seen_at ||
        previous.generated_at,
      last_seen_at:
        event.last_seen_at ||
        previous.generated_at
    }));
  }

  events.sort((first, second) =>
    eventKey(first).localeCompare(eventKey(second))
  );

  const identityCounts = {
    MATCHED: 0,
    AMBIGUOUS: 0,
    UNMATCHED: 0
  };

  for (const event of events) {
    if (
      Object.hasOwn(
        identityCounts,
        event.identity_status
      )
    ) {
      identityCounts[event.identity_status]++;
    }
  }

  return {
    ...structuredClone(current),
    staging_only: true,
    production_verified: 0,
    identity_counts: identityCounts,
    preservation,
    events
  };
}

module.exports = {
  mergeStagingSnapshots
};
