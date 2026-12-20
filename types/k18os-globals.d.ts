// Ambient declarations for the runtime globals K18OS publishes on `window`.
//
// Every module is a classic script (an IIFE) that freezes its API under a K18*
// name; the shell reads those names instead of importing. TypeScript needs the
// list to check a file in isolation. The declarations stay `any` on purpose:
// they are the boundary between modules, and the module-internal code is what
// `tsc --checkJs` is here to verify. When a module grows JSDoc typedefs for its
// public surface, replace its `any` here with the real shape.
//
// `declare var` covers `globalThis.K18*` (some UMD modules read the root that
// way); the `Window` interface covers `window.K18*`. Both refer to the same
// properties at runtime.
declare var K18AppViews: any;
declare var K18Charts: any;
declare var K18Core: any;
declare var K18Data: any;
declare var K18Execution: any;
declare var K18GlassFold: any;
declare var K18LifeDomains: any;
declare var K18ModalSections: any;
declare var K18NotificationsUI: any;
declare var K18OS: any;
declare var K18Persistence: any;
declare var K18Plans: any;
declare var K18ProjectEngine: any;
declare var K18Search: any;
declare var K18SettingsUI: any;
declare var K18Shell: any;
declare var K18Splash: any;
declare var K18Storage: any;
declare var K18Time: any;
declare var K18UI: any;
declare var K18View: any;
declare var K18Views: any;
declare var __k18osReady: any;

interface Window {
  K18AppViews: any;
  K18Charts: any;
  K18Core: any;
  K18Data: any;
  K18Execution: any;
  K18GlassFold: any;
  K18LifeDomains: any;
  K18ModalSections: any;
  K18NotificationsUI: any;
  K18OS: any;
  K18Persistence: any;
  K18Plans: any;
  K18ProjectEngine: any;
  K18Search: any;
  K18SettingsUI: any;
  K18Shell: any;
  K18Splash: any;
  K18Storage: any;
  K18Time: any;
  K18UI: any;
  K18View: any;
  K18Views: any;
  __k18osReady?: any;
}
