"""Prediction ranges for the AHI estimate (split conformal on a transformed scale).

The error of an AHI estimate grows with the AHI, so the range is built on g(AHI), with
g = log(1 + AHI) ("log") or sqrt(AHI) ("sqrt", the usual scale for count rates):
    r_i = |g(true_i) - g(pred_i)|      on out-of-fold CV predictions
    q   = the ceil((n + 1) * level) / n quantile of r
    range = [g^-1(g(pred) - q), g^-1(g(pred) + q)]
If the CV nights and new nights are alike (exchangeable), about `level` of new nights have their
true AHI inside the range. q is fitted on cross-validation only; the test sets only report coverage.
"""
from __future__ import annotations

import math
from typing import Dict, Optional, Sequence, Tuple

import numpy as np

SCALES = ("log", "sqrt")


def _g(x, scale):
    x = np.clip(np.asarray(x, float), 0, None)
    return np.log1p(x) if scale == "log" else np.sqrt(x)


def _ginv(y, scale):
    y = np.asarray(y, float)
    return np.expm1(y) if scale == "log" else np.square(np.clip(y, 0, None))


def fit_conformal(true_ahi: Sequence[float], pred_ahi: Sequence[float], level: float = 0.9,
                  scale: str = "log") -> float:
    t, p = np.asarray(true_ahi, float), np.asarray(pred_ahi, float)
    ok = np.isfinite(t) & np.isfinite(p)
    r = np.abs(_g(t[ok], scale) - _g(p[ok], scale))
    n = len(r)
    if n < 20:
        raise ValueError("need at least 20 nights to fit a prediction range")
    k = min(n, math.ceil((n + 1) * level))  # finite-sample correction
    return float(np.sort(r)[k - 1])


def fit_log_conformal(true_ahi, pred_ahi, level: float = 0.9) -> float:
    return fit_conformal(true_ahi, pred_ahi, level, "log")


def ahi_range(pred_ahi: float, q: float, scale: str = "log") -> Tuple[float, float]:
    gp = float(_g(max(pred_ahi, 0.0), scale))
    lo = 0.0 if scale == "sqrt" and gp - q <= 0 else float(_ginv(gp - q, scale))
    return max(0.0, lo), float(_ginv(gp + q, scale))


def coverage(true_ahi: Sequence[float], pred_ahi: Sequence[float], q: float, scale: str = "log") -> float:
    t = np.asarray(true_ahi, float)
    lo_hi = np.array([ahi_range(float(p), q, scale) for p in pred_ahi])
    return float(((t >= lo_hi[:, 0]) & (t <= lo_hi[:, 1])).mean())


def referral_certainty(pred_ahi: float, q: Optional[float], cutoff: float, scale: str = "log") -> str:
    """'refer' / 'no_refer' when the whole range is on one side of the cutoff, else 'borderline'."""
    if q is None:
        return "refer" if pred_ahi >= cutoff else "no_refer"
    lo, hi = ahi_range(pred_ahi, q, scale)
    if lo >= cutoff:
        return "refer"
    if hi < cutoff:
        return "no_refer"
    return "borderline"


def summary(true_ahi, pred_ahi, q: float, cutoff: float, scale: str = "log") -> Dict[str, float]:
    t, p = np.asarray(true_ahi, float), np.asarray(pred_ahi, float)
    rng = np.array([ahi_range(float(x), q, scale) for x in p])
    cert = np.array([referral_certainty(float(x), q, cutoff, scale) for x in p])
    pos = t >= 15
    return {
        "coverage": float(((t >= rng[:, 0]) & (t <= rng[:, 1])).mean()),
        "median_width": float(np.median(rng[:, 1] - rng[:, 0])),
        "share_borderline": float((cert == "borderline").mean()),
        # of people with AHI >= 15, how many are 'refer' (sure), 'borderline', or 'no_refer' (missed)
        "pos_sure": float((cert[pos] == "refer").mean()) if pos.any() else float("nan"),
        "pos_borderline": float((cert[pos] == "borderline").mean()) if pos.any() else float("nan"),
        "neg_sure": float((cert[~pos] == "no_refer").mean()) if (~pos).any() else float("nan"),
    }
