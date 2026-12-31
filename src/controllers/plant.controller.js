const { sendSuccess, sendError } = require('../utils/response');
const plantSearchService = require('../services/plant_search.service');
const plantService = require('../services/plant.service');
const plantLifecycleService = require('../services/plant_lifecycle.service');
const plantObservationService = require('../services/plant_observation.service');
const plantAiService = require('../services/plant_ai.service');

/**
 * GET /api/v1/plants/search?q={searchTerm}
 */
const searchPlants = async (req, res, next) => {
  try {
    const { q, page, limit } = req.query;
    const data = await plantSearchService.searchPlants({ q, page, limit });
    return sendSuccess(res, data, 'Plants fetched successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/plants
 */
const registerPlant = async (req, res, next) => {
  try {
    const plant = await plantService.registerPlant(req.user.id, req.token, req.body);
    return sendSuccess(res, plant, 'Plant registered successfully', 201);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/plants
 */
const getFarmerPlants = async (req, res, next) => {
  try {
    const plants = await plantService.getFarmerPlants(req.user.id, req.token);
    return sendSuccess(res, plants, 'Registered plants fetched successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/plants/:id
 */
const getPlantById = async (req, res, next) => {
  try {
    const plant = await plantService.getPlantById(req.user.id, req.token, req.params.id);
    if (!plant) {
      return sendError(res, 'Registered plant not found', 404);
    }
    return sendSuccess(res, plant, 'Plant details fetched successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/plants/:id/lifecycle
 */
const getPlantLifecycle = async (req, res, next) => {
  try {
    const plant = await plantService.getPlantById(req.user.id, req.token, req.params.id);
    if (!plant) {
      return sendError(res, 'Registered plant not found', 404);
    }
    const lifecycle = await plantLifecycleService.getPlantLifecycle(plant);
    return sendSuccess(res, lifecycle, 'Plant lifecycle fetched successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/plants/:id/calendar
 */
const getPlantCalendar = async (req, res, next) => {
  try {
    const plant = await plantService.getPlantById(req.user.id, req.token, req.params.id);
    if (!plant) {
      return sendError(res, 'Registered plant not found', 404);
    }
    const calendar = await plantLifecycleService.getPlantCalendar(plant);
    const observations = await plantObservationService.getObservationsForPlant(
      req.user.id,
      req.token,
      req.params.id
    );

    const obsByDate = new Map();
    for (const obs of observations) {
      const d = String(obs.observation_date).split('T')[0];
      if (!obsByDate.has(d)) obsByDate.set(d, []);
      obsByDate.get(d).push(obs);
    }

    if (Array.isArray(calendar.entries)) {
      calendar.entries = calendar.entries.map((entry) => {
        const dayObs = obsByDate.get(entry.date) || [];
        return {
          ...entry,
          photographed: dayObs.length > 0,
          observations: dayObs,
        };
      });
    }

    return sendSuccess(res, calendar, 'Plant calendar generated successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/plants/:id/observations
 */
const createObservation = async (req, res, next) => {
  try {
    if (!req.file) {
      return sendError(res, 'Photograph file (photo) is required', 400);
    }
    const observation = await plantObservationService.createObservation({
      userId: req.user.id,
      token: req.token,
      plantId: req.params.id,
      fileBuffer: req.file.buffer,
      mimeType: req.file.mimetype,
      observationDate: req.body?.observation_date,
      notes: req.body?.notes,
    });
    return sendSuccess(res, observation, 'Plant observation uploaded successfully', 201);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/plants/:id/analyze
 */
const analyzePlant = async (req, res, next) => {
  try {
    const report = await plantAiService.analyzePlantObservation({
      userId: req.user.id,
      token: req.token,
      plantId: req.params.id,
      observationId: req.body?.observation_id,
    });
    return sendSuccess(res, report, 'Plant health assessment completed', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/plants/:id/history
 */
const getPlantHistory = async (req, res, next) => {
  try {
    const history = await plantAiService.getPlantHistory({
      userId: req.user.id,
      token: req.token,
      plantId: req.params.id,
    });
    return sendSuccess(res, history, 'Plant history fetched successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/plants/:id/reports/:reportId
 */
const getPlantReportById = async (req, res, next) => {
  try {
    const report = await plantAiService.getPlantReportById({
      userId: req.user.id,
      token: req.token,
      plantId: req.params.id,
      reportId: req.params.reportId,
    });
    if (!report) {
      return sendError(res, 'Plant AI report not found', 404);
    }
    return sendSuccess(res, report, 'Plant AI report fetched successfully', 200);
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/v1/plants/:id
 */
const deletePlant = async (req, res, next) => {
  try {
    const deleted = await plantService.deletePlant(req.user.id, req.token, req.params.id);
    if (!deleted) {
      return sendError(res, 'Registered plant not found', 404);
    }
    return sendSuccess(res, { id: req.params.id }, 'Plant removed successfully', 200);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  searchPlants,
  registerPlant,
  getFarmerPlants,
  getPlantById,
  deletePlant,
  getPlantLifecycle,
  getPlantCalendar,
  createObservation,
  analyzePlant,
  getPlantHistory,
  getPlantReportById,
};
