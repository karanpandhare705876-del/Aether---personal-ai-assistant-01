import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "node_modules/**/*", ".aether-*/**/*"],
  },
  {
    files: ["**/*.rules"],
    ...firebaseRulesPlugin.configs["flat/recommended"],
  },
];
