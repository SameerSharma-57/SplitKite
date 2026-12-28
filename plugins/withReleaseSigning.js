const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Expo config plugin that configures Android release signing from environment
 * variables (or ~/.gradle/gradle.properties) without hand-editing generated android/.
 *
 * Expected env vars (e.g. in GitHub Actions or local shell):
 *   - ANDROID_KEYSTORE_PATH
 *   - ANDROID_KEYSTORE_PASSWORD
 *   - ANDROID_KEY_ALIAS
 *   - ANDROID_KEY_PASSWORD
 *
 * Falls back cleanly to signingConfigs.debug when those vars are not set.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;

    // Avoid duplicating if prebuild runs without --clean
    if (contents.includes('def releaseStorePath = System.getenv("ANDROID_KEYSTORE_PATH")')) {
      return cfg;
    }

    const releaseSigningBlock = `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            def releaseStorePath = System.getenv("ANDROID_KEYSTORE_PATH") ?: findProperty("SPLITKITE_UPLOAD_STORE_FILE")
            def releaseStorePass = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: findProperty("SPLITKITE_UPLOAD_STORE_PASSWORD")
            def releaseKeyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: findProperty("SPLITKITE_UPLOAD_KEY_ALIAS")
            def releaseKeyPass = System.getenv("ANDROID_KEY_PASSWORD") ?: findProperty("SPLITKITE_UPLOAD_KEY_PASSWORD")
            if (releaseStorePath && releaseStorePass && releaseKeyAlias && releaseKeyPass) {
                storeFile file(releaseStorePath)
                storePassword releaseStorePass
                keyAlias releaseKeyAlias
                keyPassword releaseKeyPass
            }
        }`;

    const debugSigningTarget = `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }`;

    if (contents.includes(debugSigningTarget)) {
      contents = contents.replace(debugSigningTarget, releaseSigningBlock);
    } else {
      throw new Error('withReleaseSigning: Could not locate signingConfigs.debug block in android/app/build.gradle');
    }

    const releaseBuildTypeTarget = `            signingConfig signingConfigs.debug`;
    const releaseBuildTypeReplacement = `            signingConfig (signingConfigs.release.storeFile != null ? signingConfigs.release : signingConfigs.debug)`;

    // Replace only the occurrence inside buildTypes.release (after "// Caution!")
    const marker = 'see https://reactnative.dev/docs/signed-apk-android.';
    const markerIdx = contents.indexOf(marker);
    if (markerIdx === -1) {
      // Fallback: replace the last occurrence of signingConfig signingConfigs.debug
      const lastIdx = contents.lastIndexOf(releaseBuildTypeTarget);
      if (lastIdx === -1) {
        throw new Error('withReleaseSigning: Could not locate release signingConfig line in android/app/build.gradle');
      }
      contents =
        contents.slice(0, lastIdx) +
        releaseBuildTypeReplacement +
        contents.slice(lastIdx + releaseBuildTypeTarget.length);
    } else {
      const targetIdx = contents.indexOf(releaseBuildTypeTarget, markerIdx);
      if (targetIdx === -1) {
        throw new Error('withReleaseSigning: Could not locate release signingConfig line after comment marker');
      }
      contents =
        contents.slice(0, targetIdx) +
        releaseBuildTypeReplacement +
        contents.slice(targetIdx + releaseBuildTypeTarget.length);
    }

    cfg.modResults.contents = contents;
    return cfg;
  });
};
