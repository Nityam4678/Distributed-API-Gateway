const replicaSetName = 'rs0';
const members = [
  { _id: 0, host: 'mongodb-primary:27017', priority: 2 },
  { _id: 1, host: 'mongodb-secondary-1:27017', priority: 1 },
  { _id: 2, host: 'mongodb-secondary-2:27017', priority: 1 }
];

function waitForPrimary(adminDb) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const hello = adminDb.runCommand({ hello: 1 });

      if (hello.isWritablePrimary) {
        return;
      }
    } catch (error) {
      // ignore and retry
    }

    sleep(1000);
  }

  throw new Error('Replica set primary did not become ready');
}

const adminDb = new Mongo('mongodb://mongodb-primary:27017/admin').getDB('admin');

for (let attempt = 0; attempt < 60; attempt += 1) {
  try {
    adminDb.runCommand({ ping: 1 });
    break;
  } catch (error) {
    sleep(1000);
  }
}

try {
  adminDb.runCommand({ replSetGetStatus: 1 });
  print('Replica set already initialized');
} catch (error) {
  adminDb.runCommand({ replSetInitiate: { _id: replicaSetName, members } });
  print('Replica set initiation submitted');
}

waitForPrimary(adminDb);
print('Replica set rs0 is ready with one primary and two secondaries');