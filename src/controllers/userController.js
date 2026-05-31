const pool = require('../config/db');
const { errorResponse } = require('../middleware/errorHandler');

// GET /users — list all users in the org (ADMIN only)
const listUsers = async (req, res, next) => {
  try {
    const { org_id } = req.user;
    const result = await pool.query(
      'SELECT id, name, email, role, created_at FROM users WHERE org_id = $1 ORDER BY created_at DESC',
      [org_id]
    );
    return res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

// PATCH /users/:id/role — change role (ADMIN only)
const updateUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    const { org_id, id: adminId } = req.user;

    if (id === adminId) {
      return errorResponse(res, 400, 'BAD_REQUEST', 'You cannot change your own role');
    }

    const result = await pool.query(
      `UPDATE users SET role = $1 WHERE id = $2 AND org_id = $3 RETURNING id, name, email, role`,
      [role.toUpperCase(), id, org_id]
    );

    if (result.rows.length === 0) {
      return errorResponse(res, 404, 'NOT_FOUND', 'User not found in your organization');
    }

    return res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

// DELETE /users/:id (ADMIN only)
const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { org_id, id: adminId } = req.user;

    if (id === adminId) {
      return errorResponse(res, 400, 'BAD_REQUEST', 'You cannot delete yourself');
    }

    const result = await pool.query(
      'DELETE FROM users WHERE id = $1 AND org_id = $2 RETURNING id',
      [id, org_id]
    );

    if (result.rows.length === 0) {
      return errorResponse(res, 404, 'NOT_FOUND', 'User not found');
    }

    return res.json({ message: 'User removed from organization' });
  } catch (err) {
    next(err);
  }
};

// GET /users/me
const getMe = async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, org_id, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    return res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

module.exports = { listUsers, updateUserRole, deleteUser, getMe };
