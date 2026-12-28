require('dotenv').config();

const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  appName: process.env.APP_NAME || 'Gram Mitra Backend',
  apiVersion: process.env.API_VERSION || 'v1',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  database: {
    url: process.env.DATABASE_URL || '',
  },
  supabase: {
    url: process.env.SUPABASE_URL || '',
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY || '',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'gram_mitra_jwt_secret_key',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  dataGov: {
    apiKey: process.env.DATA_GOV_API_KEY || '',
    baseUrl: process.env.DATA_GOV_BASE_URL || 'https://api.data.gov.in/resource',
    resourceId: process.env.DATA_GOV_RESOURCE_ID || '388208c6-d82a-4190-90df-91aa2c326fec',
    cacheTtlMs: parseInt(process.env.DATA_GOV_CACHE_TTL_MS, 10) || 10 * 60 * 1000, // 10 minutes default
  },
  vapi: {
    publicKey: process.env.VAPI_PUBLIC_KEY || '',
    assistantId: process.env.VAPI_ASSISTANT_ID || '',
    serverSecret: process.env.VAPI_SERVER_SECRET || '',
  },
  huggingFace: {
    token: process.env.HF_TOKEN || '',
    schemesDatasetUrl:
      process.env.HF_SCHEMES_DATASET_URL ||
      'https://datasets-server.huggingface.co/rows?dataset=Sumna%2Findian-government-schemes-2025&config=default&split=train',
    cacheTtlMs: parseInt(process.env.HF_CACHE_TTL_MS, 10) || 10 * 60 * 1000,
  },
  trefle: {
    token: process.env.TREFLE_API_TOKEN || '',
    baseUrl: process.env.TREFLE_BASE_URL || 'https://trefle.io/api/v1',
    cacheTtlMs: parseInt(process.env.TREFLE_CACHE_TTL_MS, 10) || 5 * 60 * 1000,
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  },
};

module.exports = config;
