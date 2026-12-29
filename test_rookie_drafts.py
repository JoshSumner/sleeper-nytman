import datetime
import json
import pathlib
import unittest
from unittest import mock

import numpy as np

import collect_rookie_drafts as collect
import market_values as mv
import rookie_drafts as rd


def at(*day):
    return int(datetime.datetime(*day, 18, tzinfo=datetime.timezone.utc).timestamp())


def draft(**changes):
    settings = {"teams": 12, "rounds": 4, **changes.pop("settings", {})}
    return {"draft_id": "d", "league_id": "l", "season": "2025", "status": "complete", "type": "linear",
            "start_time": at(2025, 5, 10) * 1000, "settings": settings, **changes}


class Drafts(unittest.TestCase):
    def test_only_finished_rookie_length_drafts_of_12_teams(self):
        self.assertTrue(rd.rookie_draft(draft()))
        for changes in ({"status": "drafting"}, {"type": "auction"}, {"settings": {"teams": 10}},
                        {"settings": {"rounds": 25}}, {"settings": {"rounds": 2}}, {"settings": {"rounds": None}}):
            self.assertFalse(rd.rookie_draft(draft(**changes)), changes)

    def test_window_is_nfl_draft_to_mid_july(self):
        for day, expected in (((2025, 4, 23), False), ((2025, 4, 24), True), ((2025, 7, 15), True), ((2025, 7, 16), False),
                              ((2024, 5, 10), False)):
            self.assertEqual(rd.in_window(draft(start_time=at(*day) * 1000)), expected, day)
        for day, expected in ((28, False), (29, True)):
            self.assertEqual(rd.in_window(draft(season="2027", start_time=at(2027, 4, day) * 1000)), expected, day)
        self.assertFalse(rd.in_window(draft(start_time=None)))
        self.assertFalse(rd.in_window(draft(season="2019")))

    def test_rookie_year(self):
        self.assertEqual(rd.rookie_year({"metadata": {"rookie_year": "2023"}, "years_exp": 9}, 2026), 2023)
        self.assertEqual(rd.rookie_year({"metadata": {"rookie_year": "0"}, "years_exp": 1}, 2026), 2025)
        self.assertEqual(rd.rookie_year({"metadata": None, "years_exp": 0}, 2026), 2026)
        self.assertIsNone(rd.rookie_year({}, 2026))

    def test_class_counts_rookies_by_slot_and_skips_veteran_drafts(self):
        pick = lambda number, player: {"pick_no": number, "player_id": player}
        rookie = [pick(n, f"r{n}") for n in range(1, 51)]
        veterans = [pick(n, f"v{n}") for n in range(1, 51)]
        other = [pick(1, "r2"), pick(2, "v1"), *rookie[2:]]
        class_of = lambda player: 2025 if player[0] == "r" else 2010
        with mock.patch.object(rd, "MIN_DRAFTS", 3):
            found = rd.build_class(2025, [rookie, rookie, other, veterans, None, []], class_of)
            self.assertIsNone(rd.build_class(2025, [rookie, veterans], class_of))
        self.assertEqual((found["season"], found["drafts"], len(found["slots"])), (2025, 3, 48))
        self.assertEqual(found["slots"][0], {"r1": 2, "r2": 1})
        self.assertEqual(found["slots"][1], {"r2": 2})      # the veteran is not counted
        self.assertEqual(rd.slot_name(0) + rd.slot_name(47), "1.014.12")


class Prices(unittest.TestCase):
    def test_trades_name_this_seasons_picks_by_their_real_slot(self):
        def raw(day, **changes):
            pick = lambda season, round_, roster, owner: {"season": season, "round": round_, "roster_id": roster, "owner_id": owner}
            return {"type": "trade", "status": "complete", "transaction_id": "9", "status_updated": at(*day) * 1000,
                    "roster_ids": [1, 2], "adds": {"5": 2}, "drops": {"5": 1},
                    "draft_picks": [pick("2025", 1, 7, 1), pick("2025", 5, 7, 1), pick("2026", 1, 7, 1), pick("2025", 2, 8, 1)], **changes}
        trade = rd.slot_trade(raw((2025, 5, 1)), 2025, {7: 3}, lambda player: "WR")
        self.assertEqual(trade["a"], sorted(["2025 R1 03", "2025 R5", "2026 R1", "2025 R2"]))
        self.assertEqual(trade["b"], ["5"])
        self.assertIsNone(rd.slot_trade(raw((2025, 1, 20)), 2025, {7: 3}, lambda player: "WR"))
        self.assertIsNone(rd.slot_trade(raw((2025, 7, 20)), 2025, {7: 3}, lambda player: "WR"))
        self.assertIsNone(rd.slot_trade(raw((2025, 5, 1), status="failed"), 2025, {7: 3}, lambda player: "WR"))

    def test_known_slot_prices_are_recovered(self):
        slots = [f"2025 R{i // 12 + 1} {i % 12 + 1:02d}" for i in range(48)]
        truth = {**{x: 560 * .96 ** i for i, x in enumerate(slots)}, **{str(i): 900 * .95 ** i for i in range(50)}}
        players = {str(i): {"position": mv.POSITIONS[i % 4], "search_rank": 1 + i, "age": 30} for i in range(50)}
        rng, names, trades = np.random.default_rng(4), list(truth), []
        while len(trades) < 2500:
            ids = [names[i] for i in rng.choice(len(names), rng.integers(2, 4), replace=False)]
            worth = lambda side: sum(truth[x] for x in side)
            if abs(np.log(worth(ids[:1]) / worth(ids[1:]))) < abs(rng.normal(0, .2)):
                trades.append({"id": str(len(trades)), "t": 1, "a": ids[:1], "b": ids[1:]})
        found = np.array(rd.slot_values(trades, players, 2025))
        real = np.array([truth[x] for x in slots])
        self.assertGreater(np.corrcoef(np.log(found), np.log(real))[0, 1], .97)
        self.assertAlmostEqual(np.polyfit(np.log(real), np.log(found), 1)[0], 1, delta=.2)
        self.assertIsNone(rd.slot_values(trades[:200], players, 2025))

    def test_curve_never_rises(self):
        self.assertEqual(rd.falling([9, 5, 7, 6, 2]), [9, 6, 6, 6, 2])
        self.assertEqual(rd.falling([3, 2, 1]), [3, 2, 1])
        self.assertEqual(rd.slot_curve([[400, 100], [100, 25]]), [200, 50])


class Collecting(unittest.TestCase):
    def test_failed_requests_stop_the_run(self):
        class Api:
            failed = 0

            def many(self, paths):
                self.failed += len(paths) // 10
                return [None] * len(paths)
        with self.assertRaises(RuntimeError):
            collect.read(Api(), ["/x"] * 100, "test")
        self.assertEqual(len(collect.read(Api(), ["/x"] * 9, "test")), 9)

    def test_startup_drafts_do_not_price_slots(self):
        league = {"league_id": "l", "season": "2025", "draft_id": "d"}
        raw = {"type": "trade", "status": "complete", "transaction_id": "9", "status_updated": at(2025, 5, 1) * 1000,
               "roster_ids": [1, 2], "adds": {"5": 2}, "drops": {"5": 1},
               "draft_picks": [{"season": "2025", "round": 1, "roster_id": 2, "owner_id": 1}]}

        def trades(**changes):
            class Api:
                failed = 0

                def many(self, paths):
                    return [[raw] if "transactions" in p else draft(slot_to_roster_id={"11": 2}, **changes) for p in paths]
            return collect.spring_trades(Api(), {"l": league}, 2025, lambda player: "WR")
        self.assertEqual([t["a"] for t in trades()], [["2025 R1 11"]])
        self.assertEqual(trades(settings={"rounds": 25}), [])

    def test_a_new_class_needs_its_nfl_draft_date(self):
        class Api:
            def get(self, path):
                return {"season": "2030", "season_type": "off"}
        with self.assertRaisesRegex(RuntimeError, "Add the 2030 NFL draft date"):
            collect.build(Api(), "x", at(2030, 7, 20))

    def test_saved_file(self):
        text = pathlib.Path(__file__).with_name(collect.HISTORY).read_text(encoding="utf-8")
        data = json.loads(text)
        self.assertEqual(rd.dump(data), text)
        self.assertEqual(set(data), {"schemaVersion", "generatedAt", "teams", "curve", "classes", "players"})
        self.assertEqual({i for c in data["classes"] for slot in c["slots"] for i in slot}, set(data["players"]))
        for c in data["classes"]:
            self.assertEqual(set(c), {"season", "drafts", "slots"})
            self.assertTrue(all(sum(slot.values()) <= c["drafts"] for slot in c["slots"]))


if __name__ == "__main__":
    unittest.main()
