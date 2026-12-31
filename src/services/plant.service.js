const { createScopedClient, TABLES } = require('../config/supabase');
const plantLifecycleService = require('./plant_lifecycle.service');

const VALID_GROWING_METHODS = ['Pot', 'Grow Bag', 'Container'];
const VALID_LOCATION_TYPES = ['Indoor', 'Balcony', 'Outdoor'];

/**
 * Register a new plant for the authenticated farmer in farmer_crops.
 */
const registerPlant = async (userId, token, payload) => {
  const {
    crop_name,
    scientific_name,
    botanical_source = 'trefle',
    botanical_external_id,
    variety,
    sowing_date,
    growing_method,
    location_type,
    sunlight_exposure,
    watering_frequency,
    notes,
  } = payload;

  if (!crop_name || !String(crop_name).trim()) {
    const err = new Error('crop_name is required');
    err.statusCode = 400;
    throw err;
  }

  if (!scientific_name || !String(scientific_name).trim()) {
    const err = new Error('scientific_name is required');
    err.statusCode = 400;
    throw err;
  }

  if (growing_method && !VALID_GROWING_METHODS.includes(growing_method)) {
    const err = new Error(`growing_method must be one of: ${VALID_GROWING_METHODS.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  if (location_type && !VALID_LOCATION_TYPES.includes(location_type)) {
    const err = new Error(`location_type must be one of: ${VALID_LOCATION_TYPES.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  const client = createScopedClient(token);
  const insertData = {
    user_id: userId,
    crop_name: String(crop_name).trim(),
    scientific_name: String(scientific_name).trim(),
    botanical_source: String(botanical_source || 'trefle').trim(),
    botanical_external_id: botanical_external_id != null ? String(botanical_external_id) : null,
    variety: variety ? String(variety).trim() : null,
    sowing_date: sowing_date || null,
    growing_method: growing_method || 'Pot',
    location_type: location_type || 'Outdoor',
    sunlight_exposure: sunlight_exposure ? String(sunlight_exposure).trim() : null,
    watering_frequency: watering_frequency ? String(watering_frequency).trim() : null,
    notes: notes ? String(notes).trim() : null,
  };

  const { data, error } = await client
    .from(TABLES.FARMER_CROPS)
    .insert(insertData)
    .select('*')
    .single();

  if (error) {
    const err = new Error(`Failed to register plant: ${error.message}`);
    err.statusCode = 500;
    throw err;
  }

  const supported = plantLifecycleService.isCorianderMatch(data.crop_name, data.scientific_name);

  return {
    ...data,
    lifecycle_supported: supported,
    lifecycle_notice: supported
      ? 'Smart lifecycle calendar generated for this crop.'
      : 'Smart lifecycle monitoring is not yet supported for this plant. Botanical identity saved.',
  };
};

/**
 * Get all registered plants for the authenticated farmer.
 */
const getFarmerPlants = async (userId, token) => {
  const client = createScopedClient(token);
  const { data, error } = await client
    .from(TABLES.FARMER_CROPS)
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    const err = new Error(`Failed to fetch registered plants: ${error.message}`);
    err.statusCode = 500;
    throw err;
  }

  return (data || []).map((row) => ({
    ...row,
    lifecycle_supported: plantLifecycleService.isCorianderMatch(row.crop_name, row.scientific_name),
  }));
};

/**
 * Get a single registered plant by ID for the authenticated farmer.
 */
const getPlantById = async (userId, token, plantId) => {
  const client = createScopedClient(token);
  const { data, error } = await client
    .from(TABLES.FARMER_CROPS)
    .select('*')
    .eq('id', plantId)
    .eq('user_id', userId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') return null;
    const err = new Error(`Failed to fetch plant: ${error.message}`);
    err.statusCode = 500;
    throw err;
  }

  return {
    ...data,
    lifecycle_supported: plantLifecycleService.isCorianderMatch(data.crop_name, data.scientific_name),
  };
};

/**
 * Delete a registered plant owned by the authenticated farmer.
 */
const deletePlant = async (userId, token, plantId) => {
  const client = createScopedClient(token);
  const { data, error } = await client
    .from(TABLES.FARMER_CROPS)
    .delete()
    .eq('id', plantId)
    .eq('user_id', userId)
    .select('id')
    .single();

  if (error) {
    if (error.code === 'PGRST116') return false;
    const err = new Error(`Failed to remove plant: ${error.message}`);
    err.statusCode = 500;
    throw err;
  }

  return Boolean(data);
};

module.exports = {
  registerPlant,
  getFarmerPlants,
  getPlantById,
  deletePlant,
};
