import json
import pathlib
import tempfile
import unittest
from unittest import mock

import numpy as np

import collect_market_trades as collect
import market_values as mv

NOW = 1_800_000_000
POSITION = {"1": "QB", "2": "RB", "3": "WR", "4": "K"}.get


def raw(**changes):
    return {"type": "trade", "status": "complete", "transaction_id": "9", "status_updated": NOW * 1000,
            "roster_ids": [1, 2], "adds": {"1": 1, "2": 2}, "drops": {"1": 2, "2": 1},
            "draft_picks": [], "waiver_budget": [], **changes}


def pick(season, round_, roster, owner):
    return {"season": season, "round": round_, "roster_id": roster, "owner_id": owner}


class Parsing(unittest.TestCase):
    def test_players_and_picks_land_on_the_side_that_received_them(self):
        trade = mv.parse_transaction(raw(draft_picks=[pick("2027", 1, 7, 1), pick("2028", 6, 2, 2)]),
                                     POSITION, lambda season, roster: "early" if roster == 7 else None)
        self.assertEqual(trade, {"id": "9", "t": NOW, "a": ["1", "2027 R1 early"], "b": ["2", "2028 R5"]})

    def test_unusable_trades_are_left_out(self):
        for changes in ({"status": "failed"}, {"type": "waiver"}, {"roster_ids": [1, 2, 3]},
                        {"waiver_budget": [{"amount": 5}]}, {"adds": {"1": 1}, "drops": {"1": 2}},
                        {"adds": {"1": 1, "4": 2}, "drops": {"1": 2, "4": 1}}):
            self.assertIsNone(mv.parse_transaction(raw(**changes), POSITION), changes)

    def test_startup_picks_are_no_rookie_picks(self):
        # In a new league "2026 round 5" is a starter; its later picks are rookie picks.
        own, later = [pick("2026", 5, 7, 1)], [pick("2027", 1, 7, 1)]
        self.assertIsNone(mv.parse_transaction(raw(draft_picks=own + later), POSITION, startup="2026"))
        self.assertIsNone(mv.parse_transaction(raw(draft_picks=[{**own[0], "season": 2026}]), POSITION, startup="2026"))
        self.assertEqual(mv.parse_transaction(raw(draft_picks=later), POSITION, startup="2026")["a"], ["1", "2027 R1"])
        self.assertEqual(mv.parse_transaction(raw(draft_picks=own), POSITION)["a"], ["1", "2026 R5"])
        for before in (None, "", "0", 0):
            self.assertEqual(collect.startup_season({"season": "2026", "previous_league_id": before}), "2026")
        self.assertIsNone(collect.startup_season({"season": "2026", "previous_league_id": "9"}))

    def test_equal_picks_on_both_sides_cancel(self):
        same = [pick("2028", 2, 1, 2), pick("2028", 2, 2, 1)]
        self.assertEqual(mv.parse_transaction(raw(draft_picks=same), POSITION)["a"], ["1"])
        self.assertIsNone(mv.parse_transaction(raw(adds={}, drops={}, draft_picks=same), POSITION))

    def test_pick_tiers_follow_max_points_and_need_a_played_season(self):
        rosters = [{"roster_id": i, "settings": {"ppts": 100 * i}} for i in range(1, 13)]
        tiers = mv.pick_tiers(rosters)
        self.assertEqual([tiers[i] for i in (1, 4, 5, 8, 9, 12)], ["early", "early", "mid", "mid", "late", "late"])
        self.assertEqual(mv.pick_tiers([{"roster_id": 1, "settings": {}}] * 12), {})


class Values(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Trades generated from known values, with noise.
        cls.truth = {str(i): 1000 * .93 ** i for i in range(60)}
        cls.players = {i: {"name": f"First {i}", "position": mv.POSITIONS[int(i) % 4], "age": 25, "team": "CHI",
                           "years_exp": int(i) % 5, "search_rank": 5 + int(i) * 4 + 25 * (int(i) % 3)} for i in cls.truth}
        rng = np.random.default_rng(3)

        def make(count, first, changed=None, factor=1):
            made, at = [], 0
            while len(made) < count:
                ids = [str(x) for x in rng.choice(60, rng.integers(2, 5), replace=False)]
                cut = rng.integers(1, len(ids))
                worth = lambda side: sum(cls.truth[x] * (factor if x == changed else 1) for x in side)
                if abs(np.log(worth(ids[:cut]) / worth(ids[cut:]))) < abs(rng.normal(0, .25)):
                    at += 1
                    made.append({"id": f"{first}-{at}", "t": NOW - first * mv.DAY - at * 60, "a": ids[:cut], "b": ids[cut:]})
            return made
        cls.current, cls.previous = make(1600, 1, "20", 2.2), make(1600, 30)
        with mock.patch.object(mv, "PERIODS", (28,)), mock.patch.object(mv, "TREND_WINDOWS", ((14, 42),)):
            cls.values, cls.recent = mv.build(cls.current + cls.previous, cls.players, NOW, 77)
        cls.rows = {row["id"]: row for row in cls.values["periods"][0]["rows"]}

    def test_known_values_are_recovered(self):
        found = [np.log(self.rows[i]["value"]) for i in self.truth if i != "20"]
        real = [np.log(self.truth[i]) for i in self.truth if i != "20"]
        self.assertGreater(np.corrcoef(found, real)[0, 1], .97)
        self.assertAlmostEqual(np.polyfit(real, found, 1)[0], 1, delta=.2)

    def test_file_shape(self):
        period, = self.values["periods"]
        rows = period["rows"]
        self.assertEqual([r["value"] for r in rows], sorted((r["value"] for r in rows), reverse=True))
        self.assertEqual([r["tier"] for r in rows], sorted(r["tier"] for r in rows))
        self.assertEqual((period["days"], period["tradeCount"], period["previousCount"]), (28, 1600, 1600))
        self.assertEqual(self.values["leagueCount"], 77)
        self.assertTrue(all(r["low"] <= r["value"] <= r["high"] for r in rows))
        self.assertEqual({a["id"] for a in self.values["assets"]}, set(self.rows))
        self.assertEqual(len(self.recent["trades"]), 1600)
        for data in (self.values, self.recent):
            text = mv.dump_lines(data)
            self.assertEqual(json.loads(text), data)
            self.assertGreater(text.count("\n"), 60)

    def test_a_real_move_gets_an_arrow_and_few_others_do(self):
        self.assertGreater(self.rows["20"]["trend"], 40)
        self.assertTrue(self.rows["20"]["clear"])
        self.assertEqual(self.rows["20"]["trendDays"], 14)
        # The others get their change too, but it is not called clear.
        others = [r for i, r in self.rows.items() if i != "20"]
        self.assertTrue(all(isinstance(r["trend"], int) for r in others))
        self.assertLessEqual(sum(r["clear"] for r in others), 6)

    def test_trend_falls_back_to_four_weeks_and_never_guesses(self):
        rows = lambda *ids: [{"rows": [{"id": i, "trend": None} for i in ids]}]
        found = {14: {"a": (12, False)}, 28: {"a": (50, True), "b": (-20, True)}}
        with mock.patch.object(mv, "window_trends", lambda trades, players, now, window: found[window[0]]):
            periods = rows("a", "b", "c")
            mv.add_trends(periods, [], {}, NOW)
        self.assertEqual(periods[0]["rows"], [
            {"id": "a", "trend": 12, "clear": False, "trendDays": 14},
            {"id": "b", "trend": -20, "clear": True, "trendDays": 28}, {"id": "c", "trend": None}])
        self.assertEqual(mv.window_trends(self.current, self.players, NOW, (14, 42)), {})

    def test_a_rebuilt_day_matches_the_nightly_values(self):
        saved = mv.history_day(self.values)
        rebuilt = mv.rebuild_day(self.current + self.previous, self.players, NOW)
        self.assertEqual(saved, {"date": "2027-01-15", "values": {i: row["value"] for i, row in self.rows.items()}})
        self.assertEqual(rebuilt, {**saved, "rebuilt": True})
        # Trades made later must not leak into a past day.
        earlier = NOW - 28 * mv.DAY
        self.assertEqual(mv.rebuild_day(self.current + self.previous, self.players, earlier),
                         mv.rebuild_day(self.previous, self.players, earlier))

    def test_a_day_without_enough_trades_is_a_gap(self):
        self.assertIsNone(mv.rebuild_day(self.current[:300], self.players, NOW))
        without = {"generatedAt": NOW, "periods": [{"days": 56, "rows": [{"id": "1", "value": 9}]}]}
        self.assertIsNone(mv.history_day(without))
        self.assertEqual(mv.add_day([{"date": "2027-01-14", "values": {"1": 5}}], None),
                         [{"date": "2027-01-14", "values": {"1": 5}}])

    def test_too_few_trades(self):
        with self.assertRaises(ValueError):
            mv.build(self.current[:300], self.players, NOW, 1)
        # No earlier trades: values, but the trend and volume are unknown.
        period = mv.build_period(self.current[:700], self.players, NOW, 28)
        self.assertIsNone(period["previousCount"])
        self.assertTrue(all(r["trend"] is None and r["before"] is None and not r["busy"] for r in period["rows"]))

    def test_volume_compares_shares_of_all_trades(self):
        self.assertEqual(mv.volume(40, 20, 1000, 1000), (2.0, True))
        self.assertEqual(mv.volume(40, 40, 1000, 2000), (2.0, True))       # steady count, half the trading
        self.assertEqual(mv.volume(40, 40, 1000, 1000), (1.0, False))
        self.assertEqual(mv.volume(6, 1, 1000, 1000)[1], False)            # too few
        self.assertEqual(mv.volume(12, 7, 1000, 1000)[1], False)           # could be chance
        self.assertEqual(mv.volume(15, 0, 1000, 1000)[1], True)
        self.assertEqual(mv.volume(15, 0, 1000, 0), (None, False))


class History(unittest.TestCase):
    def test_a_second_run_on_one_day_replaces_the_first(self):
        days = [{"date": "2027-01-13", "values": {"1": 4}}, {"date": "2027-01-14", "values": {"1": 5}}]
        self.assertEqual(mv.add_day(days, {"date": "2027-01-14", "values": {"1": 6}}),
                         [days[0], {"date": "2027-01-14", "values": {"1": 6}}])
        self.assertEqual(mv.add_day(days, {"date": "2027-01-15", "values": {"1": 7}})[:2], days)

    def test_old_days_thin_out_to_one_a_week_and_stay_that_way(self):
        import datetime
        first, history = datetime.date(2026, 1, 1), []
        for i in range(300):
            history = mv.thin(mv.add_day(history, {"date": (first + datetime.timedelta(i)).isoformat(), "values": {"1": 5}}))
        days = [datetime.date.fromisoformat(day["date"]).toordinal() - first.toordinal() for day in history]
        self.assertEqual(days[-101:], list(range(199, 300)))
        self.assertEqual({b - a for a, b in zip(days[:-101], days[1:-101])}, {7})
        self.assertEqual(days[0], 0)
        self.assertEqual(mv.thin([]), [])

    def test_rebuilt_weeks_need_a_whole_period_of_saved_trades(self):
        trades = [{"id": str(n), "t": NOW - n * mv.DAY, "a": ["1"], "b": ["2"]} for n in range(50)]
        asked = []

        def pool(work, trades, players, times):
            asked.extend((NOW - at) // mv.DAY for at in times)
            return [{"date": mv._date(at), "values": {"1": 1}} for at in times]
        days = mv.rebuild_history(trades, {}, NOW, pool)
        self.assertEqual(asked, [7, 14, 21])               # day 28 would need trades 56 days old
        self.assertEqual([day["date"] for day in days], ["2026-12-25", "2027-01-01", "2027-01-08"])
        self.assertEqual(mv.rebuild_history([], {}, NOW, pool), [])

    def test_file_round_trip_and_damage(self):
        days = [{"date": "2027-01-08", "rebuilt": True, "values": {"1": 4, "2027 R1 mid": 317}},
                {"date": "2027-01-15", "values": {"1": 5}}]
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "history.jsonl"
            self.assertIsNone(collect.read_history(path))
            collect.write_history(path, days)
            self.assertEqual(collect.read_history(path), days)
            self.assertEqual(path.read_text().count("\n"), 2)
            collect.write_history(path, days[::-1])
            with self.assertRaises(RuntimeError):
                collect.read_history(path)
            path.write_text("")
            with self.assertRaises(RuntimeError):
                collect.read_history(path)

    def test_nightly_run_adds_a_day_starts_a_missing_file_and_stops_on_a_damaged_one(self):
        values = {"generatedAt": NOW, "periods": [{"days": 28, "tradeCount": 1, "rows": [
            {"id": "1", "value": 9, "trend": None, "busy": False}]}]}
        old = {"date": "2027-01-14", "values": {"1": 8}}
        rebuilt = {"date": "2027-01-08", "rebuilt": True, "values": {"1": 7}}
        today = {"date": "2027-01-15", "values": {"1": 9}}

        class Api:
            calls = 0

            def get(self, path):
                return {"1": {"position": "QB"}}
        with tempfile.TemporaryDirectory() as folder, \
                mock.patch("sys.argv", ["collect", "--dir", folder]), mock.patch("builtins.print"), \
                mock.patch.object(collect, "Sleeper", Api), mock.patch.object(collect, "ProcessPoolExecutor"), \
                mock.patch.object(collect, "collect", return_value=([], 1)), \
                mock.patch.object(mv, "build", return_value=(values, {})), \
                mock.patch.object(mv, "rebuild_history", return_value=[rebuilt]) as rebuild:
            path = pathlib.Path(folder) / collect.HISTORY
            collect.main()
            self.assertEqual(collect.read_history(path), [rebuilt, today])
            collect.write_history(path, [old])
            collect.main()
            self.assertEqual(collect.read_history(path), [old, today])
            self.assertEqual(rebuild.call_count, 1)
            path.write_text("[]\n")
            (pathlib.Path(folder) / collect.VALUES).write_text("last good")
            with self.assertRaises(Exception):
                collect.main()
            self.assertEqual((pathlib.Path(folder) / collect.VALUES).read_text(), "last good")

    def test_saved_history(self):
        days = collect.read_history(pathlib.Path(__file__).with_name(collect.HISTORY))
        self.assertGreaterEqual(len(days), 12)
        for day in days:
            self.assertRegex(day["date"], r"^\d{4}-\d\d-\d\d$")
            self.assertGreater(len(day["values"]), 100)
            self.assertTrue(all(isinstance(value, int) and value > 0 for value in day["values"].values()))


class RosterSpotCost(unittest.TestCase):
    """TRADE.1: extra pieces in a package are worth less than their sum."""
    truth = {str(i): 1000 * .97 ** i for i in range(60)}

    def fitted(self, cost):
        players = {i: {"name": i, "position": mv.POSITIONS[int(i) % 4], "age": 25, "team": "CHI",
                       "years_exp": 3, "search_rank": 5 + int(i) * 4} for i in self.truth}
        rng, trades = np.random.default_rng(5), []
        while len(trades) < 1600:
            ids = [str(x) for x in rng.choice(60, rng.integers(2, 5), replace=False)]
            cut = rng.integers(1, len(ids))
            def worth(side):
                first, *rest = sorted((self.truth[x] for x in side), reverse=True)
                return first + sum(max(x - cost, .2 * x) for x in rest)
            if abs(np.log(worth(ids[:cut]) / worth(ids[cut:]))) < abs(rng.normal(0, .15)):
                trades.append({"id": str(len(trades)), "t": NOW, "a": ids[:cut], "b": ids[cut:]})
        assets = sorted(self.truth)
        logs, found = mv.fit(trades, assets, players)
        # Both numbers in units of the same player's value.
        return found / np.exp(logs[assets.index("10")]), cost / self.truth["10"]

    def test_a_real_cost_is_recovered_and_none_is_invented(self):
        found, real = self.fitted(120)
        self.assertAlmostEqual(found, real, delta=.35 * real)
        found, _ = self.fitted(0)
        self.assertLess(found, .4 * real)

    def test_published_settings(self):
        players = {i: {"name": i, "position": "WR", "search_rank": int(i)} for i in self.truth}
        rng = np.random.default_rng(1)
        trades = [{"id": str(n), "t": NOW - mv.DAY, "a": [str(a)], "b": [str(b), str(c)]}
                  for n, (a, b, c) in enumerate(rng.choice(60, 3, replace=False) for _ in range(600))]
        with mock.patch.object(mv, "PERIODS", (28,)):
            values, _ = mv.build(trades, players, NOW, 5)
        self.assertEqual(values["trade"], {"eliteRank": 24, "eliteBonus": .13})
        cost = values["periods"][0]["spotCost"]
        self.assertIsInstance(cost, int)
        self.assertGreaterEqual(cost, 0)


def league(**changes):
    return {"league_id": "10", "season": "2026", "previous_league_id": "9", "total_rosters": 12,
            "roster_positions": ["QB", "SUPER_FLEX"], "settings": {"type": 2, "trade_deadline": 12},
            "scoring_settings": {"rec": 1, "bonus_rec_te": .5}, **changes}


class Collecting(unittest.TestCase):
    def test_owner_league_filter(self):
        self.assertTrue(collect.qualifies(league()))
        self.assertTrue(collect.qualifies(league(roster_positions=["QB", "QB"])))
        for changes in ({"settings": {"type": 0}}, {"roster_positions": ["QB", "FLEX"]}, {"total_rosters": 32},
                        {"scoring_settings": {"rec": 1}}, {"scoring_settings": {"rec": .5, "bonus_rec_te": .5}}):
            self.assertFalse(collect.qualifies(league(**changes)), changes)

    def test_weeks_to_read(self):
        state = {"season": "2026", "season_type": "regular", "leg": 13}
        self.assertEqual(collect.legs_to_read(league(), state, 1), [12, 13])
        self.assertEqual(collect.legs_to_read(league(), {**state, "leg": 16}, 1), [])
        self.assertEqual(collect.legs_to_read(league(season="2027"), state, 1), [1])
        spring = {"season": "2027", "season_type": "off", "leg": 0, "league_create_season": "2027"}
        self.assertEqual(collect.seasons_to_read(spring), [2026, 2027])
        self.assertEqual(collect.legs_to_read(league(), spring, 1), [17, 18])
        self.assertEqual(collect.legs_to_read(league(season="2027"), spring, 1), [1])

    def test_renewed_leagues_are_read_all_winter(self):
        # A renewed league trades in week 1 of its new season, whatever Sleeper calls the old one by then.
        renewed, old = league(season="2027"), league()
        for state, last in (({"season": "2026", "season_type": "regular", "leg": 18, "league_create_season": "2027"}, [17, 18]),
                            ({"season": "2026", "season_type": "post", "leg": 1, "league_create_season": "2027"}, [17, 18]),
                            ({"season": "2026", "season_type": "off", "leg": 0, "league_create_season": "2027"}, None),
                            ({"season": "2027", "season_type": "off", "leg": 0, "league_create_season": "2027"}, [17, 18]),
                            ({"season": "2027", "season_type": "pre", "leg": 2, "league_create_season": "2027"}, [17, 18])):
            self.assertIn(2027, collect.seasons_to_read(state), state)
            self.assertEqual(collect.legs_to_read(renewed, state, 1), [1], state)
            if last:
                self.assertEqual(collect.legs_to_read({**old, "settings": {**old["settings"], "trade_deadline": 99}}, state, 1), last, state)

    def test_pick_tiers_use_last_season_before_the_draft(self):
        asked = []

        class Api:
            def get(self, path):
                asked.append(path)
                return [{"roster_id": i, "settings": {"ppts": i}} for i in range(1, 13)]
        cache = {}
        self.assertEqual(collect.make_tier_of(Api(), league(), cache)("2027", 1), "early")
        self.assertEqual(collect.make_tier_of(Api(), league(), cache)("2026", 12), "late")
        self.assertIsNone(collect.make_tier_of(Api(), league(), cache)("2028", 1))
        self.assertEqual(asked, ["/league/10/rosters", "/league/9/rosters"])

    def test_many_failed_requests_stop_the_run(self):
        class Api:
            failed = 0

            def many(self, paths):
                self.failed += len(paths)
                return [None] * len(paths)
        state = {"season": "2026", "season_type": "regular", "leg": 5}
        with mock.patch.object(collect, "find_leagues", return_value={"10": league()}):
            with self.assertRaises(RuntimeError):
                collect.collect(Api(), "x", state, {}, [], 1)

    def test_state_keeps_recent_trades_without_league_or_manager(self):
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "state.jsonl"
            new, old = ({"id": i, "t": NOW - days * mv.DAY, "a": ["1"], "b": ["2"]} for i, days in (("n", 3), ("o", 200)))
            collect.write_state(path, [new, old], NOW)
            self.assertEqual(collect.read_state(path), [new])
            mark, row = path.read_text().splitlines()
            self.assertEqual(json.loads(row), ["n", new["t"], ["1"], ["2"]])
            self.assertTrue(collect.counts_two_way(path))
            path.write_text(row + "\n")
            self.assertFalse(collect.counts_two_way(path))
            path.write_text("")
            self.assertFalse(collect.counts_two_way(path))

    def test_two_way_players_count_at_the_position_they_can_be_played_at(self):
        raw_players = {"1": {"position": "DB", "fantasy_positions": ["DB", "WR"], "full_name": "Two Way"},
                       "2": {"position": "FB", "fantasy_positions": ["RB"], "full_name": "Full Back"},
                       "3": {"position": "TE", "fantasy_positions": ["QB", "TE"], "full_name": "Own Position"},
                       "4": {"position": "LB", "fantasy_positions": ["LB"]}, "5": {"position": "K"}, "6": {}}
        self.assertEqual({i: p["position"] for i, p in collect.compact_players(raw_players).items()},
                         {"1": "WR", "2": "RB", "3": "TE"})

    def test_old_trades_of_a_two_way_player_are_read_again_and_no_others(self):
        # 1 is the two-way player. "whole" was saved without him, "swap" never.
        weeks = {3: [raw(transaction_id="whole", adds={"1": 1, "3": 1, "2": 2}, drops={"1": 2, "3": 2, "2": 1}),
                     raw(transaction_id="swap"), raw(transaction_id="other", adds={"3": 1, "2": 2}, drops={"3": 2, "2": 1}),
                     raw(transaction_id="saved", adds={"3": 1, "2": 2}, drops={"3": 2, "2": 1})],
                 13: [raw(transaction_id="new", adds={"3": 1, "2": 2}, drops={"3": 2, "2": 1})]}
        asked = []

        class Api:
            failed = 0

            def many(self, paths):
                asked.extend(paths)
                return [weeks.get(int(path.rsplit("/", 1)[1])) for path in paths]
        state = {"season": "2026", "season_type": "regular", "leg": 13}
        players = {"1": {"position": "WR"}, "2": {"position": "RB"}, "3": {"position": "WR"}}
        known = [{"id": "whole", "t": NOW, "a": ["3"], "b": ["2"]}, {"id": "saved", "t": 5, "a": ["3"], "b": ["2"]}]
        with mock.patch.object(collect, "find_leagues", return_value={"10": league()}):
            trades, _ = collect.collect(Api(), "x", state, players, known, 1, frozenset(["1"]))
            found = {t["id"]: t for t in trades}
            self.assertEqual(set(found), {"whole", "swap", "saved", "new"})
            self.assertEqual((found["whole"]["a"], found["swap"]["a"], found["saved"]["t"]), (["1", "3"], ["1"], 5))
            self.assertEqual(len(asked), 13)
            asked.clear()
            trades, _ = collect.collect(Api(), "x", state, players, known, 1)
            self.assertEqual({t["id"] for t in trades}, {"whole", "saved", "new"})
            self.assertEqual(len(asked), 2)


if __name__ == "__main__":
    unittest.main()
