const express = require('express');
const { enabled: chaosEnabled } = require('./modules/chaos/config');
const { watchLease } = require('./modules/chaos/lease');
const { catalogFault, releaseCatalogDelays } = require('./modules/chaos/faults');

const port = Number.parseInt(process.env.PORT || '4003', 10);
const instanceName = process.env.INSTANCE_NAME || 'catalog-service';

const app = express();

app.disable('x-powered-by');
if (chaosEnabled) app.use(catalogFault);

app.use((req, res, next) => {
  res.setHeader('x-api-server', instanceName);
  next();
});

function buildCatalogResponse() {
  return {
    success: true,
    message: 'Catalog service response',
    data: {
      items: []
    }
  };
}

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: instanceName,
    port
  });
});

app.get('/', (req, res) => {
  res.status(200).json(buildCatalogResponse());
});

app.get('/catalog', (req, res) => {
  res.status(200).json(buildCatalogResponse());
});

app.get('/api/v1/catalog', (req, res) => {
  res.status(200).json(buildCatalogResponse());
});

if (process.env.TRAFFIC_LAB_ENABLED === 'true' && process.env.TRAFFIC_LAB_LOCAL_ENV === 'true') {
  app.post('/lab-echo', express.json({ limit: '2kb' }), (req, res) => {
    const message = req.body?.message;
    if (Object.keys(req.body || {}).length !== 1 || typeof message !== 'string' || message.length < 1 ||
      message.length > 240 || /[\x00-\x1f\x7f]/.test(message)) return res.status(400).json({ error: 'Invalid lab message' });
    return res.json({ message });
  });
}

if (require.main === module) {
  if (chaosEnabled) watchLease(releaseCatalogDelays);
  app.listen(port, () => console.log(`Catalog service started on port ${port}`));
}

module.exports = app;
