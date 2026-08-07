const mongos = new Mongo('mongodb://mongos:27017/admin'); //connection to mongoDB server
const adminDb = mongos.getDB('admin');
// This function waits until a MongoDB container is running.
function waitForReady(port, name) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const db = new Mongo(`mongodb://${name}:${port}/admin`).getDB('admin');
      db.runCommand({ ping: 1 });
      return;
    } catch (error) {
      sleep(1000);
    }
  }

  throw new Error(`Mongo service ${name}:${port} not ready`);
}

const configReplica = {
  _id: 'cfgRS',
  configsvr: true,
  members: [
    { _id: 0, host: 'configsvr-1:27019' },
    { _id: 1, host: 'configsvr-2:27019' },
    { _id: 2, host: 'configsvr-3:27019' }
  ]
};

const shard1Replica = {
  _id: 'shard1RS',
  members: [
    { _id: 0, host: 'shard1-a:27018' },
    { _id: 1, host: 'shard1-b:27018' }
  ]
};

const shard2Replica = {
  _id: 'shard2RS',
  members: [
    { _id: 0, host: 'shard2-a:27018' },
    { _id: 1, host: 'shard2-b:27018' }
  ]
};

waitForReady(27019, 'configsvr-1');
waitForReady(27018, 'shard1-a');
waitForReady(27018, 'shard2-a');

try {
  adminDb.runCommand({ replSetGetStatus: 1 });
  print('Sharding topology already initialized');
} catch (error) {
  print('Initializing config server replica set');
  new Mongo('mongodb://configsvr-1:27019/admin').getDB('admin').runCommand({ replSetInitiate: configReplica });
  print('Initializing shard 1 replica set');
  new Mongo('mongodb://shard1-a:27018/admin').getDB('admin').runCommand({ replSetInitiate: shard1Replica });
  print('Initializing shard 2 replica set');
  new Mongo('mongodb://shard2-a:27018/admin').getDB('admin').runCommand({ replSetInitiate: shard2Replica });
}

sleep(5000);

const shard1Result = adminDb.runCommand({ addShard: 'shard1RS/shard1-a:27018,shard1-b:27018' });
const shard2Result = adminDb.runCommand({ addShard: 'shard2RS/shard2-a:27018,shard2-b:27018' });

printjson(shard1Result);
printjson(shard2Result);

adminDb.runCommand({ enableSharding: 'distributed_api_gateway' });
adminDb.runCommand({ shardCollection: 'distributed_api_gateway.logs', key: { service: 1, timestamp: 1 } });
adminDb.runCommand({ shardCollection: 'distributed_api_gateway.refreshtokens', key: { user: 1, createdAt: 1 } });

print('Sharded cluster is ready with two shards, a config server replica set, and mongos routing');