#!/bin/bash
set -euo pipefail

echo "Waiting for MongoDB..."

until mongosh mongodb:27017/admin --quiet \
  --eval "db.adminCommand({ping:1})" >/dev/null 2>&1; do
  sleep 2
done

echo "Checking replica-set status..."

mongosh mongodb:27017/admin \
  --username "$MONGO_INITDB_ROOT_USERNAME" \
  --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --quiet \
  --eval '
    try {
      rs.status();
      print("Replica set is already initialised.");
    } catch (error) {
      if (error.code !== 94) {
        throw error;
      }

      print("Initialising replica set...");
      rs.initiate({
        _id: "rs0",
        members: [{ _id: 0, host: "mongodb:27017" }]
      });
    }
  '

echo "Waiting for MongoDB PRIMARY..."

until mongosh mongodb:27017/admin \
  --username "$MONGO_INITDB_ROOT_USERNAME" \
  --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --quiet \
  --eval "quit(rs.status().myState === 1 ? 0 : 1)" \
  >/dev/null 2>&1; do
  sleep 2
done

echo "Creating application database account..."

mongosh mongodb:27017/admin \
  --username "$MONGO_INITDB_ROOT_USERNAME" \
  --password "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin \
  --quiet \
  --eval "
    const appDb = db.getSiblingDB('tech_resource_tracker');
    const existing = appDb.getUser('$MONGO_APP_USERNAME');

    if (existing) {
      appDb.updateUser('$MONGO_APP_USERNAME', {
        pwd: '$MONGO_APP_PASSWORD',
        roles: [{ role: 'readWrite', db: 'tech_resource_tracker' }]
      });
      print('Application account updated.');
    } else {
      appDb.createUser({
        user: '$MONGO_APP_USERNAME',
        pwd: '$MONGO_APP_PASSWORD',
        roles: [{ role: 'readWrite', db: 'tech_resource_tracker' }]
      });
      print('Application account created.');
    }
  "

echo "MongoDB production initialisation completed."
