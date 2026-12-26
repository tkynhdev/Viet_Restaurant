const { PrismaClient } = require('@prisma/client');
// One connection pool per backend process. Tune connection_limit on DATABASE_URL.
module.exports = new PrismaClient();
