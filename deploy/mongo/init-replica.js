try {
  rs.status();
  print('MongoDB replica set is already initialised.');
} catch (error) {
  print('Initialising MongoDB replica set...');

  rs.initiate({
    _id: 'rs0',
    members: [
      {
        _id: 0,
        host: 'mongodb:27017',
      },
    ],
  });
}
