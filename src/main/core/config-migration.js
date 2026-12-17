import { CUSTOM_AVATAR_PREFIX } from '../constants/app.js';

const MERGED_SECTIONS = [
  'killCombo',
  'homeCombo',
  'optimize',
  'trophies',
  'appearance',
  'authWindow',
];

const mergeWithDefaults = (savedConfig, defaultConfig) => {
  const mergedSections = Object.fromEntries(
    MERGED_SECTIONS.map((section) => [
      section,
      { ...defaultConfig[section], ...(savedConfig[section] ?? {}) },
    ]),
  );
  return {
    ...defaultConfig,
    ...savedConfig,
    ...mergedSections,
    systems: Array.isArray(savedConfig.systems) ? savedConfig.systems : defaultConfig.systems,
  };
};

const withMissingCatalogEmulators = (systems, catalogSystems) => {
  let hasChanged = false;
  const nextSystems = systems.map((system) => {
    const catalogSystem = catalogSystems.find((candidate) => candidate.id === system.id);
    if (!catalogSystem) return system;
    const missingEmulators = catalogSystem.emulators.filter(
      (emulator) => !system.emulators.some((existing) => existing.id === emulator.id),
    );
    if (!missingEmulators.length) return system;
    hasChanged = true;
    return { ...system, emulators: [...system.emulators, ...missingEmulators] };
  });
  return { systems: nextSystems, hasChanged };
};

const isMissingBundledAvatar = (avatar, avatarFileNames) =>
  Boolean(avatar) && !avatar.startsWith(CUSTOM_AVATAR_PREFIX) && !avatarFileNames.includes(avatar);

const pickFallbackAvatar = (defaultAvatar, avatarFileNames) =>
  avatarFileNames.includes(defaultAvatar) ? defaultAvatar : (avatarFileNames[0] ?? '');

export const migrateConfig = ({
  savedConfig,
  defaultConfig,
  catalogSystems,
  pcSystem,
  avatarFileNames,
}) => {
  if (!savedConfig) return { config: defaultConfig, hasChanged: true };

  const mergedConfig = mergeWithDefaults(savedConfig, defaultConfig);
  const catalogResult = withMissingCatalogEmulators(mergedConfig.systems, catalogSystems);
  const hasStaleAvatar = isMissingBundledAvatar(mergedConfig.avatar, avatarFileNames);
  const isPcLike = (system) =>
    system?.id === pcSystem.id ||
    system?.id === 'windows' ||
    system?.native === true ||
    (typeof system?.name === 'string' && /PC\s*\(Windows\)/i.test(system.name));
  const hasPcSystem = catalogResult.systems.some((system) => system.id === pcSystem.id);

  let pcSystemNormalized = false;
  const baseSystems = hasPcSystem ? catalogResult.systems : [...catalogResult.systems, pcSystem];
  const normalizedSystems = [];
  let seenPc = false;
  for (const system of baseSystems) {
    if (!isPcLike(system)) {
      normalizedSystems.push(system);
      continue;
    }
    // merge any legacy "windows"/PC entry into the single canonical PC system
    if (seenPc) { pcSystemNormalized = true; continue; }
    seenPc = true;
    const next = {
      ...system,
      id: pcSystem.id,
      native: true,
      bios: false,
      name: pcSystem.name,
      shortName: pcSystem.shortName,
      color: pcSystem.color,
      extensions: Array.isArray(system.extensions) ? system.extensions : pcSystem.extensions,
    };
    if (JSON.stringify(next) !== JSON.stringify(system)) pcSystemNormalized = true;
    normalizedSystems.push(next);
  }
  if (!seenPc) {
    normalizedSystems.push(pcSystem);
    pcSystemNormalized = true;
  }

  const config = {
    ...mergedConfig,
    avatar: hasStaleAvatar
      ? pickFallbackAvatar(defaultConfig.avatar, avatarFileNames)
      : mergedConfig.avatar,
    systems: normalizedSystems,
  };

  return { config, hasChanged: catalogResult.hasChanged || hasStaleAvatar || !hasPcSystem || pcSystemNormalized };
};
