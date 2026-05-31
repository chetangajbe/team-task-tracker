const pool = require('../config/db');

// GET /analytics/overdue — overdue task count per user + avg completion time
const getOverdueStats = async (req, res, next) => {
  try {
    const { org_id } = req.user;

    // overdue = past due_date and not DONE
    const overdueResult = await pool.query(`
      SELECT
        u.id,
        u.name,
        u.email,
        COUNT(t.id)::int AS overdue_count
      FROM users u
      LEFT JOIN tasks t ON t.assignee_id = u.id
        AND t.status NOT IN ('DONE', 'BLOCKED')
        AND t.due_date < CURRENT_DATE
      WHERE u.org_id = $1
      GROUP BY u.id, u.name, u.email
      ORDER BY overdue_count DESC
    `, [org_id]);

    // avg completion time (in hours) for tasks that were completed
    const completionResult = await pool.query(`
      SELECT
        u.id,
        u.name,
        ROUND(AVG(EXTRACT(EPOCH FROM (t.completed_at - t.created_at)) / 3600)::numeric, 1) AS avg_completion_hours
      FROM users u
      JOIN tasks t ON t.assignee_id = u.id AND t.completed_at IS NOT NULL
      WHERE u.org_id = $1
      GROUP BY u.id, u.name
    `, [org_id]);

    // merge the two
    const completionMap = {};
    completionResult.rows.forEach(r => { completionMap[r.id] = r.avg_completion_hours; });

    const data = overdueResult.rows.map(r => ({
      ...r,
      avg_completion_hours: completionMap[r.id] || null,
    }));

    return res.json({ data });
  } catch (err) {
    next(err);
  }
};

module.exports = { getOverdueStats };
