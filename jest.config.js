/** Jest setup: TypeScript tests via ts-jest, compiled to CommonJS for Jest. */
export default {
  testEnvironment: "node",
  roots: ["<rootDir>/shared", "<rootDir>/server"],
  testMatch: ["**/__tests__/**/*.test.ts"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "tsconfig.test.json" }],
  },
  moduleNameMapper: {
    "^@shared/(.*)$": "<rootDir>/shared/$1",
    // ESM-style relative imports ("./x.js") point at the TypeScript file.
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
};
