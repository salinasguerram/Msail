// Después de `expo export -p web`: la página dice que está en español y tiene descripción para buscadores
// (la plantilla de Expo trae lang="en" y ninguna descripción).
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/index.html', import.meta.url);
const DESCRIPTION =
  'MSAIL LEAGUE: regatas, ranking, marinas, profesionales náuticos, clima y tienda para navegantes de todo el mundo.';

let html = readFileSync(file, 'utf8');
html = html.replace(/<html lang="[^"]*"/, '<html lang="es"');
if (!html.includes('name="description"')) {
  html = html.replace('</title>', `</title>\n    <meta name="description" content="${DESCRIPTION}" />`);
}
writeFileSync(file, html);
console.log('index.html: lang="es" y descripción listos');
