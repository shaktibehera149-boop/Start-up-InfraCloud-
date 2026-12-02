import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const eslintConfig = [
  {
    ignores: [".next/", "next-env.d.ts", "node_modules/", "dist/"],
  },
  ...coreWebVitals,
  ...typescript,
  {
    // Vendored shadcn/ui sources are kept as upstream and are not part of the
    // InfraCloud product code. The React Compiler lint rules flag patterns
    // inside them that we do not own.
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
    },
  },
];

export default eslintConfig;
