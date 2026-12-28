const config = require('../config');
const { createScopedClient, TABLES } = require('../config/supabase');
const { BUCKET_NAME } = require('./plant_observation.service');

const VALID_IMAGE_QUALITIES = ['good', 'fair', 'poor', 'insufficient'];
const VALID_CONFIDENCE = ['high', 'medium', 'low'];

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

  // 4. Call Gemini Vision API
  const model = config.gemini?.model || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const prompt = `You are an agricultural visual observation assistant.
Analyze this photograph of a ${plant.crop_name} (${plant.scientific_name}) plant grown in a ${plant.growing_method || 'container'} (${plant.location_type || 'outdoor'}).

Inspect ONLY what is visually observable:
1. Leaf colour
2. Yellowing
3. Brown or dark spots
4. Visible holes or insect damage
5. Wilting
6. Visible fungal-like symptoms
7. General plant appearance
8. Image quality and whether the photograph is suitable for assessment

STRICT RULES:
- Do NOT invent disease names or claim a confirmed disease diagnosis.
- Do NOT recommend chemical pesticides.
- Clearly separate visible evidence (observed_symptoms, visible_features) from possible explanations (possible_health_concerns).
- If the image is blurry, dark, too far, or insufficient, set image_quality to "poor" or "insufficient" and additional_photo_required to true, and request a clearer photo instead of guessing.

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
  "additional_photo_required": true | false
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
    parsedJson = JSON.parse(rawText);
  } catch {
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

module.exports = {
  analyzePlantObservation,
  validateAiReport,
};
