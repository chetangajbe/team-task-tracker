const router = require('express').Router();
const { body } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/errorHandler');
const { listUsers, updateUserRole, deleteUser, getMe } = require('../controllers/userController');

/**
 * @swagger
 * /users/me:
 *   get:
 *     summary: Get current user profile
 *     tags: [Users]
 */
router.get('/me', authenticate, getMe);

/**
 * @swagger
 * /users:
 *   get:
 *     summary: List all users in org (ADMIN only)
 *     tags: [Users]
 */
router.get('/', authenticate, authorize('ADMIN'), listUsers);

/**
 * @swagger
 * /users/{id}/role:
 *   patch:
 *     summary: Change user role (ADMIN only)
 *     tags: [Users]
 */
router.patch('/:id/role', authenticate, authorize('ADMIN'), [
  body('role').isIn(['ADMIN', 'MANAGER', 'MEMBER']).withMessage('role must be ADMIN, MANAGER, or MEMBER'),
  validate,
], updateUserRole);

/**
 * @swagger
 * /users/{id}:
 *   delete:
 *     summary: Remove user from org (ADMIN only)
 *     tags: [Users]
 */
router.delete('/:id', authenticate, authorize('ADMIN'), deleteUser);

module.exports = router;
