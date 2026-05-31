const jwt = require('jsonwebtoken');

// verifies JWT and attaches user to req
const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ status: 401, code: 'UNAUTHORIZED', message: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ status: 401, code: 'TOKEN_EXPIRED', message: 'Access token expired' });
    }
    return res.status(401).json({ status: 401, code: 'INVALID_TOKEN', message: 'Invalid token' });
  }
};

// role check — pass in array of allowed roles
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        status: 403,
        code: 'FORBIDDEN',
        message: 'You do not have permission to perform this action',
      });
    }
    next();
  };
};

module.exports = { authenticate, authorize };
