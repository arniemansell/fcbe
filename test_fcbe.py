import unittest

import pandas as pd

import fcbe


class FcLogHelperTests(unittest.TestCase):
    def test_nearest_index_uses_closest_timestamp(self):
        df = pd.DataFrame({"TimeUS": [0, 10, 20, 30]})
        self.assertEqual(fcbe.FcLog.nearest_index_to_time_us(df, 24), 2)


class StaticPositionTests(unittest.TestCase):
    def setUp(self):
        fcbe.config = {
            "find_static_position_times": {
                "window_us": 2_000_000,
                "tolerance_metres": 1.0,
                "hysteresis": 3,
                "flying_altitude_metres": 25,
            }
        }

    def test_takeoff_stops_search(self):
        class FakeLog:
            is_valid = True

            def get_pos_time_range_us(self):
                return [0, 10_000_000]

            def get_origin(self):
                return fcbe.Pos(0.0, 0.0, 0.0)

            def get_pos_at_time_us(self, time_us):
                return fcbe.Pos(0.0, 0.0, 30.0, timeUS=time_us)

        fcbe.log = FakeLog()
        self.assertEqual(fcbe.find_static_position_times(), [])

    def test_rc_switch_transitions_are_counted_on_threshold(self):
        rcin = pd.DataFrame(
            {
                "C6": [1499, 1500, 1499],
                "TimeUS": [100, 200, 300],
            }
        )

        class FakeLog:
            def get_msg_log(self, msg_type):
                return rcin if msg_type == "RCIN" else None

        fcbe.log = FakeLog()
        fcbe.config = {"find_rc_switch_times": {"rc_switch_channel": 6}}
        self.assertEqual(fcbe.find_rc_switch_times(), [100, 200])


if __name__ == "__main__":
    unittest.main()
