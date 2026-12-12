"""Cheap-sensor problems, used for (1) robustness tests and (2) noise-augmented training.

The conditions match scripts/robustness.py exactly, so CV results and the final stress test agree.
"""
from __future__ import annotations

import numpy as np

from .io import from_arrays, to_arrays
from .schemas import Recording


def gaps(n, frac, rng, lo=30, hi=120):
    m = np.zeros(n, bool)
    while m.mean() < frac:
        L = int(rng.integers(lo, hi))
        s = int(rng.integers(0, max(n - L, 1)))
        m[s:s + L] = True
    return m


def smooth(x, k):
    ok = np.isfinite(x)
    num = np.convolve(np.where(ok, x, 0.0), np.ones(k), "same")
    den = np.convolve(ok.astype(float), np.ones(k), "same")
    out = num / np.maximum(den, 1)
    out[~ok] = np.nan
    return out


def drop(s, h, frac, r):
    m = gaps(len(s), frac, r)
    s, h = s.copy(), h.copy()
    s[m] = np.nan
    h[m] = np.nan
    return s, h


def combo(s, h, r):
    """per-night bias in [-2, 2], SD 1% noise, 4 s averaging, 5% dropouts"""
    s = smooth(s + r.uniform(-2, 2) + r.normal(0, 1, len(s)), 4)
    h = smooth(h + r.normal(0, 2, len(h)), 4)
    return drop(s, h, 0.05, r)


CONDITIONS = {
    "clean": lambda s, h, r: (s, h),
    "raw noise SD 1%": lambda s, h, r: (s + r.normal(0, 1, len(s)), h + r.normal(0, 2, len(h))),
    "noise SD 1% + 4 s avg": lambda s, h, r: (smooth(s + r.normal(0, 1, len(s)), 4),
                                              smooth(h + r.normal(0, 2, len(h)), 4)),
    "realistic MAX30102 combo": combo,
}


def random_cheap_sensor(s, h, r):
    """A random cheap-sensor version for training: noise SD 0.5 to 2%, sometimes averaged,
    bias -2..2%, 0 to 10% dropouts."""
    sd = r.choice([0.5, 1.0, 1.5, 2.0])
    s = s + r.uniform(-2, 2) + r.normal(0, sd, len(s))
    h = h + r.normal(0, 2 * sd, len(h))
    if r.random() < 0.5:
        s, h = smooth(s, int(r.choice([3, 4, 6]))), smooth(h, 4)
    return drop(s, h, float(r.uniform(0, 0.10)), r)


def random_device(s, h, r):
    """Training copy that looks like our prototype (bench tests, Dec 2026): calibrated SpO2 with
    SD 0.3 to 1.0 % noise and small bias, whole numbers; a much noisier pulse (SD 2 to 12 bpm,
    the Maxim algorithm); a few motion spikes (SpO2 dips 3 to 7 % for 3 to 10 s with a pulse jump);
    0 to 5 % dropouts."""
    n = len(s)
    s = s + r.uniform(-1, 1) + r.normal(0, r.uniform(0.3, 1.0), n)
    h = h + r.normal(0, r.uniform(2, 12), n)
    for _ in range(int(r.poisson(2 * n / 3600))):  # about 2 spikes per hour
        L, st = int(r.integers(3, 11)), int(r.integers(0, max(n - 11, 1)))
        s[st:st + L] -= r.uniform(3, 7)
        h[st:st + L] += r.uniform(30, 50)
    s, h = np.round(s), np.round(h)
    return drop(s, h, float(r.uniform(0, 0.05)), r)


def device_like(s, h, r, spo2_sd: float = 0.5, hr_sd: float = 8.6):
    """Evaluation condition: the noise measured on the prototype in the rest test."""
    return np.round(s + r.normal(0, spo2_sd, len(s))), np.round(h + r.normal(0, hr_sd, len(h)))


def load_device_profile(path):
    """Noise recorded on the prototype (scripts/device_noise_profile.py): residual SpO2 and pulse
    around their slow trend, one value per second, NaN where the device gave nothing."""
    z = np.load(path)
    return {"spo2": z["spo2_resid"].astype(float), "hr": z["hr_resid"].astype(float)}


def _tile(resid, n, r):
    """n seconds of real device noise: random cuts of the recording, end to end (keeps its
    second-to-second structure, which plain random noise does not have)."""
    out, L = np.empty(0), len(resid)
    while len(out) < n:
        st = int(r.integers(0, L))
        out = np.concatenate([out, resid[st:], resid[:st]])
    return out[:n]


def empirical_device(profile, scale: float = 1.0, bias: float = 0.0):
    """Evaluation condition: add the prototype's own recorded noise (SpO2 and pulse together)."""
    def fn(s, h, r):
        n = len(s)
        st = int(r.integers(0, 10 ** 9))
        rs, rh = np.random.default_rng(st), np.random.default_rng(st)  # same cuts for both signals
        ns, nh = _tile(profile["spo2"], n, rs), _tile(profile["hr"], n, rh)
        s2, h2 = np.round(s + bias + scale * ns), np.round(h + scale * nh)
        gap = ~np.isfinite(ns)
        s2[gap], h2[gap] = np.nan, np.nan
        return s2, h2
    return fn


def random_empirical(profile):
    """Training copies with the prototype's recorded noise, 0.7 to 1.5 times as strong,
    bias -1 to +1 %, 0 to 5 % extra dropouts."""
    def fn(s, h, r):
        s, h = empirical_device(profile, float(r.uniform(0.7, 1.5)), float(r.uniform(-1, 1)))(s, h, r)
        return drop(s, h, float(r.uniform(0, 0.05)), r)
    return fn


def perturb(rec: Recording, fn, seed: int) -> Recording:
    s, h = to_arrays(rec)
    s, h = fn(s, h, np.random.default_rng(seed))
    return from_arrays(rec.recording_id, rec.source, np.clip(s, 0, 100), h, labels=rec.labels,
                       start_time=rec.start_time)
