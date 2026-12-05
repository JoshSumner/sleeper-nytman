"use strict";

/*
 * NFL staging snapshot meaningful change detection.
 *
 * Ignores explicitly identified collection metadata
 * and normalizes object key and event ordering.
 *
 * Does not authorize publication or modify snapshots.
 */

const {
  createHash
} = require("node:crypto");

const {
  validateStagingSnapshot
} = require("./nfl_staging_snapshot_validation.js");

const ignoredSnapshotFields = new Set([
  "generated_at",
  "schedule_generated_at",
  "identity_counts",
  "preservation"
]);

const ignoredEventFields = new Set([
  "first_seen_at",
  "last_seen_at"
]);

function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (
    value &&
    typeof value === "object"
  ) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [
          key,
          canonicalize(value[key])
        ])
    );
  }

  return value;
}

function canonicalString(value) {
  return JSON.stringify(
    canonicalize(value)
  );
}

function sortCollection(values) {
  return values
    .map(canonicalize)
    .sort((left, right) => {
      const a = canonicalString(left);
      const b = canonicalString(right);

      return a < b ? -1 : a > b ? 1 : 0;
    });
}

function normalizeEvent(event) {
  const normalized = Object.fromEntries(
    Object.entries(event).filter(
      ([key]) => !ignoredEventFields.has(key)
    )
  );

  for (const field of [
    "observations",
    "prior_observations",
    "position_labels",
    "candidate_ids"
  ]) {
    if (Array.isArray(normalized[field])) {
      normalized[field] = sortCollection(
        normalized[field]
      );
    }
  }

  if (
    normalized.dated_evidence &&
    typeof normalized.dated_evidence === "object" &&
    !Array.isArray(normalized.dated_evidence)
  ) {
    const evidence = Object.fromEntries(
      Object.entries(normalized.dated_evidence).filter(
        ([key]) => !ignoredEventFields.has(key)
      )
    );

    if (Array.isArray(evidence.observations)) {
      evidence.observations = sortCollection(
        evidence.observations.map(observation => {
          if (!observation || typeof observation !== "object" || Array.isArray(observation)) {
            return observation;
          }

          return Object.fromEntries(
            Object.entries(observation).filter(
              ([key]) => !["captured_at", "capture_timestamps"].includes(key)
            )
          );
        })
      );
    }

    normalized.dated_evidence = evidence;
  }

  return canonicalize(normalized);
}

function meaningfulSnapshot(snapshot) {
  const normalized = Object.fromEntries(
    Object.entries(snapshot).filter(
      ([key]) => !ignoredSnapshotFields.has(key)
    )
  );

  normalized.events = sortCollection(
    snapshot.events.map(normalizeEvent)
  );

  normalized.teams_without_games =
    sortCollection(
      snapshot.teams_without_games
    );

  return canonicalize(normalized);
}

function fingerprint(value) {
  return createHash("sha256")
    .update(canonicalString(value))
    .digest("hex");
}

function evaluatePublicationChanges(
  candidate,
  published
) {
  const errors = [];

  for (const [label, snapshot] of [
    ["candidate", candidate],
    ["published", published]
  ]) {
    const validation =
      validateStagingSnapshot(snapshot);

    if (!validation.valid) {
      for (const error of validation.errors) {
        errors.push({
          code: error.code,
          path: `${label}.${error.path}`,
          message: error.message
        });
      }
    }
  }

  if (errors.length) {
    return {
      valid: false,
      changed: null,
      error_count: errors.length,
      errors,
      candidate_fingerprint: null,
      published_fingerprint: null,
      changed_sections: []
    };
  }

  const candidateContent =
    meaningfulSnapshot(candidate);

  const publishedContent =
    meaningfulSnapshot(published);

  const candidateFingerprint =
    fingerprint(candidateContent);

  const publishedFingerprint =
    fingerprint(publishedContent);

  const sections = new Set([
    ...Object.keys(candidateContent),
    ...Object.keys(publishedContent)
  ]);

  const changedSections = [...sections]
    .sort()
    .filter(section =>
      canonicalString(candidateContent[section]) !==
      canonicalString(publishedContent[section])
    );

  return {
    valid: true,
    changed:
      candidateFingerprint !== publishedFingerprint,
    error_count: 0,
    errors: [],
    candidate_fingerprint: candidateFingerprint,
    published_fingerprint: publishedFingerprint,
    changed_sections: changedSections
  };
}

module.exports = {
  evaluatePublicationChanges
};
