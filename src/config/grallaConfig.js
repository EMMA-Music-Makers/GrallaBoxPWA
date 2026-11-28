export const GRALLA_CONFIG_STORAGE_KEY = 'grallabox.grallaConfig.v1';

export const GRALLA_CONFIG_DEFAULTS = Object.freeze({
  pressDelta: 30,
  releaseDelta: 15,
  maxPressureScale: 20000,
  softPotMax: 4096,
  touchRest: null
});

export function createDefaultGrallaConfig() {
  return { ...GRALLA_CONFIG_DEFAULTS };
}

export function validateGrallaConfig(config) {
  if (!config || typeof config !== 'object') {
    throw new Error('La configuració de la Gralla no és vàlida.');
  }

  const touchRest = config.touchRest == null ? null : config.touchRest;
  if (touchRest !== null && !Array.isArray(touchRest)) {
    throw new Error('El calibratge de repòs ha de ser una llista de 12 lectures.');
  }

  const result = {
    pressDelta: config.pressDelta,
    releaseDelta: config.releaseDelta,
    maxPressureScale: config.maxPressureScale,
    softPotMax: config.softPotMax,
    touchRest: touchRest === null ? null : [...touchRest]
  };

  for (const key of ['pressDelta', 'releaseDelta', 'maxPressureScale', 'softPotMax']) {
    if (!Number.isFinite(result[key]) || result[key] <= 0) {
      throw new Error(`El valor de ${key} ha de ser un nombre superior a zero.`);
    }
  }

  if (
    result.touchRest !== null &&
    (result.touchRest.length !== 12 || result.touchRest.some((value) => !Number.isFinite(value)))
  ) {
    throw new Error('El calibratge de repòs ha de contenir 12 lectures vàlides.');
  }

  return result;
}

export function loadGrallaConfig() {
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage no està disponible en aquest entorn.');
  }

  const stored = localStorage.getItem(GRALLA_CONFIG_STORAGE_KEY);
  if (stored === null) return createDefaultGrallaConfig();

  let parsed;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error('No s’ha pogut llegir la configuració desada de la Gralla.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('La configuració desada de la Gralla té un format invàlid.');
  }

  return validateGrallaConfig({
    pressDelta: parsed.pressDelta ?? GRALLA_CONFIG_DEFAULTS.pressDelta,
    releaseDelta: parsed.releaseDelta ?? GRALLA_CONFIG_DEFAULTS.releaseDelta,
    maxPressureScale: parsed.maxPressureScale ?? GRALLA_CONFIG_DEFAULTS.maxPressureScale,
    softPotMax: parsed.softPotMax ?? GRALLA_CONFIG_DEFAULTS.softPotMax,
    touchRest: parsed.touchRest ?? null
  });
}

export function saveGrallaConfig(config) {
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage no està disponible en aquest entorn.');
  }

  const validated = validateGrallaConfig(config);
  localStorage.setItem(GRALLA_CONFIG_STORAGE_KEY, JSON.stringify(validated));
  return validated;
}
