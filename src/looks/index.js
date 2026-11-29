import silent from './silent.js';
import noir from './noir.js';
import super8 from './super8.js';

export const LOOKS = { silent, noir, super8 };
const ALIASES = { chaplin: 'silent', silentfilm: 'silent', 'silent-film': 'silent', hitchcock: 'noir', 'film-noir': 'noir', 'super-8': 'super8', s8: 'super8', homemovie: 'super8', 'home-movie': 'super8' };

export function getLook(name) {
  const key = String(name || '').toLowerCase();
  const look = LOOKS[key] || LOOKS[ALIASES[key]];
  if (!look) throw new Error(`unknown look "${name}". Looks: ${Object.keys(LOOKS).join(', ')}`);
  return look;
}
