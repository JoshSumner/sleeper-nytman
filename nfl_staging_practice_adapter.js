"use strict";

(function(root) {
  const labels = {
    DNP: "DNP",
    LP: "Limited",
    FP: "Full",
    UPCOMING: "Upcoming",
    AWAITING: "Awaiting Report",
    CONFLICT: "Conflict",
    UNVERIFIED: "Unverified",
    NR: "Not Available"
  };

  const ranks = {
    DNP: 0,
    LP: 1,
    FP: 2
  };

  function buildStagingPracticeCard(
    player,
    snapshot,
    period,
    now = new Date()
  ) {
    if (
      !player ||
      !snapshot ||
      !period ||
      snapshot.staging_only !== true ||
      snapshot.production_verified !== 0 ||
      !Number.isFinite(new Date(now).getTime()) ||
      !["season", "week", "season_type"].every(
        key => snapshot[key] === period[key]
      ) ||
      !Array.isArray(snapshot.events)
    ) {
      return null;
    }

    const team = String(
      player.team || ""
    ).toUpperCase();

    const id = String(
      player.player_id ?? ""
    );

    if (!team || !id) return null;

    const calendar =
      snapshot.team_calendars?.[team];

    if (!calendar) {
      return {
        staging_only: true,
        team,
        days: [],
        calendar_status:
          snapshot.teams_without_games?.includes(team)
            ? "BYE"
            : "NR",
        trend: "Insufficient data"
      };
    }

    const events = snapshot.events.filter(
      event =>
        event.team === team &&
        String(event.sleeper_id) === id &&
        event.identity_status === "MATCHED" &&
        String(event.game_id) ===
          String(calendar.game_id) &&
        event.production_eligible === false
    );

    const reports = (
      calendar.reports || []
    ).filter(
      report =>
        report.practice_report_expected === true
    );

    const days = reports.map(report => {
      const matches = events.filter(
        event =>
          event.practice_date === report.date &&
          event.calendar_status === "EXPECTED_DATE"
      );

      const event = matches[0];

      const conflict =
        matches.length > 1 ||
        event?.preservation_status === "CONFLICT" ||
        event?.participation_agrees === false ||
        event?.verification_status === "CONFLICT" ||
        event?.diagnostic_class === "POSITION_CONFLICT";

      const deadline = Date.parse(
        report.expected_by
      );

      const status = conflict
        ? "CONFLICT"
        : event
          ? "UNVERIFIED"
          : !Number.isFinite(deadline)
            ? "NR"
            : new Date(now).getTime() < deadline
              ? "UPCOMING"
              : "AWAITING";

      const candidate =
        !conflict &&
        event &&
        Object.hasOwn(ranks, event.status)
          ? event.status
          : null;

      const estimates = candidate
        ? (event.observations || []).map(
            observation => observation.estimated
          )
        : [];

      const estimated =
        estimates.length &&
        estimates.every(value => value === true)
          ? true
          : estimates.length &&
            estimates.every(value => value === false)
              ? false
              : null;

      return {
        date: report.date,
        day: report.label,
        key: report.day,
        status,
        label: labels[status],
        candidate_status: candidate,
        candidate_label: candidate
          ? labels[candidate]
          : null,
        estimated,
        verification_status:
          event?.verification_status ?? null,
        preservation_status:
          event?.preservation_status ?? null,
        expected_by: report.expected_by
      };
    }).sort(
      (first, second) =>
        first.date.localeCompare(second.date)
    );

    return {
      staging_only: true,
      player:
        player.name ||
        player.full_name ||
        "",
      team,
      game_id: calendar.game_id,
      days,
      calendar_status: calendar.calendar_status,
      trend: "Insufficient verified data",
      game_status: null,
      additional_candidates: events.filter(
        event =>
          event.calendar_status ===
            "ADDITIONAL_DATE_UNVERIFIED"
      ).map(
        event => event.practice_date
      )
    };
  }

  const api = {
    buildStagingPracticeCard
  };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLStagingPracticeAdapter = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
