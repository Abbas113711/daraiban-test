import sys
import unittest
import numpy as np
import pandas as pd
from benchmark import dataset, load, split, H, FEATURES


class TemporalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = load(archive)
        cls.data = dataset(cls.raw)

    def test_point_in_time(self):
        cutoff = pd.Timestamp("2019-12-01")
        truncated = dataset(self.raw[self.raw.date <= cutoff])
        original = self.data[self.data.end <= cutoff]
        pd.testing.assert_frame_equal(original[FEATURES + ["event"]], truncated[FEATURES + ["event"]])

    def test_purge_and_nonoverlap(self):
        train, dev, test = split(self.data)
        self.assertLess(train.end.max(), dev.date.min())
        self.assertLess(dev.end.max(), test.date.min())
        self.assertEqual(test.ticker.nunique(), 100)
        for _, group in test.groupby("ticker"):
            self.assertTrue((group.date.values[1:] >= group.end.values[:-1]).all())

    def test_event_definition(self):
        target = self.data.iloc[-1]
        g = self.raw[(self.raw.ticker == target.ticker) & (self.raw.date > target.date)].head(H)
        self.assertEqual(g.date.max(), target.end)
        self.assertAlmostEqual(np.cumprod(g.close/g.open).min()-1, target.trough)


if __name__ == "__main__":
    archive = sys.argv.pop(1)
    unittest.main()
