import { setGlobalOptions } from "firebase-functions/v2";

/**
 * Where the functions run: REGION in the install settings (functions/.env.<project>, written by
 * the installer). Keep in sync with VITE_FUNCTIONS_REGION and the rewrites in firebase.json
 * (the installer sets all three).
 */
export const REGION = process.env.REGION || "europe-west1";

// maxInstances caps runaway cost: this is a household app.
setGlobalOptions({ region: REGION, maxInstances: 2, memory: "256MiB" });
