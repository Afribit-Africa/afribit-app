import type { ImageSourcePropType } from 'react-native';
import catalog from '../assets/avatars/characters.json';

const images: Record<string, { still: ImageSourcePropType; loop: ImageSourcePropType }> = {
  'mtindo': { still: require('../assets/avatars/mtindo.still.webp'), loop: require('../assets/avatars/mtindo.loop.webp') },
  'boda': { still: require('../assets/avatars/boda.still.webp'), loop: require('../assets/avatars/boda.loop.webp') },
  'mama-mboga': { still: require('../assets/avatars/mama-mboga.still.webp'), loop: require('../assets/avatars/mama-mboga.loop.webp') },
  'coder': { still: require('../assets/avatars/coder.still.webp'), loop: require('../assets/avatars/coder.loop.webp') },
  'dj': { still: require('../assets/avatars/dj.still.webp'), loop: require('../assets/avatars/dj.loop.webp') },
  'baller': { still: require('../assets/avatars/baller.still.webp'), loop: require('../assets/avatars/baller.loop.webp') },
  'mzee': { still: require('../assets/avatars/mzee.still.webp'), loop: require('../assets/avatars/mzee.loop.webp') },
  'hijabi': { still: require('../assets/avatars/hijabi.still.webp'), loop: require('../assets/avatars/hijabi.loop.webp') },
  'msanii': { still: require('../assets/avatars/msanii.still.webp'), loop: require('../assets/avatars/msanii.loop.webp') },
  'student': { still: require('../assets/avatars/student.still.webp'), loop: require('../assets/avatars/student.loop.webp') },
  'mkulima': { still: require('../assets/avatars/mkulima.still.webp'), loop: require('../assets/avatars/mkulima.loop.webp') },
  'kinyozi': { still: require('../assets/avatars/kinyozi.still.webp'), loop: require('../assets/avatars/kinyozi.loop.webp') },
  'fundi': { still: require('../assets/avatars/fundi.still.webp'), loop: require('../assets/avatars/fundi.loop.webp') },
  'photographer': { still: require('../assets/avatars/photographer.still.webp'), loop: require('../assets/avatars/photographer.loop.webp') },
  'skater': { still: require('../assets/avatars/skater.still.webp'), loop: require('../assets/avatars/skater.loop.webp') },
  'nurse': { still: require('../assets/avatars/nurse.still.webp'), loop: require('../assets/avatars/nurse.loop.webp') },
  'runner': { still: require('../assets/avatars/runner.still.webp'), loop: require('../assets/avatars/runner.loop.webp') },
  'mwanamuziki': { still: require('../assets/avatars/mwanamuziki.still.webp'), loop: require('../assets/avatars/mwanamuziki.loop.webp') },
  'gamer': { still: require('../assets/avatars/gamer.still.webp'), loop: require('../assets/avatars/gamer.loop.webp') },
  'moran': { still: require('../assets/avatars/moran.still.webp'), loop: require('../assets/avatars/moran.loop.webp') },
  'biashara': { still: require('../assets/avatars/biashara.still.webp'), loop: require('../assets/avatars/biashara.loop.webp') },
};

export const avatarCharacters = catalog.map(({ id, label, background }) => ({ id, label, background, ...images[id] }));
export const defaultAvatarId = 'mtindo';
export const avatarCharacter = (id?: string | null) => avatarCharacters.find((character) => character.id === id);
