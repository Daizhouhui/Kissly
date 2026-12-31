jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native');

  const useSharedValue = (init) => {
    const shared = { value: init };
    shared.set = (next) => {
      shared.value = next;
    };
    return shared;
  };

  const Animated = {
    View: RN.View,
    Text: RN.Text,
    FlatList: RN.FlatList,
    createAnimatedComponent: (component) => component,
  };

  const interpolate = (value, input, output, extrapolate) => {
    const [inputStart, inputEnd] = input;
    if (extrapolate === 'clamp' && value <= inputStart) return output[0];
    if (extrapolate === 'clamp' && value >= inputEnd) return output[1];
    const progress = (value - inputStart) / (inputEnd - inputStart || 1);
    return output[0] + (output[1] - output[0]) * progress;
  };

  return {
    ...Animated,
    default: Animated,
    Animated,
    useSharedValue,
    makeMutable: useSharedValue,
    useAnimatedStyle: (factory) => factory(),
    useAnimatedScrollHandler: (handlers) => handlers,
    interpolate,
    runOnJS: (callback) => callback,
    withTiming: (value, _config, callback) => {
      callback?.(true);
      return value;
    },
    cancelAnimation: () => undefined,
  };
});
