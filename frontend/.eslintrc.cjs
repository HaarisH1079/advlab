module.exports = {
  root: true,
  env: { browser: true, es2022: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  plugins: ['react'],
  extends: ['eslint:recommended', 'plugin:react/recommended', 'plugin:react/jsx-runtime'],
  settings: { react: { version: '18.3' } },
  rules: { 'react/prop-types': 'off', 'react/no-unescaped-entities': 'off', 'no-empty': 'off' },
};
