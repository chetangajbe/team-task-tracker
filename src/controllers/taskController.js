const pool = require('../config/db');
const redis = require('../config/redis');
const { errorResponse } = require('../middleware/errorHandler');

// valid transitions — server enforces this, not the client
const TRANSITIONS = {
  TODO: ['IN_PROGRESS', 'BLOCKED'],
  IN_PROGRESS: ['IN_REVIEW', 'BLOCKED'],
  IN_REVIEW: ['DONE', 'BLOCKED'],
  DONE: [],
  BLOCKED: ['TODO', 'IN_PROGRESS'],
};

const CACHE_TTL = 60; // seconds

const getCacheKey = (assigneeId) => `tasks:assignee:${assigneeId}`;

const invalidateCache = async (assigneeId) => {
  try {
    if (assigneeId) {
      await redis.del(getCacheKey(assigneeId));
    }
  } catch {
    // cache miss on invalidation is fine — don't crash
  }
};

// GET /tasks
const listTasks = async (req, res, next) => {
  try {
    const { status, priority, assignee, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;
    const { role, id: userId, org_id } = req.user;

    // MEMBERs can only see their own tasks
    const effectiveAssignee = role === 'MEMBER' ? userId : assignee;

    // try cache first — only when filtering by a single assignee
    if (effectiveAssignee) {
      try {
        const cached = await redis.get(getCacheKey(effectiveAssignee));
        if (cached) {
          const tasks = JSON.parse(cached);
          return res.json({ source: 'cache', data: tasks });
        }
      } catch {
        // redis down — just hit the db
      }
    }

    const conditions = ['t.org_id = $1'];
    const params = [org_id];
    let idx = 2;

    if (status) { conditions.push(`t.status = $${idx++}`); params.push(status); }
    if (priority) { conditions.push(`t.priority = $${idx++}`); params.push(priority); }
    if (effectiveAssignee) { conditions.push(`t.assignee_id = $${idx++}`); params.push(effectiveAssignee); }

    const query = `
      SELECT t.*, u.name as assignee_name, u.email as assignee_email
      FROM tasks t
      LEFT JOIN users u ON t.assignee_id = u.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY t.created_at DESC
      LIMIT $${idx++} OFFSET $${idx++}
    `;
    params.push(limit, offset);

    const result = await pool.query(query, params);
    const tasks = result.rows;

    // cache when filtered by assignee
    if (effectiveAssignee) {
      try {
        await redis.setex(getCacheKey(effectiveAssignee), CACHE_TTL, JSON.stringify(tasks));
      } catch { /* ignore */ }
    }

    return res.json({ source: 'db', data: tasks });
  } catch (err) {
    next(err);
  }
};

// GET /tasks/:id
const getTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { org_id, role, id: userId } = req.user;

    const result = await pool.query(
      `SELECT t.*, u.name as assignee_name FROM tasks t
       LEFT JOIN users u ON t.assignee_id = u.id
       WHERE t.id = $1 AND t.org_id = $2`,
      [id, org_id]
    );

    if (result.rows.length === 0) {
      return errorResponse(res, 404, 'NOT_FOUND', 'Task not found');
    }

    const task = result.rows[0];

    // MEMBER can only view their own assigned tasks
    if (role === 'MEMBER' && task.assignee_id !== userId) {
      return errorResponse(res, 403, 'FORBIDDEN', 'Access denied');
    }

    return res.json(task);
  } catch (err) {
    next(err);
  }
};

// POST /tasks
const createTask = async (req, res, next) => {
  try {
    const { title, description, priority = 'MEDIUM', assignee_id, project_id, due_date } = req.body;
    const { org_id, id: userId } = req.user;

    // make sure assignee belongs to the same org
    if (assignee_id) {
      const check = await pool.query('SELECT id FROM users WHERE id = $1 AND org_id = $2', [assignee_id, org_id]);
      if (check.rows.length === 0) {
        return errorResponse(res, 400, 'VALIDATION_ERROR', 'Assignee not found in your organization');
      }
    }

    const result = await pool.query(
      `INSERT INTO tasks (title, description, priority, assignee_id, project_id, org_id, created_by, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [title, description, priority, assignee_id, project_id, org_id, userId, due_date || null]
    );

    const task = result.rows[0];
    await invalidateCache(assignee_id);

    return res.status(201).json(task);
  } catch (err) {
    next(err);
  }
};

// PATCH /tasks/:id — update fields (not status)
const updateTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, description, priority, assignee_id, due_date } = req.body;
    const { org_id, role, id: userId } = req.user;

    const existing = await pool.query('SELECT * FROM tasks WHERE id = $1 AND org_id = $2', [id, org_id]);
    if (existing.rows.length === 0) {
      return errorResponse(res, 404, 'NOT_FOUND', 'Task not found');
    }

    const task = existing.rows[0];

    if (role === 'MEMBER' && task.assignee_id !== userId) {
      return errorResponse(res, 403, 'FORBIDDEN', 'Members can only update their own tasks');
    }

    const result = await pool.query(
      `UPDATE tasks SET
        title = COALESCE($1, title),
        description = COALESCE($2, description),
        priority = COALESCE($3, priority),
        assignee_id = COALESCE($4, assignee_id),
        due_date = COALESCE($5, due_date),
        updated_at = NOW()
       WHERE id = $6 RETURNING *`,
      [title, description, priority, assignee_id, due_date, id]
    );

    const updated = result.rows[0];
    await invalidateCache(task.assignee_id);
    if (assignee_id && assignee_id !== task.assignee_id) {
      await invalidateCache(assignee_id);
    }

    return res.json(updated);
  } catch (err) {
    next(err);
  }
};

// PATCH /tasks/:id/status — status transition only
const updateStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const { org_id, role, id: userId } = req.user;

    const existing = await pool.query('SELECT * FROM tasks WHERE id = $1 AND org_id = $2', [id, org_id]);
    if (existing.rows.length === 0) {
      return errorResponse(res, 404, 'NOT_FOUND', 'Task not found');
    }

    const task = existing.rows[0];

    // only assignee or MANAGER+ can transition status
    const canTransition = role === 'ADMIN' || role === 'MANAGER' || task.assignee_id === userId;
    if (!canTransition) {
      return errorResponse(res, 403, 'FORBIDDEN', 'Only the assignee or a manager can change task status');
    }

    const allowed = TRANSITIONS[task.status];
    if (!allowed.includes(status)) {
      return errorResponse(
        res, 400, 'INVALID_TRANSITION',
        `Cannot transition from ${task.status} to ${status}. Allowed: ${allowed.join(', ') || 'none'}`
      );
    }

    const completedAt = status === 'DONE' ? new Date() : null;

    const result = await pool.query(
      `UPDATE tasks SET status = $1, completed_at = COALESCE($2, completed_at), updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [status, completedAt, id]
    );

    await invalidateCache(task.assignee_id);
    return res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

// DELETE /tasks/:id
const deleteTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { org_id } = req.user;

    const existing = await pool.query('SELECT * FROM tasks WHERE id = $1 AND org_id = $2', [id, org_id]);
    if (existing.rows.length === 0) {
      return errorResponse(res, 404, 'NOT_FOUND', 'Task not found');
    }

    await pool.query('DELETE FROM tasks WHERE id = $1', [id]);
    await invalidateCache(existing.rows[0].assignee_id);

    return res.json({ message: 'Task deleted' });
  } catch (err) {
    next(err);
  }
};

module.exports = { listTasks, getTask, createTask, updateTask, updateStatus, deleteTask };
