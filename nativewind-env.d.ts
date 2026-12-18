/// <reference types="nativewind/types" />

// For require.context in app/_layout.tsx.
/// <reference types="expo/types" />

// Lets the side-effect CSS import (NativeWind global.css) typecheck under strict.
declare module "*.css";

// Metro resolves image imports to asset sources; expo/types ships no declarations for them.
declare module "*.png" {
  const source: import("react-native").ImageSourcePropType;
  export default source;
}
declare module "*.jpg" {
  const source: import("react-native").ImageSourcePropType;
  export default source;
}
declare module "*.jpeg" {
  const source: import("react-native").ImageSourcePropType;
  export default source;
}
declare module "*.webp" {
  const source: import("react-native").ImageSourcePropType;
  export default source;
}
declare module "*.gif" {
  const source: import("react-native").ImageSourcePropType;
  export default source;
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
