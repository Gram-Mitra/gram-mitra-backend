const config = require('../config');
const { createScopedClient, TABLES } = require('../config/supabase');
const { BUCKET_NAME } = require('./plant_observation.service');
const plantLifecycleService = require('./plant_lifecycle.service');

const VALID_IMAGE_QUALITIES = ['good', 'fair', 'poor', 'insufficient'];
const VALID_CONFIDENCE = ['high', 'medium', 'low'];
const VALID_COMPARISONS = ['ON_TRACK', 'BEHIND_EXPECTED', 'AHEAD_OF_EXPECTED', 'UNCERTAIN'];

const validateAiReport = (raw) => {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Gemini response is not a JSON object');
  }

  const observedSymptoms = Array.isArray(raw.observed_symptoms)
    ? raw.observed_symptoms.map((s) => String(s))
    : [];
  const visibleFeatures =
    raw.visible_features && typeof raw.visible_features === 'object' ? raw.visible_features : {};
  const possibleHealthConcerns = Array.isArray(raw.possible_health_concerns)
    ? raw.possible_health_concerns.map((c) => String(c))
    : [];

  const imageQuality = VALID_IMAGE_QUALITIES.includes(String(raw.image_quality).toLowerCase())
    ? String(raw.image_quality).toLowerCase()
    : 'fair';

  const confidence = VALID_CONFIDENCE.includes(String(raw.confidence).toLowerCase())
    ? String(raw.confidence).toLowerCase()
    : 'low';

  const limitations =
    typeof raw.limitations === 'string' && raw.limitations.trim().length > 0
      ? raw.limitations.trim()
      : 'Visual assessment from a single photograph cannot confirm a specific disease or nutrient deficiency.';

  const additionalPhotoRequired =
    Boolean(raw.additional_photo_required) ||
    imageQuality === 'poor' ||
    imageQuality === 'insufficient';

  let lifecycleComparison = VALID_COMPARISONS.includes(String(raw.lifecycle_comparison).toUpperCase())
    ? String(raw.lifecycle_comparison).toUpperCase()
    : 'UNCERTAIN';

  if (additionalPhotoRequired) {
    lifecycleComparison = 'UNCERTAIN';
  }

  const recommendations = Array.isArray(raw.recommendations)
    ? raw.recommendations
        .filter((r) => r && typeof r === 'object')
        .map((r) => ({
          action: String(r.action || '').trim(),
          reason: String(r.reason || '').trim(),
          priority: String(r.priority || 'medium').toLowerCase(),
          when_to_perform: String(r.when_to_perform || 'Today').trim(),
          what_to_observe_next: String(r.what_to_observe_next || '').trim(),
        }))
        .filter((r) => r.action.length > 0)
    : [];

  return {
    observed_symptoms: observedSymptoms,
    visible_features: visibleFeatures,
    possible_health_concerns: additionalPhotoRequired
      ? []
      : possibleHealthConcerns,
    image_quality: imageQuality,
    confidence,
    limitations,
    additional_photo_required: additionalPhotoRequired,
    observed_growth_stage:
      typeof raw.observed_growth_stage === 'string' && raw.observed_growth_stage.trim().length > 0
        ? raw.observed_growth_stage.trim()
        : 'Uncertain',
    lifecycle_comparison: lifecycleComparison,
    comparison_reason:
      typeof raw.comparison_reason === 'string' && raw.comparison_reason.trim().length > 0
        ? raw.comparison_reason.trim()
        : 'Comparison is uncertain due to visual limitations.',
    recommendations,
    next_monitoring_activity:
      typeof raw.next_monitoring_activity === 'string' && raw.next_monitoring_activity.trim().length > 0
        ? raw.next_monitoring_activity.trim()
        : 'Capture a clear follow-up photograph in 2-3 days.',
  };
};

/**
 * Analyze a plant observation photograph using Gemini Vision.
 */
const analyzePlantObservation = async ({ userId, token, plantId, observationId }) => {
  const apiKey = config.gemini?.apiKey;
  if (!apiKey || apiKey === 'your_gemini_api_key') {
    const err = new Error('GEMINI_API_KEY is not configured in backend .env');
    err.statusCode = 500;
    throw err;
  }

  const client = createScopedClient(token);

  // 1. Verify plant ownership & retrieve crop info
  const { data: plant, error: plantErr } = await client
    .from(TABLES.FARMER_CROPS)
    .select('*')
    .eq('id', plantId)
    .eq('user_id', userId)
    .single();

  if (plantErr || !plant) {
    const err = new Error('Plant not found or access denied');
    err.statusCode = 404;
    throw err;
  }

  // 2. Retrieve observation photograph (by observationId or latest for this plant)
  let obsQuery = client
    .from(TABLES.CROP_DAILY_OBSERVATIONS)
    .select('*')
    .eq('plant_id', plantId)
    .eq('user_id', userId);

  if (observationId) {
    obsQuery = obsQuery.eq('id', observationId);
  } else {
    obsQuery = obsQuery.order('captured_at', { ascending: false }).limit(1);
  }

  const { data: obsRows, error: obsErr } = await obsQuery;
  const observation = Array.isArray(obsRows) ? obsRows[0] : obsRows;

  if (obsErr || !observation) {
    const err = new Error('No uploaded photograph found for this plant');
    err.statusCode = 404;
    throw err;
  }

  // 3. Download image bytes from Supabase Storage
  const { data: fileBlob, error: downloadErr } = await client.storage
    .from(BUCKET_NAME)
    .download(observation.image_path);

  if (downloadErr || !fileBlob) {
    const err = new Error(
      `Failed to retrieve photograph from storage: ${downloadErr?.message || 'Unknown error'}`
    );
    err.statusCode = 502;
    throw err;
  }

  const arrayBuffer = await fileBlob.arrayBuffer();
  const base64Image = Buffer.from(arrayBuffer).toString('base64');
  const mimeType = observation.image_path.endsWith('.png') ? 'image/png' : 'image/jpeg';

  // 3b. Retrieve expected lifecycle stage & previous AI reports
  const lifecycle = await plantLifecycleService.getPlantLifecycle(plant);
  const expectedStage = lifecycle.supported ? lifecycle.currentStage?.growth_stage : 'Not available';
  const expectedDev = lifecycle.supported ? lifecycle.currentStage?.expected_development : 'No template';
  const cropAgeDays = lifecycle.supported ? lifecycle.cropAgeDays : null;

  const { data: prevReports } = await client
    .from(TABLES.CROP_AI_REPORTS)
    .select('created_at, lifecycle_comparison, observed_symptoms')
    .eq('plant_id', plantId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(3);

  const prevSummary = Array.isArray(prevReports) && prevReports.length > 0
    ? prevReports.map((r) => `${r.created_at}: ${r.lifecycle_comparison}`).join('; ')
    : 'None';

  // 4. Call Gemini Vision API
  const model = config.gemini?.model || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const prompt = `You are an agricultural visual observation and lifecycle comparison assistant.
Analyze this photograph of a ${plant.crop_name} (${plant.scientific_name}, variety: ${plant.variety || 'General'}) plant.
Growing context:
- Sowing date: ${plant.sowing_date || 'Unknown'}, Crop age: ${cropAgeDays ?? 'Unknown'} days
- Expected lifecycle stage: ${expectedStage}
- Expected development: ${expectedDev}
- Growing method: ${plant.growing_method || 'container'}, Location: ${plant.location_type || 'outdoor'}
- Sunlight: ${plant.sunlight_exposure || 'Unknown'}, Watering: ${plant.watering_frequency || 'Unknown'}
- Previous reports: ${prevSummary}

STRICT RULES:
- Do NOT invent lifecycle stages, disease names, or chemical pesticide/fertilizer doses.
- Do NOT determine growth delay from leaf count alone; consider image quality and growing conditions.
- If image quality is poor/insufficient, set lifecycle_comparison to "UNCERTAIN" and additional_photo_required to true.

Return valid JSON with this exact schema:
{
  "observed_symptoms": ["string"],
  "visible_features": {
    "leaf_colour": "string",
    "yellowing": "string",
    "spots": "string",
    "insect_damage": "string",
    "wilting": "string",
    "fungal_like_symptoms": "string",
    "general_appearance": "string"
  },
  "possible_health_concerns": ["string"],
  "image_quality": "good | fair | poor | insufficient",
  "confidence": "high | medium | low",
  "limitations": "string",
  "additional_photo_required": true | false,
  "observed_growth_stage": "string",
  "lifecycle_comparison": "ON_TRACK | BEHIND_EXPECTED | AHEAD_OF_EXPECTED | UNCERTAIN",
  "comparison_reason": "string",
  "recommendations": [
    {
      "action": "string",
      "reason": "string",
      "priority": "high | medium | low",
      "when_to_perform": "string",
      "what_to_observe_next": "string"
    }
  ],
  "next_monitoring_activity": "string"
}`;

  const geminiRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: mimeType,
                data: base64Image,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
  });

  if (!geminiRes.ok) {
    let reason = geminiRes.statusText;
    try {
      const errBody = await geminiRes.json();
      reason = errBody.error?.message || reason;
    } catch {
      // ignore
    }
    const err = new Error(`Gemini Vision API error (${geminiRes.status}): ${reason}`);
    err.statusCode = 502;
    throw err;
  }

  const geminiData = await geminiRes.json();
  const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    const err = new Error('Gemini Vision returned an empty response');
    err.statusCode = 502;
    throw err;
  }

  let parsedJson;
  try {
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    parsedJson = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
  } catch (e) {
    console.error('[PlantAI] Failed to parse Gemini JSON:', rawText);
    const err = new Error('Gemini Vision returned invalid JSON');
    err.statusCode = 502;
    throw err;
  }

  const validated = validateAiReport(parsedJson);

  // 5. Save report to crop_ai_reports
  const { data: savedReport, error: saveErr } = await client
    .from(TABLES.CROP_AI_REPORTS)
    .insert({
      plant_id: plantId,
      observation_id: observation.id,
      user_id: userId,
      ...validated,
      expected_growth_stage: expectedStage,
      crop_age_days: cropAgeDays,
      model_used: model,
    })
    .select('*')
    .single();

  if (saveErr) {
    const err = new Error(`Failed to save AI report: ${saveErr.message}`);
    err.statusCode = 500;
    throw err;
  }

  return {
    ...savedReport,
    image_url: observation.image_url,
    crop_name: plant.crop_name,
  };
};

/**
 * Fetch chronological plant history (observations + AI reports + crop age per date).
 */
const getPlantHistory = async ({ userId, token, plantId }) => {
  const client = createScopedClient(token);

  const { data: plant, error: plantErr } = await client
    .from(TABLES.FARMER_CROPS)
    .select('*')
    .eq('id', plantId)
    .eq('user_id', userId)
    .single();

  if (plantErr || !plant) {
    const err = new Error('Plant not found or access denied');
    err.statusCode = 404;
    throw err;
  }

  const { data: observations } = await client
    .from(TABLES.CROP_DAILY_OBSERVATIONS)
    .select('*')
    .eq('plant_id', plantId)
    .eq('user_id', userId)
    .order('captured_at', { ascending: true });

  const { data: reports } = await client
    .from(TABLES.CROP_AI_REPORTS)
    .select('*')
    .eq('plant_id', plantId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  const reportByObsId = new Map();
  for (const r of reports || []) {
    if (r.observation_id && !reportByObsId.has(r.observation_id)) {
      reportByObsId.set(r.observation_id, r);
    }
  }

  const timeline = (observations || []).map((obs) => {
    const dateStr = String(obs.observation_date).split('T')[0];
    const refDate = new Date(`${dateStr}T00:00:00Z`);
    const cropAgeDays = plantLifecycleService.calculateCropAgeDays(plant.sowing_date, refDate);
    const report = reportByObsId.get(obs.id) || null;

    return {
      observation_id: obs.id,
      observation_date: dateStr,
      captured_at: obs.captured_at,
      crop_age_days: cropAgeDays,
      image_url: obs.image_url,
      image_path: obs.image_path,
      notes: obs.notes,
      ai_report: report,
    };
  });

  return {
    plant_id: plant.id,
    crop_name: plant.crop_name,
    scientific_name: plant.scientific_name,
    sowing_date: plant.sowing_date,
    total_observations: timeline.length,
    timeline,
  };
};

/**
 * Fetch a single AI report by ID for a plant owned by the authenticated user.
 */
const getPlantReportById = async ({ userId, token, plantId, reportId }) => {
  const client = createScopedClient(token);

  const { data: report, error } = await client
    .from(TABLES.CROP_AI_REPORTS)
    .select('*')
    .eq('id', reportId)
    .eq('plant_id', plantId)
    .eq('user_id', userId)
    .single();

  if (error || !report) {
    return null;
  }

  return report;
};

module.exports = {
  analyzePlantObservation,
  validateAiReport,
  getPlantHistory,
  getPlantReportById,
};
