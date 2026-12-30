/**
 * Player 测试专用：react-native-reanimated / react-native-gesture-handler 的
 * Jest 替身。真实模块在无原生运行时的测试环境会加载 worklets 原生模块崩溃；
 * 这里只保留源码侧调用的最小 API 面，行为断言以渲染与状态为准。
 * 仅作用于 player 测试工程，不影响 core/components 套件。
 */
jest.mock('react-native-reanimated', () => {
  const RN = jest.requireActual('react-native');
  const useSharedValue = (init) => {
    const sv = { value: init };
    sv.set = (next) => {
      sv.value = next;
    };
    return sv;
  };
  const Animated = {
    View: RN.View,
    Text: RN.Text,
    createAnimatedComponent: (component) => component,
  };
  const easingFns = ['linear', 'quad', 'cubic', 'sin', 'exp', 'circle', 'bezier', 'steps'];
  const Easing = Object.fromEntries(easingFns.map((name) => [name, {}]));
  for (const modifier of ['in', 'out', 'inOut']) {
    Easing[modifier] = (fn) => fn;
  }
  return {
    ...Animated,
    default: Animated,
    Animated,
    Easing,
    useSharedValue,
    useAnimatedStyle: (fn) => fn(),
    useDerivedValue: (fn) => ({ value: fn() }),
    useAnimatedProps: (fn) => fn(),
    runOnJS: (fn) => fn,
    withTiming: (value) => value,
    withSpring: (value) => value,
    withDelay: (_delay, value) => value,
    cancelAnimation: () => undefined,
  };
});

jest.mock('react-native-gesture-handler', () => {
  const RN = jest.requireActual('react-native');
  const registry = { current: null };
  if (typeof globalThis !== 'undefined') {
    globalThis.__playerGestureRegistry = registry;
  }

  const CHAINABLE_METHODS = [
    'onBegin',
    'onStart',
    'onUpdate',
    'onEnd',
    'onCancel',
    'onFinalize',
    'onTouchesDown',
    'onTouchesUp',
    'onTouchesMove',
  ];

  const CONFIG_METHODS = [
    'enabled',
    'minDuration',
    'maxDistance',
    'numberOfPointers',
    'maxDuration',
    'maxDelay',
    'numberOfTaps',
    'simultaneousWithExternalGesture',
    'requireExternalGestureToFail',
    'runOnJS',
  ];

  function createGesture() {
    const handlers = {};
    const config = {};
    const api = { handlers, config, children: [] };
    for (const method of CHAINABLE_METHODS) {
      api[method] = (callback) => {
        handlers[method] = callback;
        return api;
      };
    }
    for (const method of CONFIG_METHODS) {
      // 记录配置项（含 runOnJS），不吞掉，供回归断言读取。
      api[method] = (value) => {
        config[method] = value;
        return api;
      };
    }
    return api;
  }

  function compose(...gestures) {
    return { handlers: {}, config: {}, children: gestures };
  }

  return {
    GestureHandlerRootView: RN.View,
    GestureDetector: ({ gesture, children }) => {
      registry.current = gesture;
      return children;
    },
    Gesture: {
      Pan: createGesture,
      Tap: createGesture,
      LongPress: createGesture,
      Exclusive: compose,
      Simultaneous: compose,
    },
  };
});
