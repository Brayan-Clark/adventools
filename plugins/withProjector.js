// Limit the HTTP exception to a reserved name resolved only by our LAN client.
const { withAndroidManifest, withMainApplication, withDangerousMod, AndroidConfig } = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
module.exports = function withProjector(config) {
  config = withAndroidManifest(config, mod => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    app.$['android:networkSecurityConfig'] = '@xml/projector_network';
    return mod;
  });
  config = withMainApplication(config, mod => {
    const source = mod.modResults.contents;
    const marker = 'PackageList(this).packages.apply {';
    if (!source.includes(marker)) throw Error('Initialisation Android MyProjector introuvable');
    if (!source.includes('add(ProjectorPackage())'))
      mod.modResults.contents = source.replace(marker, marker+'\n              add(ProjectorPackage())');
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const root = path.join(mod.modRequest.platformProjectRoot, 'app/src/main');
    const pkg = mod.android.package.replaceAll('.', '/');
    fs.mkdirSync(path.join(root, 'java', pkg), { recursive: true });
    fs.copyFileSync(path.join(__dirname,'ProjectorPackage.java'), path.join(root,'java',pkg,'ProjectorPackage.java'));
    fs.mkdirSync(path.join(root,'res/xml'), {recursive:true});
    fs.writeFileSync(path.join(root,'res/xml/projector_network.xml'), `<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">myprojector.invalid</domain>
  </domain-config>
</network-security-config>`);
    // Preserve Metro access during local development.
    const debug = path.join(root, '../debug/res/xml');
    fs.mkdirSync(debug, {recursive:true});
    fs.writeFileSync(path.join(debug,'projector_network.xml'),
      '<network-security-config><base-config cleartextTrafficPermitted="true"/></network-security-config>');
    return mod;
  }]);
};
