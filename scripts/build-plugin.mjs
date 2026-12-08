// Packs the WordPress plugin (with the default content as seed) into ad3d-content.zip
import { copyFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
copyFileSync('src/data/content.json', 'wordpress/ad3d-content/content.json');
copyFileSync('src/data/content.prev.json', 'wordpress/ad3d-content/content.prev.json');
execSync('cd wordpress && rm -f ../ad3d-content.zip && zip -rq ../ad3d-content.zip ad3d-content', { stdio: 'inherit' });
console.log('ad3d-content.zip erstellt');
