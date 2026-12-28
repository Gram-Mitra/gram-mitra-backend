const crypto = require('crypto');
const { createScopedClient, TABLES } = require('../config/supabase');

const BUCKET_NAME = 'plant-observations';

/**
 * Upload a daily plant observation photo to Supabase Storage and record metadata in crop_daily_observations.
 * Path format: {user_id}/{plant_id}/{date}/{image_id}.jpg
 */
const createObservation = async ({
  userId,
  token,
  plantId,
  fileBuffer,
  mimeType = 'image/jpeg',
  observationDate,
  notes,
}) => {
  if (!fileBuffer || !Buffer.isBuffer(fileBuffer)) {
    const err = new Error('Photograph file is required');
    err.statusCode = 400;
    throw err;
  }

  const client = createScopedClient(token);

  // Verify plant ownership
  const { data: plant, error: plantError } = await client
    .from(TABLES.FARMER_CROPS)
    .select('id, user_id')
    .eq('id', plantId)
    .eq('user_id', userId)
    .single();

  if (plantError || !plant) {
    const err = new Error('Plant not found or access denied');
    err.statusCode = 404;
    throw err;
  }

  const dateStr = (observationDate || new Date().toISOString().split('T')[0]).split('T')[0];
  const imageId = crypto.randomUUID();
  const ext = mimeType === 'image/png' ? 'png' : 'jpg';
  const storagePath = `${userId}/${plantId}/${dateStr}/${imageId}.${ext}`;

  const { error: uploadError } = await client.storage
    .from(BUCKET_NAME)
    .upload(storagePath, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    const err = new Error(`Failed to upload photograph: ${uploadError.message}`);
    err.statusCode = 502;
    throw err;
  }

  // Generate a signed URL (valid 7 days) or public URL
  let imageUrl = null;
  const { data: signedData } = await client.storage
    .from(BUCKET_NAME)
    .createSignedUrl(storagePath, 60 * 60 * 24 * 7);
  if (signedData?.signedUrl) {
    imageUrl = signedData.signedUrl;
  } else {
    const { data: publicData } = client.storage.from(BUCKET_NAME).getPublicUrl(storagePath);
    imageUrl = publicData?.publicUrl || null;
  }

  const { data: inserted, error: insertError } = await client
    .from(TABLES.CROP_DAILY_OBSERVATIONS)
    .insert({
      plant_id: plantId,
      user_id: userId,
      observation_date: dateStr,
      captured_at: new Date().toISOString(),
      image_path: storagePath,
      image_url: imageUrl,
      notes: notes ? String(notes).trim() : null,
    })
    .select('*')
    .single();

  if (insertError) {
    const err = new Error(`Failed to save observation metadata: ${insertError.message}`);
    err.statusCode = 500;
    throw err;
  }

  return inserted;
};

/**
 * Fetch all observations for a plant owned by the authenticated user.
 */
const getObservationsForPlant = async (userId, token, plantId) => {
  const client = createScopedClient(token);
  const { data, error } = await client
    .from(TABLES.CROP_DAILY_OBSERVATIONS)
    .select('*')
    .eq('plant_id', plantId)
    .eq('user_id', userId)
    .order('captured_at', { ascending: false });

  if (error) {
    return [];
  }
  return data || [];
};

module.exports = {
  BUCKET_NAME,
  createObservation,
  getObservationsForPlant,
};
