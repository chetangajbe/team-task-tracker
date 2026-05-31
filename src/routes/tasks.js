const router = require('express').Router();
const { body, query } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/errorHandler');
const {
  listTasks, getTask, createTask, updateTask, updateStatus, deleteTask,
} = require('../controllers/taskController');

/**
 * @swagger
 * /tasks:
 *   get:
 *     summary: List tasks (paginated, filterable)
 *     tags: [Tasks]
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [TODO, IN_PROGRESS, IN_REVIEW, DONE, BLOCKED] }
 *       - in: query
 *         name: priority
 *         schema: { type: string, enum: [LOW, MEDIUM, HIGH] }
 *       - in: query
 *         name: assignee
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200: { description: List of tasks }
 */
router.get('/', authenticate, listTasks);

/**
 * @swagger
 * /tasks/{id}:
 *   get:
 *     summary: Get task by ID
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 */
router.get('/:id', authenticate, getTask);

/**
 * @swagger
 * /tasks:
 *   post:
 *     summary: Create a new task
 *     tags: [Tasks]
 */
router.post('/', authenticate, authorize('ADMIN', 'MANAGER'), [
  body('title').notEmpty().withMessage('title is required'),
  body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH']).withMessage('priority must be LOW, MEDIUM, or HIGH'),
  body('due_date').optional().isDate().withMessage('due_date must be a valid date')
    .custom(val => {
      if (new Date(val) <= new Date()) throw new Error('due_date must be a future date');
      return true;
    }),
  validate,
], createTask);

/**
 * @swagger
 * /tasks/{id}:
 *   patch:
 *     summary: Update task fields
 *     tags: [Tasks]
 */
router.patch('/:id', authenticate, [
  body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH']),
  validate,
], updateTask);

/**
 * @swagger
 * /tasks/{id}/status:
 *   patch:
 *     summary: Transition task status
 *     tags: [Tasks]
 */
router.patch('/:id/status', authenticate, [
  body('status').isIn(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'BLOCKED'])
    .withMessage('status must be one of TODO, IN_PROGRESS, IN_REVIEW, DONE, BLOCKED'),
  validate,
], updateStatus);

/**
 * @swagger
 * /tasks/{id}:
 *   delete:
 *     summary: Delete a task
 *     tags: [Tasks]
 */
router.delete('/:id', authenticate, authorize('ADMIN', 'MANAGER'), deleteTask);

module.exports = router;
