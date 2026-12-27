# Weekly KPI

A one-page scorecard for a weekly team meeting. It shows each number against its target, what moved since last week, and the last 12 weeks.

The numbers live in two CSV files, so updating the page means adding one line. There is nothing to install and no build step.

The figures in this repo are made up.

## Use it

- `data/weeks.csv` has one row per week and one column per number. Leave a cell empty if you have no figure.
- `data/metrics.csv` has the unit, target and owner for each column, and whether `higher` or `lower` is better.

To see it on your computer, run `npx serve` in this folder and open the address it prints.

"Copy summary" gives you the week as plain text for email or chat. "Open a CSV" shows a file from your computer without uploading it.

## Put it online

1. Push this folder to a public GitHub repo. GitHub Pages needs a paid plan for private repos.
2. In the repo, open Settings, then Pages, and set the source to "GitHub Actions".
3. Open the Actions tab and run the workflow once.

**A public repo makes your numbers public.** Keep real figures in a private repo, or use "Open a CSV".

## What the statuses mean

- On target: met or beat the target.
- Close: within 10% of it.
- Behind: further away than that.

Run the tests with `node --test`.
