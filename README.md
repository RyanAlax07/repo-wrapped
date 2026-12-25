# Repo Wrapped

Turn a public GitHub repository's year of commit activity into a shareable recap card. Repo Wrapped is a tiny, dependency-free web app: enter a repository, choose a year, then download a PNG or share a link that rebuilds the card.

**Live demo:** enable GitHub Pages for this repository (Settings → Pages → Deploy from a branch → `main` / `/ (root)`). The app is the static site at `index.html`.

## Run locally

Open `index.html` in a browser, or serve this directory with any static file server:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000>.

## How it works

- Reads public repository metadata and commit pages from GitHub's unauthenticated REST API.
- Counts commits in the selected year using GitHub's pagination links; samples up to 200 commits (the newest and oldest pages) for the monthly activity chart.
- Creates the downloadable 1200 × 630 PNG directly in the browser canvas.
- Keeps the selected repository and year in the URL so recap links are reproducible.
- Requires no account, token, server, dependencies, or build step. GitHub's unauthenticated API rate limit applies.

The stars and forks shown are the repository's current totals, not changes during the selected year. Monthly activity and busiest month are clearly marked as a sample rather than a full-history count.

## Built with

HTML, CSS, vanilla JavaScript, and the GitHub REST API.

## License

MIT. See [LICENSE](LICENSE).
