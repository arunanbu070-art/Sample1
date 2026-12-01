"""
SIMULATED signal-timing recommendations (demonstration only).

Not connected to any signal hardware and not validated for real junctions.

Method
  * Daily volume at a dataset location (TRIP.AI prediction or a what-if
    value) is converted to a design-hour flow with a configurable peak-hour
    factor (default 9% of daily traffic in the busiest hour – a common
    traffic-engineering rule of thumb, not something measured in the dataset).
  * The flow is split across N/S/E/W approaches with user-set shares, because
    the dataset has no turning-movement or approach counts.
  * Webster's method gives the optimum cycle C0 = (1.5L + 5) / (1 − Y) and
    green splits proportional to each phase's critical flow ratio.
  * Both the Webster plan and a fixed pre-timed plan are evaluated with
    Webster's average-delay formula and a 1-second queue simulation with
    Poisson arrivals (fixed seed, so results are reproducible).
"""
from __future__ import annotations

import math

import numpy as np

APPROACHES = ["North", "South", "East", "West"]
PHASES = {"North–South": ["North", "South"], "East–West": ["East", "West"]}


def _webster_delay(q: float, s: float, c: float, g: float) -> float | None:
    """Average delay (s/veh) for one approach; None if the approach is oversaturated."""
    if q <= 0:
        return 0.0
    lam = g / c
    qs, ss = q / 3600, s / 3600
    x = qs / (lam * ss)
    if x >= 1:
        return None
    d1 = c * (1 - lam) ** 2 / (2 * (1 - lam * x))
    d2 = x ** 2 / (2 * qs * (1 - x))
    d3 = 0.65 * (c / qs ** 2) ** (1 / 3) * x ** (2 + 5 * lam)
    return max(d1 + d2 - d3, 0.0)


def _simulate(flows: dict, sat: dict, cycle: float, greens: dict, seconds: int, seed: int) -> dict:
    rng = np.random.default_rng(seed)
    order = list(PHASES)
    starts, t = {}, 0.0
    lost = (cycle - sum(greens.values())) / len(order)
    for ph in order:
        starts[ph] = (t, t + greens[ph])
        t += greens[ph] + lost
    queue = {a: 0.0 for a in APPROACHES}
    served = {a: 0 for a in APPROACHES}
    wait = 0.0
    arrivals = 0
    series = []
    for sec in range(seconds):
        tc = sec % cycle
        for ph, apps in PHASES.items():
            green = starts[ph][0] <= tc < starts[ph][1]
            for a in apps:
                n = rng.poisson(flows[a] / 3600)
                arrivals += n
                queue[a] += n
                if green and queue[a] > 0:
                    out = min(queue[a], sat[a] / 3600)
                    queue[a] -= out
                    served[a] += out
        wait += sum(queue.values())
        if sec % 10 == 0:
            series.append({"t": sec, "queue": round(sum(queue.values()), 2)})
    total_served = sum(served.values())
    return {"avg_delay_s": round(wait / max(arrivals, 1), 1), "max_queue_veh": round(max(p["queue"] for p in series), 1),
            "end_queue_veh": round(sum(queue.values()), 1), "throughput_veh_h": round(total_served * 3600 / seconds),
            "arrivals": int(arrivals), "series": series}


def recommend(*, location: dict, daily_volume: float, volume_source: str, congestion: dict | None,
              peak_hour_factor: float = 0.09, shares: dict | None = None, lanes: int = 2,
              sat_flow_per_lane: float = 1800, lost_time_per_phase: float = 4.0,
              pretimed_cycle: float = 120.0, sim_minutes: int = 15, seed: int = 7) -> dict:
    shares = shares or {a: 25 for a in APPROACHES}
    tot = sum(max(float(shares.get(a, 0)), 0) for a in APPROACHES)
    if tot <= 0:
        raise ValueError("Approach shares must add up to more than 0.")
    design_hour = daily_volume * peak_hour_factor
    flows = {a: design_hour * max(float(shares.get(a, 0)), 0) / tot for a in APPROACHES}
    sat = {a: sat_flow_per_lane * lanes for a in APPROACHES}
    y = {ph: max(flows[a] / sat[a] for a in apps) for ph, apps in PHASES.items()}
    Y = sum(y.values())
    L = lost_time_per_phase * len(PHASES)
    notes = []
    if Y >= 0.95:
        cycle = 150.0
        notes.append(f"Critical flow ratio Y = {Y:.2f} ≥ 0.95: demand is at or above what this junction layout can "
                     "serve, so the cycle is capped at 150 s and queues will keep growing. Real mitigation would need "
                     "more lanes, diversion or demand management.")
    else:
        cycle = min(max((1.5 * L + 5) / (1 - Y), 40.0), 150.0)
    eff = cycle - L
    greens = {ph: max(eff * y[ph] / Y if Y > 0 else eff / len(PHASES), 7.0) for ph in PHASES}
    scale = eff / sum(greens.values())
    greens = {ph: g * scale for ph, g in greens.items()}
    pre_eff = pretimed_cycle - L
    pre_greens = {ph: pre_eff / len(PHASES) for ph in PHASES}

    def evaluate(c, gs):
        per, tot_d, tot_q, over = {}, 0.0, 0.0, False
        for ph, apps in PHASES.items():
            for a in apps:
                d = _webster_delay(flows[a], sat[a], c, gs[ph])
                per[a] = None if d is None else round(d, 1)
                if d is None:
                    over = True
                else:
                    tot_d += d * flows[a]
                    tot_q += flows[a]
        cap = sum(sat[a] * gs[ph] / c for ph, apps in PHASES.items() for a in apps)
        return {"cycle_s": round(c, 1), "greens_s": {ph: round(g, 1) for ph, g in gs.items()},
                "webster_avg_delay_s": None if over else round(tot_d / max(tot_q, 1e-9), 1),
                "approach_delay_s": per, "oversaturated": over, "capacity_veh_h": round(cap)}

    adaptive = evaluate(cycle, greens)
    pretimed = evaluate(pretimed_cycle, pre_greens)
    secs = int(sim_minutes * 60)
    adaptive["simulation"] = _simulate(flows, sat, cycle, greens, secs, seed)
    pretimed["simulation"] = _simulate(flows, sat, pretimed_cycle, pre_greens, secs, seed)
    a_sim, p_sim = adaptive["simulation"], pretimed["simulation"]
    impact = {
        "avg_delay_change_pct": round((a_sim["avg_delay_s"] - p_sim["avg_delay_s"]) / max(p_sim["avg_delay_s"], 1e-9) * 100, 1),
        "max_queue_change_pct": round((a_sim["max_queue_veh"] - p_sim["max_queue_veh"]) / max(p_sim["max_queue_veh"], 1e-9) * 100, 1),
        "basis": f"{sim_minutes}-minute Poisson-arrival queue simulation (seed {seed}) of the same demand under both plans.",
    }
    ph_text = ", ".join(f"{ph} {g:.0f} s" for ph, g in greens.items())
    explanation = (f"{location['road']} ({location['area']}): {daily_volume:,.0f} vehicles/day "
                   f"({volume_source}) → about {design_hour:,.0f} vehicles in the design hour at a "
                   f"{peak_hour_factor:.0%} peak-hour factor. Critical flow ratio Y = {Y:.2f}. Webster's method gives a "
                   f"{cycle:.0f} s cycle with green split {ph_text}, versus a fixed {pretimed_cycle:.0f} s plan split evenly.")
    return {
        "simulation_only": True,
        "disclaimer": ("Simulation for demonstration. Not connected to signal hardware, not validated for real "
                       "junctions and not suitable for safety-critical control."),
        "location": location, "daily_volume": round(daily_volume), "volume_source": volume_source,
        "congestion": congestion,
        "assumptions": {"peak_hour_factor": peak_hour_factor, "approach_shares_pct": {a: round(float(shares.get(a, 0)) / tot * 100, 1) for a in APPROACHES},
                        "lanes_per_approach": lanes, "saturation_flow_veh_h_per_lane": sat_flow_per_lane,
                        "lost_time_per_phase_s": lost_time_per_phase, "phases": PHASES,
                        "pretimed_cycle_s": pretimed_cycle},
        "design_hour_flow_veh_h": round(design_hour), "approach_flows_veh_h": {a: round(v) for a, v in flows.items()},
        "flow_ratios": {ph: round(v, 3) for ph, v in y.items()}, "critical_flow_ratio_Y": round(Y, 3),
        "adaptive_webster": adaptive, "pretimed_baseline": pretimed, "estimated_impact": impact,
        "explanation": explanation, "notes": notes,
    }
