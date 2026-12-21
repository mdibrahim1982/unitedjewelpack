// Lets photoStore copy a product's wholesale price when the product moves between a
// folder and its backup (those moves give the product a new id). WholesaleProvider
// registers itself here; without it (tests, public pages) copying is a no-op.
let impl = null;
export const registerWholesale = (i) => {
  impl = i;
};
export const copyWholesale = (pairs) => {
  try {
    if (impl && pairs.length) impl.copy(pairs);
  } catch {
    /* never block a move because of a price copy */
  }
};
