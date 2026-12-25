'use strict';

const API_ROOT = 'https://api.github.com/repos/';
const PER_PAGE = 100;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const form = document.querySelector('#repo-form');
const repoInput = document.querySelector('#repo-input');
const yearSelect = document.querySelector('#year-select');
const makeButton = document.querySelector('#make-card');
const statusMessage = document.querySelector('#status');
const result = document.querySelector('#result');
let currentStory = null;

function setStatus(message, state = '') {
  statusMessage.textContent = message;
  statusMessage.dataset.state = state;
}

function setLoading(loading) {
  makeButton.disabled = loading;
  makeButton.querySelector('span:first-child').textContent = loading ? 'Making your card…' : 'Make my Wrapped';
}

function parseRepository(value) {
  let candidate = value.trim();
  if (!candidate) throw new Error('Enter a GitHub repository URL or owner/repository.');
  if (/^https?:\/\//i.test(candidate)) {
    let url;
    try { url = new URL(candidate); } catch { throw new Error('That does not look like a valid GitHub URL.'); }
    if (url.hostname.toLowerCase() !== 'github.com') throw new Error('Use a github.com repository URL.');
    candidate = url.pathname.replace(/^\/+|\/+$/g, '');
  }
  candidate = candidate.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const parts = candidate.split('/');
  if (parts.length !== 2 || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(parts[0]) || !/^[A-Za-z0-9._-]+$/.test(parts[1]) || parts[1] === '.' || parts[1] === '..') {
    throw new Error('Enter a repository as owner/name, like vercel/next.js.');
  }
  return { owner: parts[0], name: parts[1], fullName: `${parts[0]}/${parts[1]}` };
}

async function getJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) {
    if (response.status === 404) throw new Error('Repository not found, or it is not public. Check the owner and repository name.');
    if (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0') {
      throw new Error('GitHub’s public API rate limit is temporarily reached. Try again later.');
    }
    let detail = '';
    try { detail = (await response.json()).message || ''; } catch { /* Keep the status-based message below. */ }
    throw new Error(detail ? `GitHub says: ${detail}` : `GitHub returned an error (${response.status}). Try again in a moment.`);
  }
  return response;
}

function lastPageFromLink(link) {
  if (!link) return 1;
  const last = link.split(',').map((part) => part.trim()).find((part) => /rel="last"/.test(part));
  if (!last) return 1;
  const match = last.match(/<([^>]+)>/);
  if (!match) return 1;
  const page = Number(new URL(match[1]).searchParams.get('page'));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

async function getYearCommits(repository, year) {
  const since = encodeURIComponent(`${year}-01-01T00:00:00Z`);
  const until = encodeURIComponent(`${year}-12-31T23:59:59Z`);
  const base = `${API_ROOT}${repository.fullName}/commits?since=${since}&until=${until}&per_page=${PER_PAGE}`;
  const firstResponse = await getJson(`${base}&page=1`);
  const firstPage = await firstResponse.json();
  const lastPage = lastPageFromLink(firstResponse.headers.get('link'));
  let sampled = firstPage;
  let total = firstPage.length;
  if (lastPage > 1) {
    const lastResponse = await getJson(`${base}&page=${lastPage}`);
    const finalPage = await lastResponse.json();
    total = ((lastPage - 1) * PER_PAGE) + finalPage.length;
    sampled = firstPage.concat(finalPage);
  }
  const unique = new Map(sampled.map((commit) => [commit.sha, commit]));
  return { total, sampled: Array.from(unique.values()) };
}

function abbreviate(value) {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);
}

function summarizeMonths(commits) {
  const counts = Array(12).fill(0);
  for (const commit of commits) {
    const date = commit.commit && commit.commit.author && commit.commit.author.date;
    if (!date) continue;
    const month = new Date(date).getUTCMonth();
    if (Number.isInteger(month) && month >= 0 && month < 12) counts[month] += 1;
  }
  const busiestIndex = counts.indexOf(Math.max(...counts));
  return { counts, busiest: counts[busiestIndex] ? MONTHS[busiestIndex] : '—' };
}

function renderChart(counts) {
  const chart = document.querySelector('#activity-chart');
  const max = Math.max(1, ...counts);
  chart.replaceChildren();
  counts.forEach((count, index) => {
    const bar = document.createElement('span');
    bar.className = `activity-bar${count > 0 && count === Math.max(...counts) ? ' is-busy' : ''}`;
    bar.style.height = `${Math.max(3, Math.round((count / max) * 55))}px`;
    bar.title = `${MONTHS[index]}: ${count} sampled commit${count === 1 ? '' : 's'}`;
    chart.append(bar);
  });
  chart.setAttribute('aria-label', `Sampled commits by month: ${counts.map((count, index) => `${MONTHS[index]} ${count}`).join(', ')}`);
}

function renderStory(repository, year, metadata, commitData) {
  const monthSummary = summarizeMonths(commitData.sampled);
  const language = metadata.language || 'Not specified';
  currentStory = { repository, year, metadata, commitData, monthSummary, language };
  document.querySelector('#result-title').textContent = `${repository.name}’s year in code`;
  document.querySelector('#result-year').textContent = year;
  document.querySelector('#card-year').textContent = year;
  document.querySelector('#card-repo').textContent = repository.fullName;
  document.querySelector('#repo-link').href = metadata.html_url;
  document.querySelector('#commit-count').textContent = abbreviate(commitData.total);
  document.querySelector('#busy-month').textContent = monthSummary.busiest;
  document.querySelector('#star-count').textContent = abbreviate(metadata.stargazers_count);
  document.querySelector('#fork-count').textContent = abbreviate(metadata.forks_count);
  document.querySelector('#language').textContent = language;
  document.querySelector('#card-description').textContent = metadata.description || 'A year of building, one commit at a time.';
  document.querySelector('#repo-avatar').textContent = repository.name.slice(0, 1).toUpperCase();
  renderChart(monthSummary.counts);
  result.hidden = false;
  history.replaceState(null, '', makeShareUrl(repository.fullName, year));
  result.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function makeShareUrl(repo, year) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('repo', repo);
  url.searchParams.set('year', year);
  return url.toString();
}

async function makeWrapped(value, selectedYear) {
  let repository;
  try { repository = parseRepository(value); }
  catch (error) { setStatus(error.message, 'error'); return; }
  const year = Number(selectedYear);
  if (!Number.isInteger(year) || year < 2008 || year > new Date().getUTCFullYear()) {
    setStatus('Choose a year from 2008 through the current year.', 'error');
    return;
  }

  setLoading(true);
  setStatus(`Finding ${year} in ${repository.fullName}…`);
  try {
    const [repoResponse, commitData] = await Promise.all([
      getJson(`${API_ROOT}${repository.fullName}`),
      getYearCommits(repository, year)
    ]);
    const metadata = await repoResponse.json();
    renderStory(repository, year, metadata, commitData);
    const sampledCount = new Set(commitData.sampled.map((commit) => commit.sha)).size;
    setStatus(`Your card is ready — ${abbreviate(commitData.total)} commits counted; up to ${sampledCount} sampled for the monthly rhythm.`, 'success');
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Something went wrong while loading this repository.', 'error');
  } finally {
    setLoading(false);
  }
}

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function downloadCard() {
  if (!currentStory) return;
  const { repository, year, metadata, commitData, monthSummary, language } = currentStory;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext('2d');
  if (!context) { setStatus('Could not create the image in this browser.', 'error'); return; }
  const background = context.createLinearGradient(0, 0, 1200, 630);
  background.addColorStop(0, '#171522');
  background.addColorStop(.58, '#211b32');
  background.addColorStop(1, '#161624');
  context.fillStyle = background;
  context.fillRect(0, 0, 1200, 630);
  const glow = context.createRadialGradient(1030, 70, 5, 1030, 70, 430);
  glow.addColorStop(0, 'rgba(177, 127, 245, .24)');
  glow.addColorStop(1, 'rgba(177, 127, 245, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, 1200, 630);
  context.strokeStyle = 'rgba(208, 187, 255, .24)';
  context.lineWidth = 2;
  roundedRect(context, 14, 14, 1172, 602, 25);
  context.stroke();

  context.fillStyle = '#d1c2f6';
  context.font = '500 16px "DM Mono", monospace';
  context.fillText('rw  REPO WRAPPED', 58, 65);
  context.textAlign = 'right';
  context.fillStyle = '#a8a2b8';
  context.fillText(String(year), 1140, 65);
  context.textAlign = 'left';
  context.fillStyle = '#a99ad1';
  context.font = '500 13px "DM Mono", monospace';
  context.fillText('THE YEAR IN', 58, 122);
  context.fillStyle = '#f2edff';
  context.font = '600 37px "Space Grotesk", sans-serif';
  const repoLabel = repository.fullName.length > 35 ? `${repository.fullName.slice(0, 32)}…` : repository.fullName;
  context.fillText(repoLabel, 58, 166);
  context.fillStyle = '#c5a8ff';
  context.font = '600 92px "Space Grotesk", sans-serif';
  context.fillText(abbreviate(commitData.total), 58, 284);
  context.fillStyle = '#c3bfd0';
  context.font = '500 20px "DM Mono", monospace';
  context.fillText('commits made it happen', 65, 320);

  const stats = [
    ['BUSIEST MONTH*', monthSummary.busiest],
    ['STARS', abbreviate(metadata.stargazers_count)],
    ['FORKS', abbreviate(metadata.forks_count)],
    ['TOP LANGUAGE', language.length > 18 ? `${language.slice(0, 16)}…` : language]
  ];
  stats.forEach(([label, value], index) => {
    const x = 58 + index * 278;
    context.fillStyle = 'rgba(255, 255, 255, .045)';
    roundedRect(context, x, 360, 260, 74, 12);
    context.fill();
    context.fillStyle = '#9290a3';
    context.font = '500 12px "DM Mono", monospace';
    context.fillText(label, x + 15, 386);
    context.fillStyle = '#f1ecff';
    context.font = '500 22px "Space Grotesk", sans-serif';
    context.fillText(String(value), x + 15, 418);
  });

  context.fillStyle = '#aca7b9';
  context.font = '500 11px "DM Mono", monospace';
  context.fillText('THE COMMIT RHYTHM  ·  MONTHLY SAMPLE', 58, 470);
  const max = Math.max(1, ...monthSummary.counts);
  monthSummary.counts.forEach((count, index) => {
    const x = 58 + index * 91;
    const height = Math.max(3, (count / max) * 67);
    context.fillStyle = count > 0 && count === max ? '#efa9d0' : '#a78bfa';
    context.globalAlpha = count ? .9 : .25;
    roundedRect(context, x, 557 - height, 47, height, 5);
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = '#777487';
    context.font = '500 10px "DM Mono", monospace';
    context.fillText(MONTHS[index].toUpperCase(), x + 6, 575);
  });
  context.strokeStyle = 'rgba(255, 255, 255, .1)';
  context.beginPath(); context.moveTo(58, 588); context.lineTo(1140, 588); context.stroke();
  context.fillStyle = '#8f8a9e';
  context.font = '400 12px "DM Mono", monospace';
  context.fillText('Busiest month and chart use up to 200 sampled commits.', 58, 606);
  context.textAlign = 'right';
  context.fillStyle = '#c5a8ff';
  context.fillText('github.com/' + repository.fullName, 1140, 606);
  context.textAlign = 'left';

  canvas.toBlob((blob) => {
    if (!blob) { setStatus('Could not export the image. Try another browser.', 'error'); return; }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${repository.owner}-${repository.name}-${year}-wrapped.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, 'image/png');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  makeWrapped(repoInput.value, yearSelect.value);
});

document.querySelectorAll('.example-chip').forEach((button) => {
  button.addEventListener('click', () => {
    repoInput.value = button.dataset.repo;
    form.requestSubmit();
  });
});

document.querySelector('#download-card').addEventListener('click', downloadCard);
document.querySelector('#copy-link').addEventListener('click', async () => {
  if (!currentStory) return;
  const link = makeShareUrl(currentStory.repository.fullName, currentStory.year);
  try {
    await navigator.clipboard.writeText(link);
    setStatus('Share link copied. Send it to your favorite builder.', 'success');
  } catch {
    setStatus('Clipboard access is unavailable here. The share URL is in your address bar.', 'error');
  }
});

const currentYear = new Date().getUTCFullYear();
for (let year = currentYear; year >= 2008; year -= 1) {
  const option = document.createElement('option');
  option.value = String(year);
  option.textContent = year;
  yearSelect.append(option);
}

const params = new URLSearchParams(window.location.search);
const sharedRepo = params.get('repo');
const sharedYear = Number(params.get('year'));
if (sharedRepo) {
  repoInput.value = sharedRepo;
  if (Number.isInteger(sharedYear) && sharedYear >= 2008 && sharedYear <= currentYear) yearSelect.value = String(sharedYear);
  makeWrapped(repoInput.value, yearSelect.value);
}
