export function bindContentState(scope, names) {
  const state = Object.create(null);
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(scope, name)) {
      throw new Error(`内容模块重复注册绑定：${name}`);
    }
    state[name] = undefined;
    Object.defineProperty(scope, name, {
      enumerable: true,
      get: () => state[name],
      set: (value) => {
        state[name] = value;
      },
    });
  }
  return state;
}

export function initializeContentModules(modules) {
  const steps = Object.values(modules)
    .flatMap((module) => module.initializers)
    .sort((left, right) => left.order - right.order);
  for (const step of steps) step.run();
}
