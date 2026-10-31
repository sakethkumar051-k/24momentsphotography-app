// Use Expo's native image pipeline to package the existing brand asset.
// No redrawing: keep the exact logo and give iOS a solid, 1024px PNG.
const fs = require('node:fs/promises');
const path = require('node:path');
const { generateImageAsync } = require('@expo/image-utils');

async function main() {
  const projectRoot = path.resolve(__dirname, '..');
  const { source } = await generateImageAsync({ projectRoot, cacheType: 'store-icon' }, {
    src: path.join(projectRoot, 'assets/brand-logo.png'),
    name: 'store-icon.png',
    width: 1024,
    height: 1024,
    resizeMode: 'contain',
    removeTransparency: true,
    backgroundColor: '#0A0A0F',
  });
  await fs.writeFile(path.join(projectRoot, 'assets/store-icon.png'), source);
  console.log('Packaged assets/store-icon.png using the existing brand logo.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
