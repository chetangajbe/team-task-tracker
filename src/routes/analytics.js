const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const { getOverdueStats } = require('../controllers/analyticsController');

/**
 * @swagger
 * /analytics/overdue:
 *   get:
 *     summary: Overdue task count per user + avg completion time (ADMIN/MANAGER)
 *     tags: [Analytics]
 */
router.get('/overdue', authenticate, authorize('ADMIN', 'MANAGER'), getOverdueStats);

module.exports = router;
