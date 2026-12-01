const form = document.querySelector('#search-form');
const input = document.querySelector('#search-input');
const searchButton = document.querySelector('#search-button');
const connectionLabel = document.querySelector('#connection-label');
const statusPanel = document.querySelector('#status-panel');
const resultsList = document.querySelector('#results-list');
const resultsTitle = document.querySelector('#results-title');
const resultsSubtitle = document.querySelector('#results-subtitle');
const resultCount = document.querySelector('#result-count');
const controls = document.querySelector('#results-controls');
const maxPriceInput = document.querySelector('#max-price');
const resultsNote = document.querySelector('#results-note');
const template = document.querySelector('#result-template');

let allResults = [];
let activeSort = 'overall';

function money(value) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
}
function setLoading(isLoading) {
  searchButton.disabled = isLoading;
  searchButton.querySelector('span').textContent = isLoading ? 'Searching…' : 'Find deals';
  if (isLoading) {
    statusPanel.hidden = true;
    resultsList.innerHTML = '<div class="loading-row"></div><div class="loading-row"></div><div class="loading-row"></div>';
  }
}
function showStatus(title, message, isError = false) {
  statusPanel.hidden = false;
  statusPanel.className = `status-panel ${isError ? 'error-panel' : ''}`;
  statusPanel.innerHTML = `<h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p>`;
  resultsList.innerHTML = '';
  controls.hidden = true;
  resultCount.hidden = true;
  resultsNote.hidden = true;
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function qualityText(item) {
  if (item.rating) return `★ ${item.rating.toFixed(1)}${item.reviews ? ` · ${item.reviews.toLocaleString()} reviews` : ''}`;
  return 'No public rating found';
}
function trustText(item) {
  return `${item.trustLabel} · ${item.trustScore}/100`;
}
function sortResults(items) {
  const copy = [...items];
  if (activeSort === 'price') copy.sort((a, b) => (a.total ?? a.price ?? Infinity) - (b.total ?? b.price ?? Infinity));
  else if (activeSort === 'trust') copy.sort((a, b) => b.trustScore - a.trustScore);
  else if (activeSort === 'quality') copy.sort((a, b) => b.qualityScore - a.qualityScore);
  else copy.sort((a, b) => b.overallScore - a.overallScore);
  return copy;
}
function renderResults() {
  const max = Number(maxPriceInput.value);
  const filtered = allResults.filter(item => !maxPriceInput.value || item.price == null || item.price <= max);
  const ordered = sortResults(filtered);
  resultsList.innerHTML = '';
  if (!ordered.length) {
    showStatus('No matches under that price.', 'Try increasing the maximum price or clearing the filter.');
    return;
  }
  statusPanel.hidden = true;
  controls.hidden = false;
  resultCount.hidden = false;
  resultCount.textContent = `${ordered.length} result${ordered.length === 1 ? '' : 's'}`;
  for (const item of ordered) {
    const fragment = template.content.cloneNode(true);
    const card = fragment.querySelector('.deal-card');
    const img = fragment.querySelector('.product-image');
    const placeholder = fragment.querySelector('.image-placeholder');
    if (item.image) {
      img.src = item.image;
      img.alt = item.title;
      img.addEventListener('load', () => { img.classList.add('loaded'); placeholder.hidden = true; }, { once: true });
      img.addEventListener('error', () => { img.remove(); }, { once: true });
    }
    card.querySelector('.store-name').textContent = item.source || 'Online store';
    card.querySelector('.store-domain').textContent = item.domain || '';
    card.querySelector('.product-title').textContent = item.title;
    card.querySelector('.product-snippet').textContent = item.snippet || 'Open the retailer page to confirm product details and current availability.';
    card.querySelector('.trust-signal').textContent = trustText(item);
    card.querySelector('.quality-signal').textContent = qualityText(item);
    const price = card.querySelector('.product-price');
    if (item.price != null) price.textContent = money(item.price);
    else { price.textContent = 'Price not listed'; price.classList.add('unknown'); }
    const shipping = card.querySelector('.shipping-label');
    if (item.shipping === 0) shipping.textContent = 'Free shipping listed';
    else if (item.shipping != null) shipping.textContent = `+ ${money(item.shipping)} shipping`;
    else if (item.price != null) shipping.textContent = 'Shipping not confirmed';
    else shipping.textContent = 'Check retailer for price';
    card.querySelector('.score-number').textContent = item.overallScore;
    const link = card.querySelector('.deal-link');
    link.href = item.url;
    resultsList.appendChild(fragment);
  }
}
async function search(query) {
  const q = query.trim();
  if (!q) return;
  input.value = q;
  activeSort = 'overall';
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.sort === activeSort));
  maxPriceInput.value = '';
  setLoading(true);
  resultsTitle.textContent = `Searching for “${q}”`;
  resultsSubtitle.textContent = 'Checking product listings and retailer pages…';
  resultsNote.hidden = true;
  try {
    const response = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Search failed. Please try again.');
    allResults = data.results || [];
    if (!allResults.length) {
      showStatus('No results came back.', 'Try a more specific product name, model number, or a shorter search.');
      resultsTitle.textContent = 'No deals found';
      resultsSubtitle.textContent = `Search: ${q}`;
      return;
    }
    resultsTitle.textContent = `Deals for “${q}”`;
    resultsSubtitle.textContent = 'Sorted by the best overall estimate. Change the ranking to prioritize what matters to you.';
    renderResults();
    resultsNote.hidden = false;
    resultsNote.textContent = data.note + (data.warning ? ` ${data.warning}` : '');
  } catch (error) {
    allResults = [];
    showStatus('Search could not run.', error.message, true);
    resultsTitle.textContent = 'Search unavailable';
    resultsSubtitle.textContent = 'Check your API setup and try again.';
  } finally {
    setLoading(false);
  }
}

form.addEventListener('submit', event => { event.preventDefault(); search(input.value); });
document.querySelectorAll('.suggestion').forEach(button => button.addEventListener('click', () => search(button.dataset.query)));
document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
  activeSort = button.dataset.sort;
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab === button));
  if (allResults.length) renderResults();
}));
maxPriceInput.addEventListener('input', () => { if (allResults.length) renderResults(); });

fetch('/api/status').then(r => r.json()).then(status => {
  if (status.ready) {
    const providers = [status.shopping ? 'shopping listings' : null, status.web ? 'web search' : null].filter(Boolean).join(' + ');
    connectionLabel.textContent = `Connected · ${providers}`;
    document.querySelector('.live-dot').style.background = '#1a9b70';
    document.querySelector('.live-dot').style.boxShadow = '0 0 0 4px #e8f8f2';
  }
}).catch(() => { connectionLabel.textContent = 'Local search server'; });
