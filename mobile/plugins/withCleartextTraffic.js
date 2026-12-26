const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Enable HTTP cleartext traffic in Release Android builds so users can connect
 * to self-hosted LAN / Tailscale XBoard backends (e.g. http://192.168.x.x:8765).
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app && app.$) {
      app.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });
};
