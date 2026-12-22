// J1: the kill streak as nine flames in three groups; each full group is one multiplier step.
export const FLAMES = 9;
export const litFlames = (streak) => Math.max(0, Math.min(FLAMES, Math.floor(streak || 0)));
const STEP_RATES = [1, 1.19, 1.41]; // the step to x2, x3, x4
export const stepRate = (combo) => STEP_RATES[Math.max(0, Math.min(2, (combo || 2) - 2))];
