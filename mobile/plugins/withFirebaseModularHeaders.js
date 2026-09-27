const { withPodfile } = require('@expo/config-plugins');

/** Firebase Swift pods require module maps when linked as static libraries. */
module.exports = function withFirebaseModularHeaders(config) {
  return withPodfile(config, (config) => {
    if (!config.modResults.contents.includes('use_modular_headers!')) {
      config.modResults.contents = config.modResults.contents.replace(
        'prepare_react_native_project!\n',
        'prepare_react_native_project!\n\nuse_modular_headers!\n',
      );
    }
    return config;
  });
};
