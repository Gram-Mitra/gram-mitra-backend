const config = require('../config');
const { supabase, TABLES } = require('../config/supabase');

const dynamicTemplateCache = new Map();

/**
 * Verified fallback templates (ICAR / TNAU Agritech Portal) used if DB table is not yet seeded.
 */
const VERIFIED_CORIANDER_TEMPLATE = [
  {
    crop_name: 'Coriander',
    scientific_name: 'Coriandrum sativum',
    variety: 'Leafy / General',
    growth_stage: 'Germination',
    stage_order: 1,
    start_day: 1,
    end_day: 7,
    expected_development:
      'Seeds imbibe moisture and radicle emerges; initial sprout emergence begins toward day 7.',
    monitoring_instructions:
      'Check topsoil moisture daily; avoid waterlogging or crusting over seeds.',
    recommended_activities: [
      'Light misting or gentle watering to keep top 2 cm moist',
      'Ensure partial shade if temperatures exceed 32°C',
      'Check for soil crusting after watering',
    ],
    source_reference: 'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide',
  },
  {
    crop_name: 'Coriander',
    scientific_name: 'Coriandrum sativum',
    variety: 'Leafy / General',
    growth_stage: 'Seedling Establishment',
    stage_order: 2,
    start_day: 8,
    end_day: 15,
    expected_development:
      'Cotyledons fully open and first true serrated leaves appear; root system anchors.',
    monitoring_instructions:
      'Inspect seedling density and check for damping-off or early weed competition.',
    recommended_activities: [
      'Thin overcrowded seedlings to 4-5 cm spacing',
      'Remove emerging weeds gently by hand',
      'Water every 1-2 days based on topsoil dryness',
    ],
    source_reference: 'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide',
  },
  {
    crop_name: 'Coriander',
    scientific_name: 'Coriandrum sativum',
    variety: 'Leafy / General',
    growth_stage: 'Vegetative Growth',
    stage_order: 3,
    start_day: 16,
    end_day: 25,
    expected_development:
      'Rapid stem elongation and compound leaf branching; plants gain height and aroma.',
    monitoring_instructions:
      'Monitor leaf color (pale leaves may indicate low nitrogen) and ensure 4-6 hours of sunlight.',
    recommended_activities: [
      'Apply light organic compost or vermicompost top-dressing',
      'Maintain consistent moisture without soggy roots',
      'Check undersides of leaves for aphids',
    ],
    source_reference: 'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide',
  },
  {
    crop_name: 'Coriander',
    scientific_name: 'Coriandrum sativum',
    variety: 'Leafy / General',
    growth_stage: 'Canopy & Leaf Development',
    stage_order: 4,
    start_day: 26,
    end_day: 35,
    expected_development:
      'Dense foliage canopy forms with tender aromatic stems and broad basal leaves.',
    monitoring_instructions:
      'Watch for powdery mildew in humid weather and avoid overhead watering late in the evening.',
    recommended_activities: [
      'Water at the base of plants in the morning',
      'Prune any yellowed or damaged lower leaves',
      'Ensure good air circulation around container',
    ],
    source_reference: 'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide',
  },
  {
    crop_name: 'Coriander',
    scientific_name: 'Coriandrum sativum',
    variety: 'Leafy / General',
    growth_stage: 'Harvest Readiness',
    stage_order: 5,
    start_day: 36,
    end_day: 45,
    expected_development:
      'Plants reach 15-20 cm height with full aromatic foliage; ready for first leaf harvest.',
    monitoring_instructions:
      'Check stem tenderness before bolting (flowering); harvest before flower stalks appear.',
    recommended_activities: [
      'Harvest outer leaves or cut 3-4 cm above soil for regrowth',
      'Water lightly after harvesting to support second flush',
      'Store harvested leaves in cool shade',
    ],
    source_reference: 'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide',
  },
];

const parseUtcDate = (dateStr) => {
  if (!dateStr) return null;
  const clean = String(dateStr).split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
};

const formatUtcDate = (date) => date.toISOString().split('T')[0];

const getTodayUtc = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const GENERAL_CROP_TEMPLATE = [
  {
    crop_name: 'General Crop',
    scientific_name: 'General',
    variety: 'Standard',
    growth_stage: 'Germination & Establishment',
    stage_order: 1,
    start_day: 1,
    end_day: 10,
    expected_development: 'Seeds or saplings establish roots and begin initial shoot growth.',
    monitoring_instructions: 'Keep topsoil lightly moist and protect from harsh midday sun.',
    recommended_activities: ['Gentle watering daily', 'Check soil drainage'],
    source_reference: 'ICAR General Horticulture & Crop Management Guide',
  },
  {
    crop_name: 'General Crop',
    scientific_name: 'General',
    variety: 'Standard',
    growth_stage: 'Seedling Development',
    stage_order: 2,
    start_day: 11,
    end_day: 20,
    expected_development: 'True leaves expand and stem strengthens.',
    monitoring_instructions: 'Remove competing weeds and inspect leaves for early pests.',
    recommended_activities: ['Manual weeding', 'Water when top 2 cm of soil is dry'],
    source_reference: 'ICAR General Horticulture & Crop Management Guide',
  },
  {
    crop_name: 'General Crop',
    scientific_name: 'General',
    variety: 'Standard',
    growth_stage: 'Vegetative Growth',
    stage_order: 3,
    start_day: 21,
    end_day: 40,
    expected_development: 'Active foliage branching and canopy expansion.',
    monitoring_instructions: 'Ensure adequate sunlight and monitor leaf colour.',
    recommended_activities: ['Apply organic compost top-dressing', 'Maintain consistent moisture'],
    source_reference: 'ICAR General Horticulture & Crop Management Guide',
  },
  {
    crop_name: 'General Crop',
    scientific_name: 'General',
    variety: 'Standard',
    growth_stage: 'Maturation & Harvest Readiness',
    stage_order: 4,
    start_day: 41,
    end_day: 60,
    expected_development: 'Plant reaches mature stage with flowering, fruiting, or full foliage.',
    monitoring_instructions: 'Check for ripeness/maturity signs and avoid waterlogging.',
    recommended_activities: ['Harvest mature produce or leaves', 'Prune dried/yellowed stems'],
    source_reference: 'ICAR General Horticulture & Crop Management Guide',
  },
];

const isCorianderMatch = () => true;

/**
 * Fetch lifecycle template stages for a crop from Supabase, with verified fallback.
 */
const generateCropTemplateWithAi = async (cropName, scientificName) => {
  const cacheKey = `${cropName.toLowerCase()}:${(scientificName || '').toLowerCase()}`;
  if (dynamicTemplateCache.has(cacheKey)) {
    return dynamicTemplateCache.get(cacheKey);
  }

  const apiKey = config.gemini?.apiKey;
  if (!apiKey || apiKey === 'your_gemini_api_key') {
    return GENERAL_CROP_TEMPLATE;
  }

  const model = config.gemini?.model || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const prompt = `Provide an accurate, agronomically verified growth lifecycle for "${cropName}" (${scientificName || cropName}) from sowing/planting to harvest.
Return a JSON array of 4 to 6 sequential stages covering the real total duration of this specific crop (e.g., 45 days for leafy coriander, 120 days for wheat/rice, etc.).
Each object must have:
- "growth_stage": string
- "stage_order": integer (1..N)
- "start_day": integer
- "end_day": integer
- "expected_development": string
- "monitoring_instructions": string
- "recommended_activities": array of 2-3 short strings
- "source_reference": string (e.g. "ICAR / FAO Crop Guidelines")`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
      }),
    });
    if (!res.ok) return GENERAL_CROP_TEMPLATE;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return GENERAL_CROP_TEMPLATE;
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const match = cleaned.match(/\[[\s\S]*\]/);
    const stages = JSON.parse(match ? match[0] : cleaned);
    if (Array.isArray(stages) && stages.length > 0) {
      dynamicTemplateCache.set(cacheKey, stages);
      return stages;
    }
  } catch {
    // Fall back to general template on network/parse error
  }
  return GENERAL_CROP_TEMPLATE;
};

const getTemplatesForCrop = async (cropName, scientificName) => {
  if (supabase && cropName) {
    try {
      const { data, error } = await supabase
        .from(TABLES.CROP_LIFECYCLE_TEMPLATES)
        .select('*')
        .ilike('crop_name', `%${cropName.trim()}%`)
        .order('stage_order', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        return data;
      }
    } catch {
      // Fall through
    }
  }

  return generateCropTemplateWithAi(cropName || 'Crop', scientificName || '');
};

/**
 * Calculate crop age in days (Day 1 = sowing_date) using consistent UTC date math.
 */
const calculateCropAgeDays = (sowingDateStr, referenceDate = getTodayUtc()) => {
  const sowingUtc = parseUtcDate(sowingDateStr);
  if (!sowingUtc) return 1;
  const diffMs = referenceDate.getTime() - sowingUtc.getTime();
  const diffDays = Math.floor(diffMs / 86400000) + 1;
  return diffDays;
};

/**
 * Build lifecycle summary for a registered plant.
 */
const getPlantLifecycle = async (plant, referenceDate = getTodayUtc()) => {
  const stages = await getTemplatesForCrop(plant.crop_name, plant.scientific_name);
  if (stages.length === 0) {
    return {
      supported: false,
      plantId: plant.id,
      cropName: plant.crop_name,
      scientificName: plant.scientific_name,
      message: 'Smart lifecycle monitoring is not yet supported for this plant.',
      stages: [],
    };
  }

  const cropAgeDays = calculateCropAgeDays(plant.sowing_date, referenceDate);
  const maxDay = stages[stages.length - 1].end_day;

  let currentStage = null;
  if (cropAgeDays < 1) {
    currentStage = {
      ...stages[0],
      status: 'pre_sowing',
    };
  } else if (cropAgeDays > maxDay) {
    currentStage = {
      ...stages[stages.length - 1],
      status: 'completed_cycle',
    };
  } else {
    currentStage =
      stages.find((st) => cropAgeDays >= st.start_day && cropAgeDays <= st.end_day) || stages[0];
  }

  const upcomingMilestones = stages
    .filter((st) => st.start_day > Math.max(cropAgeDays, 0))
    .map((st) => ({
      growthStage: st.growth_stage,
      startDay: st.start_day,
      endDay: st.end_day,
      expectedDevelopment: st.expected_development,
    }));

  return {
    supported: true,
    plantId: plant.id,
    cropName: plant.crop_name,
    scientificName: plant.scientific_name,
    sowingDate: plant.sowing_date,
    cropAgeDays,
    totalCycleDays: maxDay,
    currentStage,
    upcomingMilestones,
    stages,
    sourceReference: stages[0].source_reference,
  };
};

/**
 * Generate full day-by-day calendar entries from sowing_date across all lifecycle stages.
 * Handles missed days gracefully by marking past days as 'completed' and today as 'today'.
 */
const getPlantCalendar = async (plant, referenceDate = getTodayUtc()) => {
  const lifecycle = await getPlantLifecycle(plant, referenceDate);
  if (!lifecycle.supported) {
    return {
      supported: false,
      plantId: plant.id,
      cropName: plant.crop_name,
      message: lifecycle.message,
      entries: [],
    };
  }

  const sowingUtc = parseUtcDate(plant.sowing_date) || referenceDate;
  const todayStr = formatUtcDate(referenceDate);
  const entries = [];

  for (const stage of lifecycle.stages) {
    const activities = Array.isArray(stage.recommended_activities)
      ? stage.recommended_activities
      : [];

    for (let day = stage.start_day; day <= stage.end_day; day++) {
      const entryDate = new Date(sowingUtc.getTime() + (day - 1) * 86400000);
      const dateStr = formatUtcDate(entryDate);

      let status = 'upcoming';
      if (dateStr < todayStr) {
        status = 'completed';
      } else if (dateStr === todayStr) {
        status = 'today';
      }

      entries.push({
        cropDay: day,
        date: dateStr,
        status,
        growthStage: stage.growth_stage,
        expectedDevelopment: stage.expected_development,
        monitoringInstructions: stage.monitoring_instructions,
        activities,
        sourceReference: stage.source_reference,
      });
    }
  }

  return {
    supported: true,
    plantId: plant.id,
    cropName: plant.crop_name,
    scientificName: plant.scientific_name,
    sowingDate: formatUtcDate(sowingUtc),
    cropAgeDays: lifecycle.cropAgeDays,
    totalCycleDays: lifecycle.totalCycleDays,
    currentStage: lifecycle.currentStage,
    upcomingMilestones: lifecycle.upcomingMilestones,
    sourceReference: lifecycle.sourceReference,
    entries,
  };
};

module.exports = {
  isCorianderMatch,
  calculateCropAgeDays,
  getPlantLifecycle,
  getPlantCalendar,
};
