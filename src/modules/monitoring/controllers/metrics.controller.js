const { getMetrics } = require('../metrics');

async function getPrometheusMetrics(req, res, next) {
  try {
    const metrics = await getMetrics();
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.status(200).send(metrics);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getPrometheusMetrics
};