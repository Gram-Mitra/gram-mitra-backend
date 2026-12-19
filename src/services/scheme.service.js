const config = require('../config');
const logger = require('../utils/logger');

// In-memory cache for Hugging Face API responses
const memoryCache = new Map();

/**
 * Partner NGOs supporting rural citizens with scheme applications
 */
const RURAL_NGOS = [
  {
    id: 'ngo-1',
    name: 'PRADAN (Professional Assistance for Development Action)',
    focus: 'Rural Livelihoods, Women SHGs, Sustainable Agriculture',
    states: ['Jharkhand', 'Bihar', 'Odisha', 'Madhya Pradesh', 'Rajasthan', 'West Bengal'],
    contactPhone: '+91-11-40560910',
    website: 'https://www.pradan.net',
    services: ['PM-KISAN & MGNREGA facilitation', 'Self-Help Group formation', 'Watershed management'],
  },
  {
    id: 'ngo-2',
    name: 'BAIF Development Research Foundation',
    focus: 'Livestock Development, Agro-forestry & Watershed Management',
    states: ['Maharashtra', 'Gujarat', 'Karnataka', 'Rajasthan', 'Uttar Pradesh', 'Bihar'],
    contactPhone: '+91-20-25231661',
    website: 'https://www.baif.org.in',
    services: ['Dairy & livestock breeding', 'PMFBY crop insurance awareness', 'Water conservation'],
  },
  {
    id: 'ngo-3',
    name: 'SankalpTaru Foundation',
    focus: 'Rural Agroforestry & Farmer Income Augmentation',
    states: ['Pan-India (21+ states)'],
    contactPhone: '+91-9811408444',
    website: 'https://sankalptaru.org',
    services: ['Fruit orchard plantation for small farmers', 'Soil health & water conservation'],
  },
  {
    id: 'ngo-4',
    name: 'Digital Empowerment Foundation (DEF)',
    focus: 'Rural Digital Literacy & Government Scheme Access',
    states: ['Pan-India (24+ states)'],
    contactPhone: '+91-11-42233100',
    website: 'https://www.defindia.org',
    services: ['CSC & e-Governance kiosk support', 'Aadhaar, PAN, & DBT enrollment assistance'],
  },
];

/**
 * Normalize a single Hugging Face dataset row into a clean scheme object
 */
const mapHfRowToScheme = (item) => {
  const row = item.row || item;
  const slug = row.slug || `scheme-${item.row_idx ?? 0}`;

  return {
    id: slug,
    slug,
    name: (row.name || '').trim(),
    summary: (row.description || '').trim(),
    description: (row.description || '').trim(),
    ministry: row.ministry || null,
    department: row.department || null,
    state: row.state || 'All India',
    category: row.category || 'General',
    sector: row.category || 'General',
    beneficiaryType: row.beneficiary_type || null,
    benefits: row.benefits || '',
    eligibility: row.eligibility_text || '',
    applicationProcess: row.application_process || '',
    documentsRequired: row.documents_required || '',
    applyUrl: row.apply_url || null,
    officialPortal: row.official_url || row.apply_url || null,
    eligibilityCriteria: {
      ageMin: row.eligibility_age_min ?? null,
      ageMax: row.eligibility_age_max ?? null,
      gender: row.eligibility_gender || 'all',
      caste: row.eligibility_caste || null,
      incomeMax: row.eligibility_income_max ?? null,
      residence: row.eligibility_residence || 'both',
      state: row.eligibility_state || null,
      disability: Boolean(row.eligibility_disability),
      bpl: Boolean(row.eligibility_bpl),
    },
    scrapedAt: row.scraped_at || null,
  };
};

/**
 * Fetch government & farmer schemes from Hugging Face Datasets Server API.
 * Never falls back to hardcoded data; throws a descriptive error if the API fails.
 */
const fetchGovSchemesData = async (query = {}) => {
  const {
    limit = 100,
    offset = 0,
    state,
    category,
    sector,
    search,
    refresh = false,
  } = query;

  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 100);
  const parsedOffset = Math.max(parseInt(offset, 10) || 0, 0);

  const hfToken = config.huggingFace?.token;
  if (!hfToken) {
    const err = new Error('Hugging Face API token (HF_TOKEN) is not configured in backend .env');
    err.statusCode = 500;
    throw err;
  }

  const baseUrl = config.huggingFace?.schemesDatasetUrl;
  if (!baseUrl) {
    const err = new Error('Hugging Face dataset URL (HF_SCHEMES_DATASET_URL) is not configured');
    err.statusCode = 500;
    throw err;
  }

  const cacheKey = `hf_schemes:${parsedOffset}:${parsedLimit}`;
  const cacheTtl = config.huggingFace?.cacheTtlMs || 10 * 60 * 1000;
  const cached = memoryCache.get(cacheKey);

  let rawData;
  if (!refresh && cached && Date.now() - cached.timestamp < cacheTtl) {
    rawData = cached.data;
  } else {
    const separator = baseUrl.includes('?') ? '&' : '?';
    const url = `${baseUrl}${separator}offset=${parsedOffset}&length=${parsedLimit}`;

    let response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          Accept: 'application/json',
        },
      });
    } catch (networkErr) {
      logger.error(`[Schemes] Hugging Face API network error: ${networkErr.message}`);
      const err = new Error(`Unable to reach Hugging Face Datasets API: ${networkErr.message}`);
      err.statusCode = 502;
      throw err;
    }

    if (!response.ok) {
      let reason = response.statusText || 'Unknown error';
      try {
        const errorBody = await response.json();
        reason = errorBody.error || errorBody.message || reason;
      } catch {
        // Ignore JSON parse failure on error body
      }
      logger.error(`[Schemes] Hugging Face API error (${response.status}): ${reason}`);
      const err = new Error(`Hugging Face Datasets API error (${response.status}): ${reason}`);
      err.statusCode = response.status >= 400 && response.status < 600 ? response.status : 502;
      throw err;
    }

    try {
      rawData = await response.json();
    } catch (parseErr) {
      logger.error(`[Schemes] Failed to parse Hugging Face API response: ${parseErr.message}`);
      const err = new Error(`Invalid JSON response from Hugging Face Datasets API: ${parseErr.message}`);
      err.statusCode = 502;
      throw err;
    }

    if (!rawData || !Array.isArray(rawData.rows)) {
      const err = new Error('Unexpected response format from Hugging Face Datasets API: missing rows array');
      err.statusCode = 502;
      throw err;
    }

    memoryCache.set(cacheKey, {
      timestamp: Date.now(),
      data: rawData,
    });
  }

  let records = rawData.rows.map(mapHfRowToScheme);

  if (state) {
    const stateLower = state.trim().toLowerCase();
    records = records.filter(
      (r) =>
        (r.state && r.state.toLowerCase().includes(stateLower)) ||
        (r.eligibilityCriteria?.state && r.eligibilityCriteria.state.toLowerCase().includes(stateLower))
    );
  }

  const categoryFilter = category || sector;
  if (categoryFilter) {
    const catLower = categoryFilter.trim().toLowerCase();
    records = records.filter(
      (r) => r.category && r.category.toLowerCase().includes(catLower)
    );
  }

  if (search) {
    const searchLower = search.trim().toLowerCase();
    records = records.filter(
      (r) =>
        (r.name && r.name.toLowerCase().includes(searchLower)) ||
        (r.description && r.description.toLowerCase().includes(searchLower)) ||
        (r.category && r.category.toLowerCase().includes(searchLower)) ||
        (r.benefits && r.benefits.toLowerCase().includes(searchLower)) ||
        (r.state && r.state.toLowerCase().includes(searchLower))
    );
  }

  const statesSet = new Set(records.map((r) => r.state).filter(Boolean));
  const categoriesSet = new Set(records.map((r) => r.category).filter(Boolean));

  return {
    metadata: {
      source: 'Hugging Face Datasets Server (Sumna/indian-government-schemes-2025)',
      totalDatasetRows: rawData.num_rows_total ?? records.length,
      offset: parsedOffset,
      limit: parsedLimit,
      returnedCount: records.length,
      cached: Boolean(!refresh && cached && Date.now() - cached.timestamp < cacheTtl),
    },
    summary: {
      totalSchemes: records.length,
      uniqueStates: statesSet.size,
      uniqueCategories: categoriesSet.size,
    },
    records,
  };
};

/**
 * Get Schemes Catalog from Hugging Face Datasets Server
 */
const getRuralSchemesCatalog = async (query = {}) => {
  const data = await fetchGovSchemesData(query);
  return data.records;
};

/**
 * Get Scheme by ID / slug from Hugging Face Datasets Server
 */
const getSchemeById = async (id) => {
  if (!id) return null;
  const normalizedId = id.trim().toLowerCase();

  const data = await fetchGovSchemesData({ limit: 100, offset: 0 });
  const found = data.records.find(
    (s) =>
      (s.id && s.id.toLowerCase() === normalizedId) ||
      (s.slug && s.slug.toLowerCase() === normalizedId) ||
      (s.name && s.name.toLowerCase() === normalizedId)
  );

  return found || null;
};

/**
 * Get NGOs list
 */
const getNgos = () => {
  return RURAL_NGOS;
};

/**
 * Clear the in-memory cache
 */
const clearCache = () => {
  memoryCache.clear();
};

module.exports = {
  fetchGovSchemesData,
  getRuralSchemesCatalog,
  getSchemeById,
  getNgos,
  clearCache,
  RURAL_NGOS,
};
