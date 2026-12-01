
/*
 * Monday Night Miracles
 * Thread the Needle scoring-range calculator.
 *
 * Read-only mathematical helper.
 */

(function (root) {
  "use strict";

  function calculateWindow(
    constraints,
    increment = 0.01
  ) {
    if (
      !Array.isArray(constraints) ||
      !constraints.length ||
      !Number.isFinite(increment) ||
      increment <= 0
    ) {
      return null;
    }

    let minimum = 0;
    let maximum = Infinity;

    for (const constraint of constraints) {
      const value = Number(constraint?.threshold);

      if (!Number.isFinite(value)) {
        return null;
      }

      if (constraint.type === "atLeast") {
        minimum = Math.max(minimum, value);
      } else if (constraint.type === "atMost") {
        maximum = Math.min(maximum, value);
      } else {
        return null;
      }
    }

    // Round to permitted scoring increments.
    const epsilon = 1e-9;

    const lower = Math.ceil(
      minimum / increment - epsilon
    ) * increment;

    const upper = Number.isFinite(maximum)
      ? Math.floor(
          maximum / increment + epsilon
        ) * increment
      : Infinity;

    const round = value =>
      Number(value.toFixed(8));

    const min = round(lower);
    const max = Number.isFinite(upper)
      ? round(upper)
      : null;

    return {
      possible:
        max === null || min <= max,
      min,
      max
    };
  }

  const api = { calculateWindow };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  root.MondayNightNeedle = api;

})(typeof globalThis !== "undefined"
  ? globalThis : null);
