const express = require('express');

const port = Number.parseInt(process.env.PORT || '4003', 10);
const instanceName = process.env.INSTANCE_NAME || 'catalog-service';

const app = express();

app.disable('x-powered-by');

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

app.listen(port, () => {
  console.log(`Catalog service started on port ${port}`);
});