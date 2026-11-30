
/*
 * Auto-Subs development preview
 * Sample data only. No Sleeper API writes.
 */

(function (root) {
  "use strict";

  const localHost = [
    "localhost",
    "127.0.0.1"
  ].includes(root.location?.hostname);

  const enabled =
    localHost &&
    new URLSearchParams(root.location.search)
      .get("autosub_preview") === "1";

  const fixtures = [
    {
      league: "Example Flexible League",
      starter: "Example Monday QB",
      starterStatus: "Questionable",
      substitute: "Example Thursday QB",
      projectedPPR: 18.00,
      deadline: "Thursday, 2:15 PM CT",
      result: "ELIGIBLE",
      explanation:
        "Earlier substitute permitted. Configure before Thursday kickoff."
    },
    {
      league: "Example Strict League",
      starter: "Example Monday QB",
      starterStatus: "Questionable",
      substitute: "Example Thursday QB",
      projectedPPR: 18.00,
      deadline: "Not applicable",
      result: "REJECTED",
      explanation:
        "The substitute plays before the starter. This league prohibits that pairing."
    },
    {
      league: "Example Locked Pairing",
      starter: "Example Sunday WR",
      starterStatus: "Questionable",
      substitute: "Example Thursday WR",
      projectedPPR: 12.50,
      deadline: "Already passed",
      result: "LOCKED",
      explanation:
        "The substitute's game has started. A new pairing cannot be configured."
    }
  ];

  function render(container) {
    if (!enabled || !container) return;

    const section = document.createElement("div");
    section.className = "auto-sub-preview";

    const heading = document.createElement("strong");
    heading.textContent =
      "SAMPLE AUTO-SUB RECOMMENDATIONS — NOT LIVE";
    section.appendChild(heading);

    for (const sample of fixtures) {
      const card = document.createElement("div");
      card.className = "auto-sub-preview-card";

      const lines = [
        sample.league,
        `Protect: ${sample.starter} (${sample.starterStatus})`,
        `Substitute: ${sample.substitute}`,
        `Projected PPR: ${sample.projectedPPR.toFixed(2)}`,
        `Deadline: ${sample.deadline}`,
        `Result: ${sample.result}`,
        sample.explanation
      ];

      for (const line of lines) {
        const element = document.createElement("div");
        element.textContent = line;
        card.appendChild(element);
      }

      section.appendChild(card);
    }

    container.prepend(section);
  }

  root.NFLAutoSubPreview = {
    enabled,
    render
  };

})(globalThis);
