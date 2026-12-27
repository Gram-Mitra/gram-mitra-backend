const { sendSuccess, sendError } = require('../utils/response');
const plantSearchService = require('../services/plant_search.service');
const plantService = require('../services/plant.service');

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

module.exports = {
  searchPlants,
  registerPlant,
  getFarmerPlants,
  getPlantById,
};
