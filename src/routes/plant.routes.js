const express = require('express');
const multer = require('multer');
const plantController = require('../controllers/plant.controller');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
});

// Dynamic botanical search via Trefle API
router.get('/search', plantController.searchPlants);

// Farmer registered plants CRUD (authenticated)
router.post('/', requireAuth, plantController.registerPlant);
router.get('/', requireAuth, plantController.getFarmerPlants);
router.get('/:id/lifecycle', requireAuth, plantController.getPlantLifecycle);
router.get('/:id/calendar', requireAuth, plantController.getPlantCalendar);
router.post('/:id/observations', requireAuth, upload.single('photo'), plantController.createObservation);
router.post('/:id/analyze', requireAuth, plantController.analyzePlant);
router.get('/:id/history', requireAuth, plantController.getPlantHistory);
router.get('/:id/reports/:reportId', requireAuth, plantController.getPlantReportById);
router.get('/:id', requireAuth, plantController.getPlantById);
router.delete('/:id', requireAuth, plantController.deletePlant);

module.exports = router;
