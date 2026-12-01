# DealFinder

A small product-deal search website built with HTML, CSS, vanilla JavaScript, and a Node.js/Express backend.

## What it does

- Searches Google Shopping listings through SerpApi (structured product titles, stores, prices, ratings, review counts, and thumbnails).
- Optionally adds general web pages from the Brave Search API.
- Sorts results by best overall estimate, lowest listed price, retailer-trust signal, or rating/review signal.
- Includes a maximum-price filter.
- Keeps API keys on the server rather than exposing them in browser JavaScript.

**Important:** No search provider indexes every page or every live offer on the internet. Results are limited to the providers' indexes and listings. Prices, stock, shipping, condition, and seller identity can change; verify them on the retailer page before purchasing. A retailer-recognition score is not a guarantee about a particular marketplace seller.

## Requirements

- Node.js 18.17 or newer
- At least one API key:
  - **SerpApi** for structured Google Shopping offers: https://serpapi.com/shopping-results
  - **Brave Search API** for broader web-page results: https://brave.com/search/api/

SerpApi is recommended for actual price comparison. Brave is optional and broadens the set of retailer pages shown. Check each provider's current plans and usage limits before using it.

## Run locally

1. Open a terminal in this `dealfinder` folder.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`.
4. Add your API key(s) to `.env`. Keep `.env` private; do not upload it to GitHub or put keys in `public/app.js`.
5. Start the app:

   ```bash
   npm start
   ```

6. Open http://localhost:3000 in your browser.

## Ranking details

- **Best overall:** 38% price score + 34% retailer-recognition score + 28% rating/review score.
- **Lowest price:** sorts by listed price, adding shipping when the source gives an explicit amount. When shipping is unknown, it sorts using the listed item price and labels shipping as unconfirmed.
- **Most trusted:** uses a small list of recognizable retailers and otherwise labels a store as not independently verified.
- **Top rated:** combines the visible star rating with review-count confidence. Missing ratings are explicitly labeled.

These are transparent heuristics, not guarantees or independent audits. Read the seller, return policy, warranty, product condition, and final checkout price before purchasing.

## Safety and quota notes

The backend rejects several categories of restricted product/service searches. It also applies a simple per-IP request limit to reduce accidental API overuse. For a public deployment, add stronger rate limiting, request logging, abuse monitoring, and a server-side cache.
