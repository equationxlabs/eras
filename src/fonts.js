import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fonts');
export const FONTS = {
  fell: path.join(dir, 'IMFellEnglish-Regular.ttf'), // OFL, Igino Marini
  abril: path.join(dir, 'AbrilFatface-Regular.ttf'), // OFL, TypeTogether
  elite: path.join(dir, 'SpecialElite-Regular.ttf'), // Apache 2.0, Astigmatic
};
