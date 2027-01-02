/**
 * TEMPORARY build workaround (tracked in docs/RAFIQ-05-Foundation-Completion-Report.md).
 *
 * Firebase Android BoM 35.2.0 (used by @react-native-firebase 27.2.0) ships firebase-auth 25.0.0
 * compiled with Kotlin 2.4 metadata. The React Native / Expo SDK 56 toolchain compiles with an
 * older Kotlin, so :react-native-firebase_auth:compileReleaseKotlin fails with
 * "Module was compiled with an incompatible version of Kotlin".
 *
 * This plugin passes -Xskip-metadata-version-check to Kotlin compile tasks of the
 * @react-native-firebase modules only. Remove it once the project Kotlin version can be raised
 * to 2.3+ (Expo KSP support) or the BoM is aligned.
 */
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// rafiq: kotlin-metadata-compat';
const BLOCK = `
${MARKER}
subprojects { sub ->
  if (sub.name.startsWith('react-native-firebase')) {
    sub.tasks.matching { it.class.name.contains('KotlinCompile') }.configureEach { t ->
      t.compilerOptions.freeCompilerArgs.add('-Xskip-metadata-version-check')
    }
  }
}
`;

module.exports = function withKotlinMetadataCompat(config) {
  return withProjectBuildGradle(config, cfg => {
    if (cfg.modResults.language !== 'groovy') throw new Error('withKotlinMetadataCompat expects a Groovy build.gradle');
    if (!cfg.modResults.contents.includes(MARKER)) cfg.modResults.contents += BLOCK;
    return cfg;
  });
};
