const database = db.getSiblingDB('distributed_api_gateway');
database.createUser({
  user: process.env.MONGO_APP_USER,
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: database.getName() }]
});
