// Load environment variables from .env file
require('dotenv').config();

// MongoDB connection string with credentials
const DEFAULT_URI = process.env.MONGODB_URI || 'mongodb://kamtibsmansa2650_db_user:S1kApsM4nsArAJ4@ac-xtuno0f-shard-00-00.kbei3kh.mongodb.net:27017,ac-xtuno0f-shard-00-01.kbei3kh.mongodb.net:27017,ac-xtuno0f-shard-00-02.kbei3kh.mongodb.net:27017/?ssl=true&replicaSet=atlas-3p3ggn-shard-0&authSource=admin&appName=Cluster0';
const DEFAULT_DB_NAME = process.env.MONGODB_DB_NAME || 'admin';

function getMongoConfig(env = process.env) {
  const uri = env.MONGODB_URI || DEFAULT_URI;
  const dbName = env.MONGODB_DB_NAME || DEFAULT_DB_NAME;

  // Validation: Check if password placeholder is still in use
  if (uri.includes('<password>')) {
    console.warn('⚠️  WARNING: MongoDB URI contains <password> placeholder!');
    console.warn('⚠️  Please set MONGODB_URI environment variable or update .env file');
  }

  return { uri, dbName };
}

module.exports = {
  DEFAULT_URI,
  DEFAULT_DB_NAME,
  getMongoConfig
};
