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

function mergeDatedEvidence(previous, current) {
  const observations = new Map();

  for (const evidence of [previous, current]) {
    for (const record of evidence?.observations || []) {
      const digest = record.source_metadata?.html_sha256;

      const key = record.source_url && digest
        ? JSON.stringify([
            record.season,
            record.week,
            record.season_type,
            record.team,
            record.game_id,
            String(record.player || "").trim().toLowerCase().replace(/\s+/g, " "),
            record.practice_date,
            record.source_url,
            digest,
            record.position,
            record.status,
            record.injury,
            record.estimated
          ])
        : JSON.stringify(["UNIDENTIFIED_EVIDENCE", observations.size]);

      if (!observations.has(key)) {
        observations.set(key, {
          ...structuredClone(record),
          capture_timestamps: [],
          production_eligible: false
        });
      }

      const stored = observations.get(key);

      const timestamps = [
        ...stored.capture_timestamps,
        ...(record.capture_timestamps || []),
        record.captured_at
      ].filter(value =>
        typeof value === "string" &&
        Number.isFinite(Date.parse(value))
      );

      stored.capture_timestamps = [...new Set(timestamps)]
        .sort((a, b) => Date.parse(a) - Date.parse(b));
    }
  }

  if (!observations.size) return undefined;

  const records = [...observations.values()];

  const timestamps = records
    .flatMap(record => record.capture_timestamps)
    .sort((a, b) => Date.parse(a) - Date.parse(b));

  const hasPrevious = Boolean(previous?.observations?.length);
  const hasCurrent = Boolean(current?.observations?.length);

  return {
    observations: records,
    latest_comparison: hasCurrent && current.latest_comparison
      ? structuredClone(current.latest_comparison)
      : null,
    first_seen_at: timestamps[0] || null,
    last_seen_at: timestamps[timestamps.length - 1] || null,
    preservation_status: hasCurrent
      ? (hasPrevious ? "REFRESHED" : "NEW")
      : "RETAINED",
    production_eligible: false
  };
}

function copyEvent(event, fields, previousDatedEvidence) {
  const result = {
    ...structuredClone(event),
    ...fields,
    production_eligible: false
  };

  const retained = fields.preservation_status === "RETAINED";

  const datedEvidence = mergeDatedEvidence(
    retained ? event.dated_evidence : previousDatedEvidence,
    retained ? undefined : event.dated_evidence
  );

  if (datedEvidence) {
    result.dated_evidence = datedEvidence;
  } else {
    delete result.dated_evidence;
  }

  return result;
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
      }, old.dated_evidence));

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
    }, old.dated_evidence));
  }

  for (const event of priorEvents.values()) {
    const conflicted =
      event.preservation_status === "CONFLICT";

    preservation.retained++;

    if (conflicted) {
      preservation.conflicts++;
    }

    const retainedEvent = structuredClone(event);
    delete retainedEvent.dated_evidence;

    events.push(copyEvent(retainedEvent, {
      preservation_status:
        conflicted ? "CONFLICT" : "RETAINED",
      first_seen_at:
        event.first_seen_at ||
        previous.generated_at,
      last_seen_at:
        event.last_seen_at ||
        previous.generated_at
    }, event.dated_evidence));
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
