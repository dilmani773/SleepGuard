import numpy as np

from sleepguard_ml.intervals import ahi_range, coverage, fit_log_conformal, referral_certainty


def test_range_contains_prediction_and_grows_with_ahi():
    lo, hi = ahi_range(10, 0.3)
    assert lo < 10 < hi and lo >= 0
    assert (ahi_range(40, 0.3)[1] - ahi_range(40, 0.3)[0]) > (hi - lo)
    assert ahi_range(0, 0.3)[0] == 0


def test_conformal_coverage_close_to_level():
    rng = np.random.default_rng(0)
    t = rng.uniform(0, 60, 2000)
    p = np.expm1(np.log1p(t) + rng.normal(0, 0.3, t.size))
    q = fit_log_conformal(t[:1000], p[:1000], 0.9)
    assert 0.86 <= coverage(t[1000:], p[1000:], q) <= 0.94


def test_referral_certainty():
    assert referral_certainty(40, 0.3, 12.5) == "refer"
    assert referral_certainty(2, 0.3, 12.5) == "no_refer"
    assert referral_certainty(12, 0.3, 12.5) == "borderline"
    assert referral_certainty(13, None, 12.5) == "refer"


def test_sqrt_scale():
    lo, hi = ahi_range(16, 1.0, "sqrt")
    assert abs(lo - 9) < 1e-9 and abs(hi - 25) < 1e-9
    assert ahi_range(0.5, 1.0, "sqrt")[0] == 0
