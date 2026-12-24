export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err, _req, res, _next) {
  if (err && err.code === 11000) {
    return res.status(409).json({ error: 'Duplicate resource conflict' });
  }
  if (err && err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  const status = err && Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500) {
    console.error('[error]', err);
  }
  return res.status(status).json({
    error: status >= 500 ? 'Internal server error' : err.message,
  });
}
