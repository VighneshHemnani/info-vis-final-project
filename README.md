# To Dip or Not to Dip?

An interactive dashboard comparing three investment strategies using $1,000 in monthly contributions across historical market conditions.

[View Live Dashboard](https://vighneshhemnani.github.io/info-vis-final-project/)

## Strategies

- **Regular DCA:** Invest $1,000 monthly.
- **DCA + Dip:** Invest $800 monthly and reserve $200 for dips.
- **Dip Only:** Reserve all $1,000 for dips.

## Data

Historical SPY, VIX and BIL data from Yahoo Finance (2008–2025), covering 4,529 trading days.

## Technology

Python, HTML, CSS, JavaScript and D3.js.

## Run Locally

From the repository root:

```bash
python3 -m http.server 8000
```

Open http://localhost:8000.

To regenerate the simulation results:

```bash
python3 prepare.py
```

Requires Python 3.9+ with no additional packages.

## Usage

Select a time horizon and dip sensitivity, then explore individual starting months to compare historical outcomes.