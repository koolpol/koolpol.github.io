require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: []
    }
  }
}));
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Small in-memory rate limit to protect your API quota during local use.
const requestLog = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip;
  const recent = (requestLog.get(key) || []).filter(t => now - t < 60_000);
  if (recent.length >= 15) return res.status(429).json({ error: 'Too many searches. Please wait a minute and try again.' });
  recent.push(now);
  requestLog.set(key, recent);
  next();
}

const TRUSTED_RETAILERS = [
  { pattern: /\bamazon\b/i, label: 'Major retailer', score: 82 },
  { pattern: /\bwalmart\b/i, label: 'Major retailer', score: 84 },
  { pattern: /\btarget\b/i, label: 'Major retailer', score: 84 },
  { pattern: /\bbest buy\b/i, label: 'Major retailer', score: 86 },
  { pattern: /\bapple\b/i, label: 'Brand store', score: 92 },
  { pattern: /\bcostco\b/i, label: 'Major retailer', score: 86 },
  { pattern: /\bb&h\b|bhphotovideo/i, label: 'Established specialist', score: 86 },
  { pattern: /\bnewegg\b/i, label: 'Established specialist', score: 80 },
  { pattern: /\bmicro center\b/i, label: 'Established specialist', score: 84 },
  { pattern: /\bstaples\b/i, label: 'Major retailer', score: 82 },
  { pattern: /\bhome depot\b/i, label: 'Major retailer', score: 84 },
  { pattern: /\blowe'?s\b/i, label: 'Major retailer', score: 84 },
  { pattern: /\bback market\b/i, label: 'Marketplace', score: 70 },
  { pattern: /\bebay\b/i, label: 'Marketplace', score: 62 }
];

// Refuse queries that would turn this general-purpose search tool into a finder for
// restricted or age-inappropriate goods/services.
const RESTRICTED_QUERY = /\b(gun|guns|firearm|firearms|ammunition|ammo|weapon|weapons|switchblade|taser|pepper spray|mace|explosive|explosives|grenade|poison|toxin|pesticide|cannabis|marijuana|weed|thc|cbd|drug|drugs|steroid|steroids|vape|vaping|cigarette|cigarettes|tobacco|nicotine|alcohol|beer|wine|vodka|whiskey|gambling|casino|sports betting|porn|pornography|sex toy|vibrator|dildo|adult toy)\b/i;

function text(value) { return value == null ? '' : String(value); }
function parsePrice(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = text(value).replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  return match ? Number(match[1]) : null;
}
function parseShipping(delivery) {
  const s = text(delivery).toLowerCase();
  if (!s) return null;
  if (/free shipping|free delivery/.test(s)) return 0;
  const m = s.replace(/,/g, '').match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  return m ? Number(m[1]) : null;
}
function safeUrl(value) {
  try {
    const u = new URL(value);
    return ['http:', 'https:'].includes(u.protocol) ? u.toString() : null;
  } catch { return null; }
}
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}
function retailerTrust(source, url) {
  const haystack = `${text(source)} ${hostOf(url)}`;
  const found = TRUSTED_RETAILERS.find(r => r.pattern.test(haystack));
  if (found) return { score: found.score, label: found.label };
  return { score: 46, label: 'Store not independently verified' };
}
function qualityScore(rating, reviews) {
  const r = Number(rating);
  const n = Number(reviews) || 0;
  if (!Number.isFinite(r) || r <= 0 || r > 5) return 42;
  const ratingPart = (r / 5) * 82;
  const reviewConfidence = Math.min(18, Math.log10(Math.max(1, n)) * 6);
  return Math.round(Math.min(100, ratingPart + reviewConfidence));
}
function normalizeItem(item, origin) {
  const link = safeUrl(item.product_link || item.link || item.url || item.product_url);
  if (!link) return null;
  const source = text(item.source || item.merchant || hostOf(link));
  const rating = Number(item.rating) || null;
  const reviews = Number(item.reviews || item.review_count) || 0;
  const price = item.extracted_price != null ? Number(item.extracted_price) : parsePrice(item.price);
  const shipping = parseShipping(item.delivery || item.shipping);
  const total = Number.isFinite(price) && shipping != null ? price + shipping : null;
  const trust = retailerTrust(source, link);
  const quality = qualityScore(rating, reviews);
  return {
    id: link,
    title: text(item.title || item.name || 'Untitled result'),
    source,
    domain: hostOf(link),
    url: link,
    image: safeUrl(item.thumbnail || item.image || item.image_url),
    price: Number.isFinite(price) ? price : null,
    shipping,
    total,
    priceText: text(item.price),
    rating,
    reviews,
    snippet: text(item.snippet || item.description || item.delivery || ''),
    trustScore: trust.score,
    trustLabel: trust.label,
    qualityScore: quality,
    origin
  };
}
function scoreResults(items) {
  const priced = items.map(x => x.total ?? x.price).filter(x => x != null);
  const min = priced.length ? Math.min(...priced) : 0;
  const max = priced.length ? Math.max(...priced) : 0;
  return items.map(item => {
    const comparablePrice = item.total ?? item.price;
    const priceScore = comparablePrice == null ? 45 : (max === min ? 100 : Math.round(100 - ((comparablePrice - min) / (max - min)) * 100));
    const overall = Math.round(priceScore * 0.38 + item.trustScore * 0.34 + item.qualityScore * 0.28);
    return { ...item, priceScore, overallScore: overall };
  });
}

async function searchSerpApi(q) {
  if (!process.env.SERPAPI_KEY) return [];
  const params = new URLSearchParams({ engine: 'google_shopping', q, api_key: process.env.SERPAPI_KEY, google_domain: 'google.com', gl: 'us', hl: 'en' });
  const response = await fetch(`https://serpapi.com/search.json?${params}`);
  if (!response.ok) throw new Error(`Shopping search returned ${response.status}`);
  const data = await response.json();
  return (data.shopping_results || []).map(item => normalizeItem(item, 'Shopping search')).filter(Boolean);
}
async function searchBrave(q) {
  if (!process.env.BRAVE_API_KEY) return [];
  const params = new URLSearchParams({ q: `${q} price buy online retailer`, count: '20', country: 'US', search_lang: 'en' });
  const response = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
    headers: { 'X-Subscription-Token': process.env.BRAVE_API_KEY, 'Accept': 'application/json' }
  });
  if (!response.ok) throw new Error(`Web search returned ${response.status}`);
  const data = await response.json();
  return (((data.web || {}).results) || []).map(item => normalizeItem({
    title: item.title,
    link: item.url,
    description: item.description,
    snippet: item.description
  }, 'Web search')).filter(Boolean);
}

app.get('/api/status', (_req, res) => {
  res.json({ ready: Boolean(process.env.SERPAPI_KEY || process.env.BRAVE_API_KEY), shopping: Boolean(process.env.SERPAPI_KEY), web: Boolean(process.env.BRAVE_API_KEY) });
});

app.post('/api/search', rateLimit, async (req, res) => {
  const q = text(req.body?.q).trim().replace(/\s+/g, ' ');
  if (q.length < 2) return res.status(400).json({ error: 'Type at least two characters to search.' });
  if (q.length > 140) return res.status(400).json({ error: 'Searches must be 140 characters or fewer.' });
  if (RESTRICTED_QUERY.test(q)) return res.status(400).json({ error: 'This search tool cannot search for that category of item or service.' });
  if (!process.env.SERPAPI_KEY && !process.env.BRAVE_API_KEY) {
    return res.status(503).json({ error: 'Search is not configured yet. Add a SerpApi key and/or Brave Search API key to your .env file, then restart the server.' });
  }

  const jobs = [];
  if (process.env.SERPAPI_KEY) jobs.push(searchSerpApi(q));
  if (process.env.BRAVE_API_KEY) jobs.push(searchBrave(q));
  const settled = await Promise.allSettled(jobs);
  const items = settled.filter(x => x.status === 'fulfilled').flatMap(x => x.value);
  const errors = settled.filter(x => x.status === 'rejected').map(x => x.reason.message);
  const unique = new Map();
  for (const item of items) {
    const key = item.url.toLowerCase().replace(/[?#].*$/, '');
    if (!unique.has(key) || (unique.get(key).price == null && item.price != null)) unique.set(key, item);
  }
  const results = scoreResults([...unique.values()]).sort((a, b) => b.overallScore - a.overallScore).slice(0, 40);
  res.json({
    query: q,
    results,
    providers: { shopping: Boolean(process.env.SERPAPI_KEY), web: Boolean(process.env.BRAVE_API_KEY) },
    warning: errors.length ? `Some sources could not be reached: ${errors.join('; ')}` : null,
    note: 'Results cover indexed pages and participating shopping listings, not every page on the internet. Scores are estimates based on visible price, retailer recognition, ratings, and review counts.'
  });
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`DealFinder is running at http://localhost:${PORT}`));
