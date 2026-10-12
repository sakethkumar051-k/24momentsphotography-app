const { withPodfile } = require('@expo/config-plugins');

module.exports = function withFirebaseStaticFrameworks(config) {
  return withPodfile(config, (next) => {
    if (!next.modResults.contents.includes('$RNFirebaseAsStaticFramework = true')) {
      next.modResults.contents = next.modResults.contents.replace(
        'prepare_react_native_project!\n',
        'prepare_react_native_project!\n\n$RNFirebaseAsStaticFramework = true\n',
      );
    }
    if (!next.modResults.contents.includes("CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES")) {
      next.modResults.contents = next.modResults.contents.replace(
        '  post_install do |installer|\n',
        `  post_install do |installer|
    installer.pods_project.targets.each do |target|
      next unless target.name.start_with?('RNFB')
      target.build_configurations.each do |build_config|
        build_config.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES'
        build_config.build_settings['DEFINES_MODULE'] = 'NO'
        flags = Array(build_config.build_settings['OTHER_CFLAGS'] || '$(inherited)')
        build_config.build_settings['OTHER_CFLAGS'] = (flags + ['-Wno-non-modular-include-in-framework-module']).uniq
      end
    end
`,
      );
    }
    return next;
  });
};
