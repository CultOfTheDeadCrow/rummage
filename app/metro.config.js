// Expo's Metro config plus two things:
//  - wasm as an asset type (expo-sqlite on web ships a wasm file)
//  - the /data/v1/ middleware, so `expo start --web` serves the same URL path as production
const { getDefaultConfig } = require('expo/metro-config');
const { dataDir } = require('./scripts/data-dir');
const dataMiddleware = require('./scripts/data-middleware');

const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

const previous = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const base = previous ? previous(middleware, server) : middleware;
  // Called here, not at module load, so `expo export` never needs a data directory.
  const data = dataMiddleware(dataDir());
  return (req, res, next) => data(req, res, () => base(req, res, next));
};

module.exports = config;
