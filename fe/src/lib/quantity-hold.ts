type Schedule = (callback: () => void, delay: number) => () => void;

const scheduleTimeout: Schedule = (callback, delay) => {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
};

export function startQuantityHold(step: () => boolean, schedule: Schedule = scheduleTimeout): () => void {
  const delays = [240, 200, 165, 135, 110];
  let repeats = 0;
  let stopped = false;
  let cancelTimer = schedule(repeat, 400);

  function repeat() {
    if (stopped || !step() || stopped) return;
    cancelTimer = schedule(repeat, delays[repeats] ?? 90);
    repeats += 1;
  }

  return () => {
    stopped = true;
    cancelTimer();
  };
}
