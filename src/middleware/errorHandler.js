const { validationResult } = require('express-validator');

// consistent error shape across all endpoints
const errorResponse = (res, status, code, message) => {
  return res.status(status).json({ status, code, message });
};

// runs express-validator checks and returns early if invalid
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const first = errors.array()[0];
    return errorResponse(res, 400, 'VALIDATION_ERROR', first.msg);
  }
  next();
};

// global error handler — catches anything that slips through
const globalErrorHandler = (err, req, res, next) => {
  console.error(err);
  return errorResponse(res, 500, 'INTERNAL_ERROR', 'Something went wrong');
};

module.exports = { errorResponse, validate, globalErrorHandler };
