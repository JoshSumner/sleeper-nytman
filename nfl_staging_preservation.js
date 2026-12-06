/*
 * NFL staging snapshot preservation.
 * Never approves records for production.
 */

"use strict";

const {
  isExcludedPracticeEvent,
  compactSourceMetadata
} = require("./build_nfl_injury_staging.js");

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

function datedEvidenceEventKey(record) {
  return JSON.stringify([
    record.team,
    record.game_id,
    String(record.player || "").trim().toLowerCase().replace(/\s+/g, " "),
    record.practice_date
  ]);
}

function validDatedObservation(record, event) {
  if (!record || typeof record !== "object" ||
      Array.isArray(record)) return false;

  const context = event.observations[0];

  return (
    record.season === context.season &&
    record.week === context.week &&
    record.season_type === context.season_type &&
    typeof record.player === "string" &&
    record.player.trim().length > 0 &&
    datedEvidenceEventKey(record) === datedEvidenceEventKey(event) &&
    ["DNP", "LP", "FP"].includes(record.status) &&
    typeof record.position === "string" &&
    record.position.trim().length > 0 &&
    typeof record.injury === "string" &&
    (record.estimated === null || typeof record.estimated === "boolean") &&
    record.production_eligible === false &&
    record.article_supported === false &&
    record.verification_status === "UNVERIFIED_PERIOD" &&
    (record.capture_timestamps == null ||
      Array.isArray(record.capture_timestamps))
  );
}

function validDatedObservations(evidence, event) {
  if (!evidence || !Array.isArray(evidence.observations)) {
    return [];
  }

  return evidence.observations.filter(record =>
    validDatedObservation(record, event)
  );
}

function mergeDatedEvidence(previous, current, event) {
  const observations = new Map();
  const previousRecords = validDatedObservations(previous, event);
  const currentRecords = validDatedObservations(current, event);

  for (const records of [previousRecords, currentRecords]) {
    for (const record of records) {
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

  const hasPrevious = previousRecords.length > 0;
  const hasCurrent = currentRecords.length > 0;

  const comparison = current?.latest_comparison;

  const validComparison = (
    hasCurrent &&
    currentRecords.length === current.observations.length &&
    comparison &&
    typeof comparison === "object" &&
    !Array.isArray(comparison) &&
    comparison.production_eligible === false &&
    datedEvidenceEventKey(comparison) === datedEvidenceEventKey(event) &&
    comparison.dated_candidate_count === currentRecords.length &&
    comparison.baseline_assessment?.production_eligible === false &&
    comparison.baseline_assessment?.article_supported === false &&
    comparison.combined_assessment?.production_eligible === false &&
    comparison.combined_assessment?.article_supported === false
  );

  return {
    observations: records,
    latest_comparison: validComparison
      ? structuredClone(comparison)
      : null,
    comparison_scope: validComparison
      ? "CURRENT_COLLECTION_ONLY"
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

  const datedEvidence = mergeDatedEvidence(
    previousDatedEvidence,
    event.dated_evidence,
    event
  );

  if (datedEvidence) {
    result.dated_evidence = datedEvidence;
  } else {
    delete result.dated_evidence;
  }

  return result;
}

function resolveSourceReferences(snapshot) {
  const result = structuredClone(snapshot);
  const registry = result.source_metadata || [];

  if (!Array.isArray(registry)) {
    throw new Error("Invalid source metadata registry");
  }

  for (const event of result.events) {
    const observations = [
      ...event.observations,
      ...(event.prior_observations || [])
    ];

    for (const observation of observations) {
      if (!Object.hasOwn(observation, "source_ref")) {
        continue;
      }

      const reference = observation.source_ref;

      const record =
        Number.isSafeInteger(reference) && reference > 0
          ? registry[reference - 1]
          : undefined;

      if (
        !record ||
        typeof record.source_capture_id !== "string" ||
        !/^[a-f0-9]{64}$/.test(record.source_capture_id) ||
        record.url !== observation.source_url ||
        String(record.game_id) !== String(event.game_id) ||
        (
          Object.hasOwn(observation, "source_capture_id") &&
          observation.source_capture_id !== record.source_capture_id
        )
      ) {
        throw new Error("Invalid practice report source reference");
      }

      observation.source_capture_id = record.source_capture_id;
      delete observation.source_ref;
    }
  }

  return result;
}

function canonicalEvidence(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalEvidence);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort().map(key => [
        key,
        canonicalEvidence(value[key])
      ])
    );
  }

  return value;
}

function deduplicateSourceObservations(evidence, metadata = []) {
  const captures = new Map();
  const observations = new Map();

  for (const record of metadata) {
    const id = record?.source_capture_id;

    if (typeof id !== "string" ||
        !/^[a-f0-9]{64}$/.test(id)) {
      continue;
    }

    if (
      captures.has(id) &&
      JSON.stringify(canonicalEvidence(captures.get(id))) !==
        JSON.stringify(canonicalEvidence(record))
    ) {
      throw new Error("Conflicting source capture metadata");
    }

    captures.set(id, record);
  }

  for (const observation of evidence) {
    const record = captures.get(
      observation.source_capture_id
    );

    const validCapture = (
      !Object.hasOwn(observation, "source_ref") &&
      record &&
      typeof observation.source_url === "string" &&
      record.url === observation.source_url &&
      String(record.game_id) === String(observation.game_id) &&
      typeof record.captured_at === "string" &&
      Number.isFinite(Date.parse(record.captured_at))
    );

    if (!validCapture) {
      const key = JSON.stringify([
        "EXACT",
        observation
      ]);

      observations.set(
        key,
        structuredClone(observation)
      );

      continue;
    }

    const substantiveObservation = structuredClone(
      observation
    );

    delete substantiveObservation.source_capture_id;
    delete substantiveObservation.source_first_seen_at;
    delete substantiveObservation.source_last_seen_at;

    const substantiveMetadata = structuredClone(record);

    delete substantiveMetadata.source_capture_id;
    delete substantiveMetadata.html_sha256;
    delete substantiveMetadata.captured_at;

    const key = JSON.stringify([
      "SOURCE_EVIDENCE",
      canonicalEvidence(substantiveObservation),
      canonicalEvidence(substantiveMetadata)
    ]);

    const previous = observations.get(key);

    const timestamps = [
      previous?.source_first_seen_at,
      previous?.source_last_seen_at,
      observation.source_first_seen_at,
      observation.source_last_seen_at,
      record.captured_at
    ].filter(value =>
      typeof value === "string" &&
      Number.isFinite(Date.parse(value))
    ).sort((a, b) =>
      Date.parse(a) - Date.parse(b)
    );

    const previousCapture = captures.get(
      previous?.source_capture_id
    );

    const useCurrent = (
      !previous ||
      Date.parse(record.captured_at) >=
        Date.parse(previousCapture.captured_at)
    );

    const retained = structuredClone(
      useCurrent ? observation : previous
    );

    retained.source_first_seen_at = timestamps[0];
    retained.source_last_seen_at =
      timestamps[timestamps.length - 1];

    observations.set(key, retained);
  }

  return [...observations.values()];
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

  current = resolveSourceReferences(current);

  if (preservePrevious) {
    previous = resolveSourceReferences(previous);
  }

  const sourceMetadata = [
    ...(preservePrevious ? previous.source_metadata || [] : []),
    ...(current.source_metadata || [])
  ].map(canonicalEvidence);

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

    if (isExcludedPracticeEvent(event)) continue;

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

    const uniqueEvidence = deduplicateSourceObservations(
      evidence,
      sourceMetadata
    );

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
    if (isExcludedPracticeEvent(event)) continue;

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

  const result = {
    ...structuredClone(current),
    staging_only: true,
    production_verified: 0,
    identity_counts: identityCounts,
    preservation,
    events
  };

  return compactSourceMetadata(
    result,
    sourceMetadata
  );
}

module.exports = {
  mergeStagingSnapshots,
  resolveSourceReferences,
  deduplicateSourceObservations
};
