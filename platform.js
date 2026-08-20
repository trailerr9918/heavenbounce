/*
  platform.js
  Handles platform types, behavior rules, and platform creation.
  NO physics or rendering – only definitions and logic.
*/

export const PLATFORM_TYPES = {
    ICE: "ice",
    ROCKY: "rocky",
    REGULAR: "regular",
    TIMED: "timed",
    DEAD: "dead"
};

// Assign each filename to its platform type
export const PLATFORM_MAP = {
    "1.png": PLATFORM_TYPES.ICE,
    "2.png": PLATFORM_TYPES.ROCKY,
    "6.png": PLATFORM_TYPES.REGULAR,
    "7.png": PLATFORM_TYPES.TIMED,
    "9.png": PLATFORM_TYPES.DEAD
};

// === PLATFORM BEHAVIOR DEFINITIONS ===
// These rules are EXACTLY what you described
export const PLATFORM_BEHAVIOR = {

    ice: {
        image: "1.png",
        speedMultiplier: 0.5,       // Half horizontal movement
        bounceMultiplier: 0.5,      // Half bounce height
        permanent: true,
        breakOnBounce: false,
        timeLimit: null,            // No timer
        lethal: false
    },

    rocky: {
        image: "2.png",
        permanent: false,
        breakOnBounce: true,        // Breaks after 1 bounce
        dropAfterBreak: true,       // Falls downward
        timeLimit: null,
        speedMultiplier: 1,
        bounceMultiplier: 1,
        lethal: false
    },

    regular: {
        image: "6.png",
        permanent: true,
        breakOnBounce: false,
        timeLimit: null,
        speedMultiplier: 1,
        bounceMultiplier: 1,
        unlimitedDribble: true,
        lethal: false
    },

    timed: {
        image: "7.png",
        permanent: false,
        timeLimit: 2000,            // 2 seconds
        shakeWarningAt: 1500,       // Shake at 1.5 secs
        breakOnBounce: false,
        speedMultiplier: 1,
        bounceMultiplier: 1,
        lethal: false
    },

    dead: {
        image: "9.png",
        permanent: true,
        breakOnBounce: false,
        lethal: true,               // Stops motion
        allowEscapeJump: true,      // One chance to jump
        speedMultiplier: 0,
        bounceMultiplier: 0,
        timeLimit: null
    }
};


// === FACTORY FUNCTION ===
// Creates a platform with its type and behavior attached.
//
export function createPlatform(imageFile, x, y, width, height) {
    const type = PLATFORM_MAP[imageFile];
    const behavior = PLATFORM_BEHAVIOR[type];

    return {
        x,
        y,
        width,
        height,
        image: imageFile,
        type,
        behavior,
        touched: false,
        timeOnPlatform: 0,
        broken: false
    };
}
