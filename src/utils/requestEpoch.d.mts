export const createRequestEpoch: () => {
  invalidate: () => void;
  capture: () => () => boolean;
};
