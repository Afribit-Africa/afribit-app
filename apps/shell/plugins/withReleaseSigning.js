const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// afribit: release signing';

/**
 * Production builds (africa.afribit.os) are signed with the Afribit OS release key.
 *
 * fund.afribit.africa publishes that key's SHA-256 in /.well-known/assetlinks.json, and the
 * Fund backend accepts its apk-key-hash origin, so only an app signed with it can use Fund
 * passkeys. Expo's default would sign release builds with the public React Native debug key,
 * which anyone can use, so a local release build without the key fails instead.
 *
 * AFRIBIT_OS_SIGNING_PROPERTIES names a properties file (storeFile, storePassword, keyAlias,
 * keyPassword). It is kept outside the repository, on the release build machine.
 * EAS cloud builds sign with the EAS credentials instead; those must hold the same key.
 * Preview and development builds are not affected.
 */
const BLOCK = `
${MARKER}
def afribitSigning = System.getenv('AFRIBIT_OS_SIGNING_PROPERTIES')
if (afribitSigning) {
  def props = new Properties()
  file(afribitSigning).withInputStream { props.load(it) }
  android.signingConfigs.create('afribitRelease') {
    storeFile file(props['storeFile'])
    storePassword props['storePassword']
    keyAlias props['keyAlias']
    keyPassword props['keyPassword']
  }
  android.buildTypes.release.signingConfig = android.signingConfigs.afribitRelease
} else if (!System.getenv('EAS_BUILD')) {
  gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.project == project && it.name.toLowerCase().contains('release') }) {
      throw new GradleException('Production release builds need AFRIBIT_OS_SIGNING_PROPERTIES (the Afribit OS release key).')
    }
  }
}
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning expects a Groovy android/app/build.gradle');
    }
    if (!mod.modResults.contents.includes(MARKER)) mod.modResults.contents += BLOCK;
    return mod;
  });
};

module.exports.MARKER = MARKER;
