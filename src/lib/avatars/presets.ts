/**
 * Built-in avatars: 5 boys, 5 girls, 5 animals, 5 flowers, all drawn from simple shapes
 * (original artwork, no third-party images). Stored on the user as `avatar: "preset:<id>"`;
 * an uploaded photo is `avatar: "upload:<version>"`.
 */
export type HairStyle = 'short' | 'long' | 'bun' | 'curly' | 'spiky' | 'bald' | 'side' | 'hijab' | 'ponytail';
export type Accessory = 'none' | 'glasses' | 'beard' | 'headphones';
export type Animal = 'cat' | 'dog' | 'fox' | 'panda' | 'owl';
export type Flower = 'daisy' | 'sunflower' | 'tulip' | 'rose' | 'lotus';

export type AvatarCategory = 'boys' | 'girls' | 'animals' | 'flowers';

interface PresetBase {
  id: string;
  label: string;
  category: AvatarCategory;
  bg: string;
}
export interface PersonPreset extends PresetBase {
  kind: 'person';
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  accessory: Accessory;
}
export interface AnimalPreset extends PresetBase {
  kind: 'animal';
  animal: Animal;
}
export interface FlowerPreset extends PresetBase {
  kind: 'flower';
  flower: Flower;
}
export type AvatarPreset = PersonPreset | AnimalPreset | FlowerPreset;

export const CATEGORY_LABELS: Record<AvatarCategory, string> = {
  boys: 'Boys',
  girls: 'Girls',
  animals: 'Animals',
  flowers: 'Flowers',
};

const SKIN = { light: '#f6d5b8', fair: '#eec19d', tan: '#d39a6a', brown: '#a96e45', deep: '#6f4429' };
const HAIR = {
  black: '#1f1b24',
  brown: '#5b3a24',
  auburn: '#9c3d1f',
  blonde: '#e3b448',
  grey: '#a7a9ad',
  navy: '#24356b',
};

const boy = (
  id: string,
  label: string,
  bg: string,
  skin: string,
  hair: string,
  hairStyle: HairStyle,
  accessory: Accessory = 'none',
): PersonPreset => ({
  id,
  label,
  category: 'boys',
  kind: 'person',
  bg,
  skin,
  hair,
  hairStyle,
  accessory,
});
const girl = (
  id: string,
  label: string,
  bg: string,
  skin: string,
  hair: string,
  hairStyle: HairStyle,
  accessory: Accessory = 'none',
): PersonPreset => ({
  id,
  label,
  category: 'girls',
  kind: 'person',
  bg,
  skin,
  hair,
  hairStyle,
  accessory,
});
const animal = (id: string, label: string, bg: string, kind: Animal): AnimalPreset => ({
  id,
  label,
  category: 'animals',
  kind: 'animal',
  bg,
  animal: kind,
});
const flower = (id: string, label: string, bg: string, kind: Flower): FlowerPreset => ({
  id,
  label,
  category: 'flowers',
  kind: 'flower',
  bg,
  flower: kind,
});

export const AVATAR_PRESETS: AvatarPreset[] = [
  boy('b1', 'Boy with short black hair', '#4169e1', SKIN.tan, HAIR.black, 'short'),
  boy('b2', 'Boy with spiky hair and headphones', '#1098ad', SKIN.deep, HAIR.black, 'spiky', 'headphones'),
  boy('b3', 'Boy with blonde side parting', '#0ca678', SKIN.light, HAIR.blonde, 'side'),
  boy('b4', 'Boy with a beard', '#e03131', SKIN.brown, HAIR.brown, 'short', 'beard'),
  boy('b5', 'Boy with curly hair and glasses', '#7048e8', SKIN.fair, HAIR.auburn, 'curly', 'glasses'),

  girl('g1', 'Girl with long brown hair', '#f08c00', SKIN.fair, HAIR.brown, 'long'),
  girl('g2', 'Girl with a hair bun and glasses', '#12b886', SKIN.brown, HAIR.black, 'bun', 'glasses'),
  girl('g3', 'Girl with a ponytail', '#d6336c', SKIN.light, HAIR.blonde, 'ponytail'),
  girl('g4', 'Girl with a headscarf', '#2f9e44', SKIN.tan, HAIR.navy, 'hijab'),
  girl('g5', 'Girl with curly black hair', '#ae3ec9', SKIN.deep, HAIR.black, 'curly'),

  animal('n1', 'Cat', '#f59f00', 'cat'),
  animal('n2', 'Dog', '#1c7ed6', 'dog'),
  animal('n3', 'Fox', '#0b7285', 'fox'),
  animal('n4', 'Panda', '#40c057', 'panda'),
  animal('n5', 'Owl', '#7950f2', 'owl'),

  flower('f1', 'Daisy', '#228be6', 'daisy'),
  flower('f2', 'Sunflower', '#5c940d', 'sunflower'),
  flower('f3', 'Tulip', '#fcc2d7', 'tulip'),
  flower('f4', 'Rose', '#2b8a3e', 'rose'),
  flower('f5', 'Lotus', '#1864ab', 'lotus'),
];

export const PRESET_BY_ID = new Map(AVATAR_PRESETS.map((preset) => [preset.id, preset]));

export const MAX_AVATAR_BYTES = 1024 * 1024;
export const AVATAR_UPLOAD_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};
