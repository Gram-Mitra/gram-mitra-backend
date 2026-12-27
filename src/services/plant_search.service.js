const config = require('../config');
const logger = require('../utils/logger');

const searchCache = new Map();

/**
 * Search plant species using the Trefle Botanical API.
 * Supports common and scientific names, pagination, short caching, and rate-limit handling.
 */
const searchPlants = async ({ q, page = 1, limit = 15 } = {}) => {
  const query = typeof q === 'string' ? q.trim() : '';
  if (query.length < 2) {
    const err = new Error('Search query must be at least 2 characters long');
    err.statusCode = 400;
    throw err;
  }

  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 15, 1), 20);

  const token = config.trefle?.token;
  if (!token) {
    const err = new Error('Trefle API token (TREFLE_API_TOKEN) is not configured');
    err.statusCode = 500;
    throw err;
  }

  const cacheKey = `${query.toLowerCase()}:${parsedPage}:${parsedLimit}`;
  const cacheTtl = config.trefle?.cacheTtlMs || 5 * 60 * 1000;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < cacheTtl) {
    return { ...cached.data, cached: true };
  }

  const baseUrl = config.trefle?.baseUrl || 'https://trefle.io/api/v1';
  const url = new URL(`${baseUrl}/species/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('token', token);
  url.searchParams.set('page', String(parsedPage));

  let response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch (networkErr) {
    logger.error(`[PlantSearch] Trefle API network error: ${networkErr.message}`);
    const err = new Error(`Unable to reach Trefle botanical API: ${networkErr.message}`);
    err.statusCode = 502;
    throw err;
  }

  if (response.status === 429) {
    const err = new Error('Trefle API rate limit exceeded. Please try again shortly.');
    err.statusCode = 429;
    throw err;
  }

  if (!response.ok) {
    let reason = response.statusText || 'Unknown error';
    try {
      const body = await response.json();
      reason = body.error || body.message || reason;
    } catch {
      // Ignore JSON parse error
    }
    logger.error(`[PlantSearch] Trefle API error (${response.status}): ${reason}`);
    const err = new Error(`Trefle API error (${response.status}): ${reason}`);
    err.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
    throw err;
  }

  const raw = await response.json();
  const rows = Array.isArray(raw.data) ? raw.data : [];

  // Deduplicate by scientific_name / id
  const seen = new Set();
  const results = [];
  for (const item of rows) {
    const sciName = (item.scientific_name || '').trim();
    const dedupeKey = sciName ? sciName.toLowerCase() : String(item.id);
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({
      id: item.id,
      commonName: item.common_name || null,
      scientificName: sciName,
      slug: item.slug || null,
      family: item.family || null,
      familyCommonName: item.family_common_name || null,
      genus: item.genus || null,
      rank: item.rank || null,
      imageUrl: item.image_url || null,
      source: 'trefle',
    });

    if (results.length >= parsedLimit) break;
  }

  const payload = {
    query,
    page: parsedPage,
    count: results.length,
    total: raw.meta?.total ?? results.length,
    cached: false,
    results,
  };

  searchCache.set(cacheKey, { timestamp: Date.now(), data: payload });
  return payload;
};

module.exports = {
  searchPlants,
};
