'use strict';

// One door to local storage.
//
// Why this file exists: the shell, the settings screen and the diagnostics each
// reached for `localStorage` with their own string literals, so the set of keys a
// release owns was spread over three files and nothing could list it. A typo in a
// key looked exactly like a first run, and "is storage usable?" was answered by a
// try/catch at each call site. Here the keys are a frozen registry, every access
// goes through one wrapper that degrades instead of throwing, and the schema
// version gets written once at start-up so a future migration has a place to run.
//
// It does not own the workspace: `Data.createLocalStore` still parses and
// normalises records. This module owns the *bytes* and the key names.
(() => {
  // Every key this release reads or writes. `legacy` entries are read once and
  // then dropped by the shell; they exist so old installs keep their data.
  const KEYS = Object.freeze({
    state: 'k18os.v4',
    legacyState: 'k18os.v3',
    recovery: 'k18os.recovery.raw.v1',
    tombstones: 'k18os.deleted-records.v1',
    cloudKey: 'k18os.cloud-key.v1',
    provenance: 'k18os.last-cloud-write.v1',
    checkins: 'k18os.daily-checkins.v1',
    theme: 'k18os-theme',
    themeUpdated: 'k18os-theme-updated',
    settings: 'k18os.settings.v1',
    notifications: 'k18os.notifications.v1',
    notificationPrefs: 'k18os.notification-preferences.v1',
    schemaVersion: 'k18os.storage-version.v1'
  });

  // Keys that used to be mirrored to the cloud as separate records. They are
  // cleared on sign-out, so they have to be listed in one place.
  const CLOUD_MIRRORED_KEYS = Object.freeze([
    KEYS.notifications,
    KEYS.notificationPrefs,
    KEYS.checkins,
    KEYS.tombstones,
    KEYS.theme,
    KEYS.themeUpdated,
    KEYS.settings
  ]);

  // Bump when a stored shape changes. Version 1 is "the keys above, as written
  // by 6.1.6"; there is no older shape to convert, so the migration table is
  // empty and the version is still recorded, which is what makes the next one
  // possible.
  const SCHEMA_VERSION = 1;
  const KEY_VALUES = new Set(Object.values(KEYS));

  function backend() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  }

  function keyOf(name) {
    const key = KEYS[name];
    if (!key) throw new Error('K18Storage: unknown key "' + name + '"');
    return key;
  }

  function get(name) {
    try {
      return raw(keyOf(name));
    } catch {
      return null;
    }
  }

  // A full disk or a private window is a condition, not a crash: the caller
  // decides whether the write matters, so the seam reports it as `false`.
  function set(name, value) {
    try {
      return setRaw(keyOf(name), value);
    } catch {
      return false;
    }
  }

  function remove(name) {
    try {
      return removeRaw(keyOf(name));
    } catch {
      return false;
    }
  }

  // The seam owns the bytes and the key names; it does not parse them. Shapes
  // belong to data-layer.js, which already validates every record it reads.

  // Same door, for the two loops that walk a list of keys (legacy migration and
  // sign-out cleanup). The key is still validated against the registry, so a
  // literal that is not listed in this file is a programming error, not a read.
  function raw(key) {
    if (!KEY_VALUES.has(key)) throw new Error('K18Storage: unregistered key "' + key + '"');
    try {
      const store = backend();
      return store ? store.getItem(key) : null;
    } catch {
      return null;
    }
  }

  // Writes by full key, for the two loops that copy a known key list between a
  // snapshot and storage. Validated like raw(), so no unregistered literal can be
  // written by accident.
  function setRaw(key, value) {
    if (!KEY_VALUES.has(key)) throw new Error('K18Storage: unregistered key "' + key + '"');
    try {
      const store = backend();
      if (!store) return false;
      store.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function removeRaw(key) {
    if (!KEY_VALUES.has(key)) throw new Error('K18Storage: unregistered key "' + key + '"');
    try {
      const store = backend();
      if (!store) return false;
      store.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  // Record the shape we are writing so a later release can migrate it. Returns
  // the version that was stored before this call, which is what a migration
  // would branch on.
  function migrate() {
    const previous = Number(get('schemaVersion'));
    if (!Number.isFinite(previous) || previous < 0) set('schemaVersion', String(SCHEMA_VERSION));
    else if (previous < SCHEMA_VERSION) set('schemaVersion', String(SCHEMA_VERSION));
    return { from: Number.isFinite(previous) ? previous : 0, to: SCHEMA_VERSION };
  }

  // Adapters for the two record stores that already take an injected backend.
  function asBackend() {
    return {
      getItem: key => {
        try {
          const store = backend();
          return store ? store.getItem(key) : null;
        } catch {
          return null;
        }
      },
      setItem: (key, value) => {
        try {
          const store = backend();
          if (store) store.setItem(key, value);
        } catch {}
      },
      removeItem: key => {
        try {
          const store = backend();
          if (store) store.removeItem(key);
        } catch {}
      }
    };
  }

  window.K18Storage = {
    KEYS,
    CLOUD_MIRRORED_KEYS,
    asBackend,
    get,
    migrate,
    raw,
    remove,
    removeRaw,
    set,
    setRaw
  };
})();
