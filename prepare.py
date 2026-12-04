# Generate an offline dataset from the frozen daily market snapshot, which was extracted from Yahoo Finance


import csv
import json
from pathlib import Path
from statistics import mean, quantiles

ROOT = Path(__file__).resolve().parent
RULES = {"Mild": (25, 5), "Moderate": (30, 10), "Severe": (35, 15)}
HORIZONS = (1, 3, 5, 10)


def market():

    with (ROOT / "data/aligned_daily.csv").open() as f:
        rows = list(csv.DictReader(f))
    
    for i, r in enumerate(rows):

        for key in ("spy", "spy_close", "bil", "vix"):
            r[key] = float(r[key])

        high = max(x["spy_close"] for x in rows[max(0, i-251):i+1])

        r["drop"] = 100 * (high - r["spy_close"]) / high

    return rows


def signals(rows, rule):

    vix, drop = rule

    return [(1 if r["vix"] >= vix else 0) | (2 if r["drop"] >= drop else 0)
            for r in rows]


def simulate(rows, active, months, saved):

    # Run one independent strategy. months includes the valuation endpoint

    start, end = months[0], months[-1]
    deposits = set(months[:-1])
    units = reserve = 0.0
    path, trades = [], []
    purchases = 0

    for i in range(start, end+1):

        today, prior = rows[i], rows[i-1]
        reserve *= today["bil"] / prior["bil"]
        price = today["spy"]
        amount = 0

        if i in deposits:
            reserve += saved
            amount = 1000 - saved

        # Only yesterday's signal is available. A change of cause is not a new event.
        if reserve and active[i-1] and (i == start or not active[i-2]):
            trades.append([prior["date"], today["date"], active[i-1],
                           round(prior["vix"], 2), round(prior["drop"], 2), round(reserve, 2)])
            amount += reserve
            reserve = 0

        if amount:
            units += amount / price
            purchases += 1
        value = units * price + reserve

        if i in deposits or i == end:
            path.append(value)

    return path, reserve, purchases, trades


def stats(values):
    q1, mid, q3 = quantiles(values, n=4, method="inclusive")
    return [round(x, 2) for x in (mean(values), q1, mid, q3)]


def generate():
    rows = market()
    first = [i for i, r in enumerate(rows) if r["date"] >= "2009" and
             r["date"][:7] != rows[i-1]["date"][:7]]
    data = {}

    for years in HORIZONS:

        n = years * 12
        data[years] = {}
        baseline = []

        for name, rule in RULES.items():
            active = signals(rows, rule)
            cases, paths, gaps = [], [], []

            for j in range(len(first)-n):

                months = first[j:j+n+1]
                a, b = (rows[k] for k in (months[0], months[-1]))
                accounts = [simulate(rows, active, months, saved) for saved in (0, 200, 1000)]
                lines = [x[0] for x in accounts]

                if name == "Mild":
                    baseline.append(lines[0])

                paths.append(lines)
                gap = lines[2][-1] - lines[0][-1]
                gaps.append(gap)
                cases.append(dict(start=a["date"], end=b["date"], spy=round(100*(b["spy"]/a["spy"]-1), 2),
                                  balances=[round(x[-1], 2) for x in lines], gap=round(gap, 2),
                                  reserves=[round(x[1], 2) for x in accounts],
                                  buys=[x[2] for x in accounts], trades=accounts[2][3]))
                
            averages = [[round(mean(p[k][i] for p in paths), 2) for i in range(n+1)] for k in range(3)]

            summary = dict(cases=cases, lines=averages, gap=stats(gaps),
                           wins=sum(g > 0 for g in gaps), losses=sum(g < 0 for g in gaps),
                           idle=sum(not c["trades"] for c in cases),
                           stats=[stats([p[k][-1] for p in paths]) for k in range(3)])
            
            data[years][name] = summary

            print(years, name, len(cases), [round(x[-1]) for x in averages],
                  summary["wins"], summary["idle"], min(gaps), max(gaps))
            
    return data


if __name__ == "__main__":
    output = generate()
    (ROOT / "data/results.js").write_text("const RESULTS = " + json.dumps(output, separators=(",", ":")) + ";\n")
