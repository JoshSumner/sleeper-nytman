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

  // PRACTICE-REPORTS.2 (owner rule, 2026-12-31): reports that give the same status and
  // differ only on whether the practice was an estimate are no conflict. True for such
  // events of one day; false when a status, the player or his position disagree, or when
  // the stored reports do not show the reason.
  function estimateDiffers(events) {
    const evidence = events.flatMap(event => [
      ...(event.prior_observations || []),
      ...(event.observations || [])
    ]);
    const statuses = new Set(evidence.map(observation => observation.status));
    const estimates = new Set(evidence.map(observation => observation.estimated)
      .filter(value => typeof value === "boolean"));
    const [status] = statuses;

    return statuses.size === 1 && Object.hasOwn(ranks, status) &&
      estimates.size === 2 && events.every(event =>
        (event.status === null || event.status === status) &&
        event.conflict_details?.identity !== true &&
        event.position_family_compatible !== false &&
        event.diagnostic_class !== "POSITION_CONFLICT"
      );
  }

  function practiceEventsConflict(events) {
    if (estimateDiffers(events)) return false;

    const statuses = new Set(events.map(event => event.status));
    const estimates = new Set(events.flatMap(event =>
      (event.observations || []).map(observation => observation.estimated)
    ).filter(value => typeof value === "boolean"));
    return statuses.size > 1 || estimates.size > 1 || events.some(event =>
      event.preservation_status === "CONFLICT" ||
      event.participation_agrees === false ||
      event.verification_status === "CONFLICT" ||
      event.diagnostic_class === "POSITION_CONFLICT"
    );
  }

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

    if (practiceEventsConflict(latest)) {
      return {
        injury: null,
        injury_status: "CONFLICT",
        injury_date: latestDate
      };
    }

    const observations = latest.flatMap(event =>
      (event.observations || []).filter(observation =>
        observation.season === period.season &&
        observation.week === period.week &&
        observation.season_type === period.season_type &&
        observation.team === event.team &&
        String(observation.game_id) === String(event.game_id) &&
        observation.practice_date === latestDate
      )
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
  function buildParticipationTrend(days, calendarStatus, now) {
    function uncertain(summary) {
      return {
        direction: "UNCERTAIN",
        strength: "NONE",
        label: "Trend uncertain",
        tone: "neutral",
        icon: "info",
        summary,
        informational_only: true
      };
    }

    if (calendarStatus === "BYE") {
      return uncertain(
        "Bye week — no practice reports expected."
      );
    }

    if (
      calendarStatus !== "EXPECTED" ||
      !Array.isArray(days) ||
      !Number.isFinite(new Date(now).getTime())
    ) {
      return uncertain(
        "Practice reporting schedule is unavailable."
      );
    }

    const eligible = days.filter(day =>
      typeof day.date === "string" &&
      Number.isFinite(Date.parse(day.date + "T00:00:00Z")) &&
      Date.parse(day.date + "T00:00:00Z") <=
        new Date(now).getTime()
    ).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    if (eligible.some(day => day.status === "CONFLICT")) {
      return uncertain(
        "Conflicting practice reports prevent a reliable trend assessment."
      );
    }

    const reported = eligible.filter(day =>
      day.status === "UNVERIFIED" &&
      Object.hasOwn(ranks, day.candidate_status)
    );

    if (
      new Set(reported.map(day => day.date)).size !==
      reported.length
    ) {
      return uncertain(
        "Multiple reports for the same practice date require review."
      );
    }

    if (reported.length < 2) {
      return uncertain(
        reported.length === 1
          ? "One practice day reported. Additional reports are needed to establish a trend."
          : "Not enough practice reports are available to establish a trend."
      );
    }

    if (reported.some(day => day.estimated !== false)) {
      return uncertain(
        "Estimated or uncertain practice participation prevents a direct comparison of actual practice activity."
      );
    }

    const previous = reported.at(-2);
    const latest = reported.at(-1);

    const levels = reported.map(day => ranks[day.candidate_status]);
    const increased = levels.some((level, index) =>
      index > 0 && level > levels[index - 1]
    );
    const decreased = levels.some((level, index) =>
      index > 0 && level < levels[index - 1]
    );
    const change = levels.at(-1) - levels[0];
    const maintained = levels.at(-1) === levels.at(-2);

    let direction = "STABLE";
    let strength = "NONE";
    let label = "Consistent limited participation";
    let tone = "caution";
    let icon = "minus";

    if (increased && decreased) {
      direction = "MIXED";
      label = "Mixed participation";
      icon = "activity";
    } else if (increased) {
      direction = "UP";
      strength = latest.candidate_status === "FP"
        ? "STRONG" : "MODERATE";
      label = strength === "STRONG"
        ? (maintained ? "Strong improvement maintained" : "Strong improvement")
        : (maintained ? "Improved and maintained" : "Improving participation");
      tone = strength === "STRONG" ? "positive-strong" : "positive";
      icon = "trending-up";
    } else if (decreased) {
      direction = "DOWN";
      strength = change === -2 ? "STRONG" : "MODERATE";
      label = strength === "STRONG"
        ? "Significant decline"
        : (maintained ? "Reduced participation" : "Declining participation");
      tone = latest.candidate_status === "DNP" ? "negative" : "caution";
      icon = "trending-down";
    } else if (latest.candidate_status === "FP") {
      label = "Consistent full participation";
      tone = "positive-strong";
      icon = "check-circle";
    } else if (latest.candidate_status === "DNP") {
      label = "Continued absence";
      tone = "negative";
    }
    const descriptions = {
      DNP: "no participation",
      LP: "limited participation",
      FP: "full participation"
    };

    const groups = [];

    for (const day of reported) {
      const weekday = new Date(
        day.date + "T12:00:00Z"
      ).toLocaleDateString("en-US", {
        weekday: "long",
        timeZone: "UTC"
      });

      const previousGroup = groups.at(-1);

      if (
        previousGroup &&
        previousGroup.status === day.candidate_status
      ) {
        previousGroup.days.push(weekday);
      } else {
        groups.push({
          status: day.candidate_status,
          days: [weekday]
        });
      }
    }

    function joinDays(values) {
      if (values.length === 1) return values[0];

      if (values.length === 2) {
        return values.join(" and ");
      }

      return values.slice(0, -1).join(", ") +
        ", and " + values.at(-1);
    }

    const progression = groups.map(group =>
      descriptions[group.status] +
      " on " + joinDays(group.days)
    );

    let summary;

    if (progression.length === 1) {
      summary =
        "Reports indicate " + progression[0] + ".";
    } else {
      summary =
        "Reports indicate " + progression[0] +
        ", followed by " +
        progression.slice(1).join(", then ") + ".";
    }

    const missing = eligible.some(day =>
      day.date >= reported[0].date &&
      day.date <= latest.date &&
      !reported.some(item => item.date === day.date)
    );

    if (missing) {
      summary +=
        " Some scheduled practice reports are unavailable.";
    }

    return {
      direction,
      strength,
      label,
      tone,
      icon,
      summary,
      previous_date: previous.date,
      latest_date: latest.date,
      previous_status: previous.candidate_status,
      latest_status: latest.candidate_status,
      reported_day_count: reported.length,
      informational_only: true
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
        participation_trend: buildParticipationTrend(
          [],
          snapshot.teams_without_games?.includes(team)
            ? "BYE"
            : "NR",
          now
        ),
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

      const conflict = practiceEventsConflict(matches);

      // The status all reports give; the event itself has none then.
      const estimateOnly = estimateDiffers(matches);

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

      const candidate = estimateOnly
        ? matches.flatMap(item => [...(item.observations || []), ...(item.prior_observations || [])])[0].status
        : !conflict &&
          event &&
          Object.hasOwn(ranks, event.status)
            ? event.status
            : null;

      const estimates = candidate
        ? matches.flatMap(item => (item.observations || []).map(
            observation => observation.estimated
          ))
        : [];

      const estimated =
        estimateOnly ||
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
        estimate_differs: estimateOnly,
        verification_status:
          event?.verification_status ?? null,
        preservation_status:
          matches.some(item => item.preservation_status === "RETAINED")
            ? "RETAINED" : event?.preservation_status ?? null,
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
      identity_associations: events.filter(event =>
        event.calendar_status === "EXPECTED_DATE" &&
        !practiceEventsConflict(events.filter(other =>
          other.practice_date === event.practice_date &&
          other.calendar_status === "EXPECTED_DATE")) &&
        ["LAST_NAME", "SPELLING"].includes(event.identity_association?.method) &&
        event.identity_association.report_name === event.player &&
        event.identity_association.team === team &&
        typeof event.identity_association.sleeper_name === "string"
      ).map(event => ({
        ...event.identity_association,
        practice_date: event.practice_date
      })),
      reported_names: [...new Set(events.filter(event =>
        event.calendar_status === "EXPECTED_DATE" &&
        typeof event.player === "string"
      ).map(event => event.player))],
      days,
      calendar_status: calendar.calendar_status,
      trend: "Insufficient verified data",
      participation_trend: buildParticipationTrend(
        days,
        calendar.calendar_status,
        now
      ),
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

  function describeSourcePeriodAssessment(assessment) {
    if (
      !assessment ||
      assessment.policy_version !== "1.0" ||
      !assessment.gate_results ||
      typeof assessment.gate_results !== "object" ||
      Array.isArray(assessment.gate_results)
    ) {
      return null;
    }

    const definitions = {
      SOURCE_PROVENANCE: {
        label: "Official source",
        PASS: "Official source requirements satisfied.",
        MISSING: "Official source evidence is incomplete.",
        REVIEW: "Source identity needs further review.",
        CONFLICT: "Source does not meet official source requirements."
      },
      CAPTURE_INTEGRITY: {
        label: "Report integrity",
        PASS: "Retrieved content matches the recorded capture.",
        MISSING: "Capture integrity has not been confirmed.",
        REVIEW: "Capture integrity needs further review.",
        CONFLICT: "Retrieved content does not match the recorded capture."
      },
      REPORTING_WEEK: {
        label: "Reporting week",
        PASS: "Expected reporting week identified.",
        MISSING: "Reporting week has not been confirmed.",
        REVIEW: "Reporting week evidence needs further review.",
        CONFLICT: "Source reporting week does not match."
      },
      MATCHUP: {
        label: "Scheduled matchup",
        PASS: "Expected matchup identified in the report.",
        MISSING: "Full matchup confirmation is unavailable.",
        REVIEW: "Matchup evidence needs further review.",
        CONFLICT: "Source matchup does not match the scheduled game."
      },
      PRACTICE_DATE: {
        label: "Practice date",
        PASS: "Practice date confirmed.",
        MISSING: "Practice date has not been independently confirmed.",
        REVIEW: "Practice date evidence needs further review.",
        CONFLICT: "Practice date evidence does not agree."
      },
      PUBLICATION_TIMING: {
        label: "Publication timing",
        PASS: "Publication timing confirmed.",
        MISSING: "Publication timing has not been fully verified.",
        REVIEW: "Publication timing needs further review.",
        CONFLICT: "Publication timing does not match the reporting context."
      },
      SEASON_CONTEXT: {
        label: "Season context",
        PASS: "Expected NFL season confirmed.",
        MISSING: "NFL season has not been independently confirmed.",
        REVIEW: "Season evidence needs further review.",
        CONFLICT: "Source season does not match."
      },
      CONFLICT_RESOLUTION: {
        label: "Evidence agreement",
        PASS: "Verification conflicts resolved.",
        MISSING: "Full evidence agreement has not been established.",
        REVIEW: "Evidence disagreements need further review.",
        CONFLICT: "Unresolved verification conflicts remain."
      }
    };

    const findings = Object.entries(definitions).map(
      ([gate, definition]) => {
        const value = assessment.gate_results[gate];

        const outcome = [
          "PASS", "MISSING", "REVIEW", "CONFLICT"
        ].includes(value)
          ? value
          : value === undefined ? "MISSING" : "REVIEW";

        return {
          gate,
          label: definition.label,
          outcome,
          message: definition[outcome]
        };
      }
    );

    const confirmed = findings.filter(
      item => item.outcome === "PASS"
    );

    const missing = findings.filter(
      item => item.outcome === "MISSING"
    );

    const review = findings.filter(
      item => item.outcome === "REVIEW"
    );

    const conflicts = findings.filter(
      item => item.outcome === "CONFLICT"
    );

    let status;
    let summary;

    if (
      conflicts.length ||
      assessment.status === "REJECTED_PERIOD"
    ) {
      status = "CONFLICT";
      summary = "Source reporting context contains conflicting evidence.";
    } else if (
      review.length ||
      assessment.status === "PERIOD_REVIEW_REQUIRED"
    ) {
      status = "REVIEW";
      summary = "Some reporting details need further confirmation.";
    } else if (
      assessment.status === "VERIFIED_PERIOD" &&
      confirmed.length === findings.length
    ) {
      status = "CONFIRMED";
      summary = "Source reporting period confirmed.";
    } else if (confirmed.length === findings.length) {
      status = "REVIEW";
      summary = "Reporting assessment requires further review.";
    } else if (confirmed.length) {
      status = "PARTIAL";
      summary = "Some reporting context confirmed.";
    } else {
      status = "UNCONFIRMED";
      summary = "Reporting context has not been confirmed.";
    }

    return {
      status,
      summary,
      confirmed,
      missing,
      review,
      conflicts
    };
  }

  function resolvePracticeSourceMetadata(
    observation,
    event,
    registry
  ) {
    if (!Array.isArray(registry)) return null;

    const reference = observation.source_ref;

    if (
      !Number.isSafeInteger(reference) ||
      reference < 1 ||
      reference > registry.length
    ) {
      return null;
    }

    const record = registry[reference - 1];

    if (
      !record ||
      typeof record.source_capture_id !== "string" ||
      !/^[a-f0-9]{64}$/.test(record.source_capture_id) ||
      record.url !== observation.source_url ||
      String(record.game_id) !== String(event.game_id) ||
      String(record.game_id) !== String(observation.game_id) ||
      (
        Object.hasOwn(observation, "source_capture_id") &&
        observation.source_capture_id !== record.source_capture_id
      )
    ) {
      return null;
    }

    const validText = value =>
      typeof value === "string" && value.trim()
        ? value.trim()
        : null;

    const validTimestamp = value =>
      typeof value === "string" &&
      Number.isFinite(Date.parse(value))
        ? value
        : null;

    return {
      source_capture_id: record.source_capture_id,
      headline: validText(record.headline),
      published_at: validTimestamp(record.published_at),
      modified_at: validTimestamp(record.modified_at),
      captured_at: validTimestamp(record.captured_at),
      reported_season: Number.isInteger(record.reported_season)
        ? record.reported_season
        : null,
      reported_week: Number.isInteger(record.reported_week)
        ? record.reported_week
        : null,
      reported_season_type:
        validText(record.reported_season_type),
      selected_week: Number.isInteger(record.selected_week)
        ? record.selected_week
        : null,
      selected_season_type:
        validText(record.selected_season_type),
      selected_week_source:
        validText(record.selected_week_source),
      freshness_status:
        validText(record.freshness_status),
      period_assessment:
        describeSourcePeriodAssessment(
          record.period_assessment
        ),
      freshness_evidence:
        Array.isArray(record.freshness_evidence)
          ? structuredClone(record.freshness_evidence)
          : [],
      period_conflicts:
        Array.isArray(record.period_conflicts)
          ? structuredClone(record.period_conflicts)
          : []
    };
  }

  function buildPracticeReportSources(
    events,
    period,
    teamRegistry,
    sourceMetadata = [],
    teamCalendars = null
  ) {
    const publishers = new Map();
    const dailyEvidence = new Map();
    const teams = teamRegistry?.teams || {};

    const allowedOrigins = new Map();

    for (const [team, details] of Object.entries(teams)) {
      if (!/^[A-Z]{2,3}$/.test(team)) continue;

      try {
        const domain = new URL(details.domain);

        if (
          domain.protocol !== "https:" ||
          domain.username ||
          domain.password ||
          domain.port
        ) continue;

        allowedOrigins.set(domain.origin, {
          team,
          name: details.name
        });
      } catch {
        continue;
      }
    }

    for (const event of events || []) {
      if (!event || typeof event.practice_date !== "string") {
        continue;
      }

      for (const observation of event.observations || []) {
        if (
          observation.season !== period.season ||
          observation.week !== period.week ||
          observation.season_type !== period.season_type ||
          observation.team !== event.team ||
          String(observation.game_id) !== String(event.game_id) ||
          observation.practice_date !== event.practice_date ||
          !["DNP", "LP", "FP"].includes(observation.status)
        ) continue;

        let url;

        try {
          url = new URL(observation.source_url);
        } catch {
          continue;
        }

        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          url.port
        ) continue;

        const publisher = allowedOrigins.get(url.origin);

        if (!publisher) continue;

        if (teamCalendars !== null) {
          const playerCalendar = teamCalendars[event.team];
          const publisherCalendar = teamCalendars[publisher.team];

          if (
            !playerCalendar ||
            !publisherCalendar ||
            String(playerCalendar.game_id) !==
              String(event.game_id) ||
            String(publisherCalendar.game_id) !==
              String(event.game_id)
          ) {
            continue;
          }
        }

        let sourceType;

        if (
          /^\/team\/injury-report\/week\/[A-Z]+-\d+\/?$/i
            .test(url.pathname)
        ) {
          sourceType = "WEEKLY_REPORT";
        } else if (
          /^\/team\/injury-report\/?$/i.test(url.pathname)
        ) {
          sourceType = "GENERAL_REPORT";
        } else if (
          /^\/news\/[^/]+\/?$/i.test(url.pathname)
        ) {
          sourceType = "TEAM_ARTICLE";
        } else {
          continue;
        }

        if (sourceType === "WEEKLY_REPORT") {
          const reportedPeriod = url.pathname.match(
            /^\/team\/injury-report\/week\/([A-Z]+)-(\d+)\/?$/i
          );

          if (
            !reportedPeriod ||
            reportedPeriod[1].toUpperCase() !==
              period.season_type ||
            Number(reportedPeriod[2]) !== period.week
          ) {
            continue;
          }
        }

        url.hash = "";

        if (!publishers.has(publisher.team)) {
          publishers.set(publisher.team, {
            team: publisher.team,
            name: publisher.name,
            logo_url:
              "https://sleepercdn.com/images/team_logos/nfl/" +
              publisher.team.toLowerCase() + ".png",
            sources: new Map()
          });
        }

        const group = publishers.get(publisher.team);
        const sourceUrl = url.href;

        if (!group.sources.has(sourceUrl)) {
          group.sources.set(sourceUrl, {
            url: sourceUrl,
            type: sourceType,
            observations: new Map(),
            captures: new Map()
          });
        }

        const source = group.sources.get(sourceUrl);

        const metadata = resolvePracticeSourceMetadata(
          observation,
          event,
          sourceMetadata
        );

        if (metadata) {
          source.captures.set(
            metadata.source_capture_id,
            metadata
          );
        }

        const record = {
          practice_date: observation.practice_date,
          status: observation.status,
          estimated: observation.estimated === true,
          article_supported:
            observation.article_supported === true
        };

        if (metadata) {
          record.source_capture_id =
            metadata.source_capture_id;
        }

        const key = JSON.stringify([
          record.practice_date,
          record.status,
          record.estimated,
          record.source_capture_id || null
        ]);

        if (source.observations.has(key)) {
          const previous = source.observations.get(key);

          previous.article_supported =
            previous.article_supported ||
            record.article_supported;
        } else {
          source.observations.set(key, record);
        }

        if (!dailyEvidence.has(record.practice_date)) {
          dailyEvidence.set(record.practice_date, {
            statuses: new Set(),
            publishers: new Set(),
            estimated: new Set(),
            events: new Set(),
            conflict: false
          });
        }

        const day = dailyEvidence.get(record.practice_date);

        day.statuses.add(record.status);
        day.publishers.add(publisher.team);
        day.estimated.add(record.estimated);
        day.events.add(event);

        if (practiceEventsConflict([event])) {
          day.conflict = true;
        }
      }
    }

    const sources = Array.from(
      publishers.values(),
      publisher => ({
        team: publisher.team,
        name: publisher.name,
        logo_url: publisher.logo_url,
        sources: Array.from(
          publisher.sources.values(),
          source => ({
            url: source.url,
            type: source.type,
            captures: Array.from(
              source.captures.values()
            ),
            observations: Array.from(
              source.observations.values()
            ).sort((a, b) =>
              a.practice_date.localeCompare(b.practice_date)
            )
          })
        )
      })
    ).sort((a, b) => a.name.localeCompare(b.name));

    const days = Array.from(
      dailyEvidence.entries(),
      ([date, evidence]) => ({
        practice_date: date,
        statuses: Array.from(evidence.statuses).sort(),
        publisher_count: evidence.publishers.size,
        estimate_differs: estimateDiffers([...evidence.events]),
        agreement:
          evidence.conflict ||
          evidence.statuses.size !== 1 ||
          evidence.estimated.size !== 1 && !estimateDiffers([...evidence.events])
            ? "CONFLICT"
            : evidence.publishers.size > 1
              ? "AGREEMENT"
              : "SINGLE_PUBLISHER"
      })
    ).sort((a, b) =>
      a.practice_date.localeCompare(b.practice_date)
    );

    return {
      publisher_count: sources.length,
      source_count: sources.reduce(
        (total, publisher) =>
          total + publisher.sources.length,
        0
      ),
      publishers: sources,
      days
    };
  }

  const api = {
    buildStagingPracticeCard,
    buildPracticeReportSources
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
