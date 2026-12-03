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
  function resolveStagingInjury(events, period, now) {
    const eligible = events.filter(event =>
      event.calendar_status === "EXPECTED_DATE" &&
      typeof event.practice_date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(event.practice_date) &&
      Date.parse(event.practice_date + "T00:00:00Z") <=
        new Date(now).getTime()
    );

    if (!eligible.length) {
      return {
        injury: null,
        injury_status: "UNAVAILABLE",
        injury_date: null
      };
    }

    const latestDate = eligible
      .map(event => event.practice_date)
      .sort()
      .at(-1);

    const latest = eligible.filter(
      event => event.practice_date === latestDate
    );

    const conflict = latest.some(event =>
      event.preservation_status === "CONFLICT" ||
      event.participation_agrees === false ||
      event.verification_status === "CONFLICT" ||
      event.diagnostic_class === "POSITION_CONFLICT"
    );

    if (conflict || latest.length !== 1) {
      return {
        injury: null,
        injury_status: "CONFLICT",
        injury_date: latestDate
      };
    }

    const event = latest[0];

    const observations = (
      event.observations || []
    ).filter(observation =>
      observation.season === period.season &&
      observation.week === period.week &&
      observation.season_type === period.season_type &&
      observation.team === event.team &&
      String(observation.game_id) ===
        String(event.game_id) &&
      observation.practice_date === latestDate
    );

    const descriptions = new Map();

    for (const observation of observations) {
      const injury = String(
        observation.injury || ""
      ).trim().replace(/\s+/g, " ");

      if (
        !injury ||
        /^(unknown|unspecified|not specified|n\/a|none|-|—)$/i
          .test(injury)
      ) {
        continue;
      }

      descriptions.set(
        injury.toLowerCase(),
        injury
      );
    }

    if (descriptions.size !== 1) {
      return {
        injury: null,
        injury_status: descriptions.size > 1
          ? "CONFLICT"
          : "UNAVAILABLE",
        injury_date: latestDate
      };
    }

    return {
      injury: descriptions.values().next().value,
      injury_status: "UNVERIFIED",
      injury_date: latestDate
    };
  }
  function summarizePracticeReports(days, calendarStatus) {
    if (calendarStatus === "BYE") {
      return "Bye week — no practice reports expected";
    }

    if (
      calendarStatus !== "EXPECTED" ||
      !Array.isArray(days) ||
      !days.length
    ) {
      return "Reporting schedule unverified";
    }

    function reportDay(report) {
      const date = new Date(
        `${report.date}T12:00:00Z`
      );

      return Number.isFinite(date.getTime())
        ? date.toLocaleDateString("en-US", {
            weekday: "long",
            timeZone: "UTC"
          })
        : "the scheduled day";
    }

    if (days.some(day => day.status === "CONFLICT")) {
      return "Conflicting reports — verification pending";
    }

    const awaiting = days.find(
      day => day.status === "AWAITING"
    );

    if (awaiting) {
      return `Awaiting ${reportDay(awaiting)}'s report`;
    }

    if (days.some(day => day.status === "NR")) {
      return "Practice reporting information incomplete";
    }

    const collected = days.filter(
      day => day.status === "UNVERIFIED"
    );

    const upcoming = days.find(
      day => day.status === "UPCOMING"
    );

    if (upcoming) {
      return collected.length
        ? `Next expected report: ${reportDay(upcoming)}`
        : `First report expected ${reportDay(upcoming)}`;
    }

    if (collected.length === days.length) {
      return "Reports collected — verification pending";
    }

    return "Practice reporting information incomplete";
  }
  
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
        trend: "Insufficient data",
        report_summary: summarizePracticeReports(
          [],
          snapshot.teams_without_games?.includes(team)
            ? "BYE"
            : "NR"
        )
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
      ...resolveStagingInjury(events, period, now),
      days,
      calendar_status: calendar.calendar_status,
      trend: "Insufficient verified data",
      report_summary: summarizePracticeReports(
        days,
        calendar.calendar_status
      ),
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
