const { withGradleProperties } = require('expo/config-plugins');

module.exports = (config) => withGradleProperties(config, (next) => {
  const properties = new Set(['expo.webp.enabled', 'expo.webp.animated']);
  next.modResults = next.modResults.filter((entry) => entry.type !== 'property' || !properties.has(entry.key));
  for (const key of properties) next.modResults.push({ type: 'property', key, value: 'true' });
  return next;
});
