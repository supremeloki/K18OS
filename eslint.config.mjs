import js from '@eslint/js';

// The canonical sources are plain browser scripts (plus CommonJS tests and a
// Vercel function). There is no bundler-level type checking, so the linter is
// the only static gate: it looks for real defects (undeclared globals, dead
// code, duplicate keys, case fallthrough), not for a house style.
export default [
  {
    ignores: ['node_modules/**', 'public/**', 'artifacts/**', 'docs/**']
  },
  {
    files: ['source-snapshot/*.js'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        window: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        navigator: 'readonly',
        location: 'readonly',
        performance: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        requestIdleCallback: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
        Request: 'readonly',
        Headers: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        Blob: 'readonly',
        File: 'readonly',
        FormData: 'readonly',
        AbortController: 'readonly',
        Intl: 'readonly',
        matchMedia: 'readonly',
        CustomEvent: 'readonly',
        Event: 'readonly',
        KeyboardEvent: 'readonly',
        HTMLElement: 'readonly',
        Node: 'readonly',
        NodeList: 'readonly',
        CSS: 'readonly',
        caches: 'readonly',
        indexedDB: 'readonly',
        Notification: 'readonly',
        module: 'readonly',
        self: 'readonly',
        serviceWorker: 'readonly',
        signOut: 'readonly',
        crypto: 'readonly',
        btoa: 'readonly',
        AbortSignal: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        ResizeObserver: 'readonly',
        MutationObserver: 'readonly',
        IntersectionObserver: 'readonly',
        HTMLSelectElement: 'readonly',
        Element: 'readonly',
        Image: 'readonly',
        require: 'readonly'
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      // The app is one large IIFE and a handful of unused parameters are kept
      // for call-site symmetry; that is not a defect worth failing a release.
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'all', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-prototype-builtins': 'off',
      // Ratchets, not targets: these are the measured ceilings of today's files.
      // app.js is 3,439 code lines (comments and blanks excluded, measured by this
      // rule) after the storage seam took the last direct localStorage calls out of
      // it, so 3,450 is the real headroom. A new ~250-line function or a 3,500-line
      // module fails the build, and the number may only go down as the shell is
      // split further.
      'max-lines': ['error', { max: 3450, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 240, skipBlankLines: true, skipComments: true }],
      // 60 is the measured ceiling of the worst engine function; the three form
      // handlers above it carry an explicit disable with the reason and the plan.
      complexity: ['error', 60]
    }
  },
  {
    files: ['source-snapshot/tests/**/*.cjs', 'tests/**/*.cjs', 'tools/**/*.cjs'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'readonly',
        exports: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        queueMicrotask: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        URL: 'readonly',
        // page.evaluate/route callbacks run in the browser, where these exist.
        window: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        navigator: 'readonly',
        performance: 'readonly',
        PerformanceObserver: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        requestIdleCallback: 'readonly',
        getComputedStyle: 'readonly',
        matchMedia: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
        Request: 'readonly',
        Headers: 'readonly',
        AbortController: 'readonly',
        AbortSignal: 'readonly',
        Intl: 'readonly',
        CustomEvent: 'readonly',
        Event: 'readonly',
        KeyboardEvent: 'readonly',
        HTMLElement: 'readonly',
        Node: 'readonly',
        NodeList: 'readonly',
        caches: 'readonly',
        location: 'readonly',
        Notification: 'readonly',
        module: 'readonly',
        self: 'readonly',
        Image: 'readonly'
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'all', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  },
  {
    files: ['api/**/*.js', 'tests/**/*.js'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        URL: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        crypto: 'readonly'
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'all', caughtErrorsIgnorePattern: '^_' }]
    }
  }
];
