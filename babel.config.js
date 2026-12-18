module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo auto-injects react-native-worklets/plugin (Reanimated
    // 4's worklet compiler) because react-native-worklets is installed.
    presets: [
      ["babel-preset-expo", { jsxImportSource: "nativewind" }],
      "nativewind/babel",
    ],
  };
};
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
