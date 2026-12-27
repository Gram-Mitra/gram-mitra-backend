const express = require('express');
const plantController = require('../controllers/plant.controller');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();

// Dynamic botanical search via Trefle API
router.get('/search', plantController.searchPlants);

// Farmer registered plants CRUD (authenticated)
router.post('/', requireAuth, plantController.registerPlant);
router.get('/', requireAuth, plantController.getFarmerPlants);
router.get('/:id', requireAuth, plantController.getPlantById);

module.exports = router;
