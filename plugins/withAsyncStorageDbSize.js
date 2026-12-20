const { withGradleProperties } = require('expo/config-plugins');

const PROPERTY = 'AsyncStorage_db_size_in_MB';
const VALUE = '128';

// AsyncStorage on Android defaults its SQLite database to 6MB, which is too
// small once feed snapshots and subtitle/translation caches accumulate and
// causes SQLITE_FULL write failures. Raise the limit before the native build.
module.exports = function withAsyncStorageDbSize(config) {
  return withGradleProperties(config, (config) => {
    const props = config.modResults;
    const existing = props.find(
      (item) => item.type === 'property' && item.key === PROPERTY
    );
    if (existing) {
      existing.value = VALUE;
    } else {
      props.push({ type: 'property', key: PROPERTY, value: VALUE });
    }
    return config;
  });
};