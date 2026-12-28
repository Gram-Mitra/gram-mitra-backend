const { createClient } = require('@supabase/supabase-js');
const config = require('./index');
const logger = require('../utils/logger');

// Clean and sanitize inputs (strip accidental variable names, quotes, and whitespace)
const sanitizeEnv = (val) => {
  if (!val) return '';
  let str = String(val).trim();

  // If secret was entered as "VARIABLE_NAME=value" or "VARIABLE_NAME = value"
  if (str.includes('=')) {
    const eqIdx = str.indexOf('=');
    const prefix = str.substring(0, eqIdx).trim();
    if (/^[A-Z0-9_]+$/.test(prefix)) {
      str = str.substring(eqIdx + 1).trim();
    }
  }

  // Strip accidental enclosing quotes (e.g. "https://..." or 'https://...')
  while ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'")) || (str.startsWith('\\"') && str.endsWith('\\"'))) {
    if (str.startsWith('\\"') && str.endsWith('\\"')) {
      str = str.slice(2, -2).trim();
    } else {
      str = str.slice(1, -1).trim();
    }
  }
  return str;
};

let rawUrl = sanitizeEnv(config.supabase.url);
// Auto-prepend https:// if domain was provided without protocol (e.g. idawmapnmtapmkxotzlw.supabase.co)
if (rawUrl && !rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
  if (rawUrl.includes('.')) {
    rawUrl = `https://${rawUrl}`;
  }
}

// Validate URL format
let supabaseUrl = '';
try {
  if (rawUrl && rawUrl !== 'https://your-project-id.supabase.co') {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      supabaseUrl = rawUrl;
    }
  }
} catch {
  supabaseUrl = '';
}

const supabasePublishableKey = sanitizeEnv(config.supabase.publishableKey);

let supabase = null;

if (supabaseUrl && supabasePublishableKey && supabasePublishableKey !== 'your_supabase_publishable_key' && supabasePublishableKey !== 'your_supabase_anon_key') {
  try {
    supabase = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch (err) {
    logger.warn('Could not initialize Supabase client:', err.message);
    supabase = null;
  }
}

// isSupabaseConfigured is ONLY true if a client was successfully constructed
const isSupabaseConfigured = Boolean(supabase !== null);

/**
 * Creates a user-scoped Supabase client using an incoming Bearer JWT
 * Allows executing queries with the logged-in user's RLS context
 */
const createScopedClient = (accessToken) => {
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error('Supabase URL or Publishable Key is missing');
  }

  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
};

/**
 * Standard table names mapping for the Gram Mitra SQL schema
 */
const TABLES = {
  PROFILES: 'profiles',
  HOSPITALS: 'hospitals',
  HOSPITAL_SERVICES: 'hospital_services',
  VILLAGE_PROBLEMS: 'village_problems',
  PROBLEM_UPDATES: 'problem_updates',
  PRODUCTS: 'products',
  ORDERS: 'orders',
  NGOS: 'ngos',
  MYTHS: 'myths',
  FARMER_CROPS: 'farmer_crops',
  CROP_LIFECYCLE_TEMPLATES: 'crop_lifecycle_templates',
  CROP_DAILY_OBSERVATIONS: 'crop_daily_observations',
  CROP_AI_REPORTS: 'crop_ai_reports',
};

/**
 * Tests connection to Supabase database
 * Performs a lightweight query to verify connectivity
 */
const testConnection = async () => {
  if (!isSupabaseConfigured || !supabase) {
    const msg = 'Supabase credentials are not configured or using placeholders in .env';
    logger.warn(`[Supabase] ⚠️  ${msg}`);
    return {
      connected: false,
      configured: false,
      message: msg,
    };
  }

  try {
    // Attempt a lightweight select from the profiles or hospitals table
    const { error } = await supabase.from(TABLES.PROFILES).select('id').limit(1);

    if (error) {
      // If table doesn't exist yet, but connection reached Supabase (Postgres error code 42P01: relation does not exist)
      if (error.code === '42P01') {
        logger.info('[Supabase] ✅ Connected successfully! (Tables not yet created, run src/db/schema.sql in Supabase SQL editor)');
        return {
          connected: true,
          configured: true,
          tablesInitialized: false,
          message: 'Connected to Supabase. Schema tables need to be created.',
        };
      }

      logger.warn(`[Supabase] ⚠️ Connection test query returned: ${error.message} (code: ${error.code || 'UNKNOWN'})`);
      return {
        connected: false,
        configured: true,
        message: error.message,
        error,
      };
    }

    logger.info('[Supabase] ✅ Database connection verified successfully');
    return {
      connected: true,
      configured: true,
      tablesInitialized: true,
      message: 'Supabase database connected and operational.',
    };
  } catch (err) {
    logger.error(`[Supabase] ❌ Database connection error: ${err.message}`);
    return {
      connected: false,
      configured: true,
      message: err.message,
      error: err,
    };
  }
};

module.exports = {
  supabase,
  supabaseAdmin: supabase,
  supabaseAnon: supabase,
  createScopedClient,
  testConnection,
  isSupabaseConfigured,
  TABLES,
};
