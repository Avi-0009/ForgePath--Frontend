/** An identity is unique for every invalidation, even after A -> B -> A. */
export const createRequestEpoch = () => {
  let generation = 0;
  return {
    invalidate: () => { generation += 1; },
    capture: () => {
      const captured = generation;
      return () => captured === generation;
    },
  };
};
