export type TapOption = {
    watts: number;
};

export interface ProInCeilingSpeaker {
    id: string;
    name: string;
    description?: string;
    imageUrl?: string;
    sensitivityDb: number;   // 1W/1m (2.83V sensitivity)
    ratedMaxSplDb: number;   // max SPL at 1m (average)
    peakSplDb: number;       // peak SPL at 1m
    maxTapWatts: number;     // highest 70V/100V tap
    tapsWatts: number[];     // available tap settings (W)
    dispersionAngleDeg: number; // Nominal coverage angle in degrees
    directivityQ: number;    // Directivity factor Q
    directivityDI: number;   // Directivity index in dB
    frequencyRange: {        // Frequency response
        low3dB: number;      // -3dB low frequency (Hz)
        high3dB: number;     // -3dB high frequency (Hz)
        low10dB: number;     // -10dB low frequency (Hz)
        high10dB: number;    // -10dB high frequency (Hz)
    };
    powerCapacity: {
        programWatts: number;   // Continuous program power
        pinkNoiseWatts: number; // Continuous pink noise power
    };
    type?: 'coaxial' | 'woofer' | 'pendant';
}

// =============================================================================
// SONANCE PROFESSIONAL SERIES SPEAKERS
// Specifications from CSV (Sonance_Spacing_Calculator_Consolidated.csv)
// CSV values are the canonical source of truth for this application.
// =============================================================================

export const speakers: ProInCeilingSpeaker[] = [
    // -------------------------------------------------------------------------
    // CEILING SPEAKERS
    // -------------------------------------------------------------------------
    {
        // PS-C41RT - 4" In-Ceiling Speaker (CSV: Background Music use case)
        id: "ps-c41rt",
        name: "PS-C41RT 4\" In-Ceiling",
        description: "Compact 4\" coaxial in-ceiling speaker. Ideal for background music applications.",
        sensitivityDb: 87,           // CSV: 87 dB
        ratedMaxSplDb: 102,          // Average SPL @ 1m (estimated from sensitivity + max power)
        peakSplDb: 108,              // Peak SPL @ 1m
        maxTapWatts: 60,             // CSV: Max Power 60W
        tapsWatts: [3.75, 7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 126,     // CSV: 126°
        directivityQ: 6.5,
        directivityDI: 8.1,
        frequencyRange: {
            low3dB: 80,
            high3dB: 20000,
            low10dB: 60,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 60,
            pinkNoiseWatts: 30,
        },
    },
    {
        // PS-C43RT - 4" In-Ceiling Speaker (CSV values)
        id: "ps-c43rt",
        name: "PS-C43RT 4\" In-Ceiling",
        description: "Compact 4\" coaxial in-ceiling speaker with wide dispersion. Excellent for paging/speech applications.",
        sensitivityDb: 85,           // CSV: 85 dB
        ratedMaxSplDb: 103,          // Average SPL @ 1m
        peakSplDb: 109,              // Peak SPL @ 1m
        maxTapWatts: 60,             // CSV: Max Power 60W
        tapsWatts: [3.75, 7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 147,     // CSV: 147°
        directivityQ: 5.0,
        directivityDI: 7.0,
        frequencyRange: {
            low3dB: 75,
            high3dB: 20000,
            low10dB: 57,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 60,
            pinkNoiseWatts: 30,
        },
    },
    {
        // PS-C43RTLP - 4" Low Profile In-Ceiling Speaker (CSV values)
        id: "ps-c43rtlp",
        name: "PS-C43RTLP 4\" Low Profile",
        description: "Low profile 4\" coaxial in-ceiling speaker for shallow ceiling cavities.",
        sensitivityDb: 85,           // CSV: 85 dB
        ratedMaxSplDb: 103,
        peakSplDb: 109,
        maxTapWatts: 60,             // CSV: Max Power 60W
        tapsWatts: [3.75, 7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 147,     // CSV: 147°
        directivityQ: 5.0,
        directivityDI: 7.0,
        frequencyRange: {
            low3dB: 75,
            high3dB: 20000,
            low10dB: 57,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 60,
            pinkNoiseWatts: 30,
        },
    },
    {
        // PS-C61RT - 6.5" In-Ceiling Speaker (CSV values)
        id: "ps-c61rt",
        name: "PS-C61RT 6.5\" In-Ceiling",
        description: "6.5\" coaxial in-ceiling speaker. Great for foreground music applications.",
        sensitivityDb: 91,           // CSV: 91 dB
        ratedMaxSplDb: 111,          // Average SPL @ 1m
        peakSplDb: 117,              // Peak SPL @ 1m
        maxTapWatts: 100,            // CSV: Max Power 100W
        tapsWatts: [6.25, 12.5, 25, 50, 100],
        imageUrl: "",
        dispersionAngleDeg: 117,     // CSV: 117°
        directivityQ: 6.5,
        directivityDI: 8.1,
        frequencyRange: {
            low3dB: 65,
            high3dB: 20000,
            low10dB: 49,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 100,
            pinkNoiseWatts: 50,
        },
    },
    {
        // PS-C63RT - 6.5" In-Ceiling Speaker (CSV values)
        id: "ps-c63rt",
        name: "PS-C63RT 6.5\" In-Ceiling",
        description: "6.5\" coaxial in-ceiling speaker with high output. Balanced frequency response for most applications.",
        sensitivityDb: 88,           // CSV: 88 dB
        ratedMaxSplDb: 109,          // Average SPL @ 1m
        peakSplDb: 115,              // Peak SPL @ 1m
        maxTapWatts: 120,            // CSV: Max Power 120W
        tapsWatts: [7.5, 15, 30, 60, 120],
        imageUrl: "",
        dispersionAngleDeg: 123,     // CSV: 123°
        directivityQ: 6.5,
        directivityDI: 8.1,
        frequencyRange: {
            low3dB: 65,
            high3dB: 20000,
            low10dB: 49,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 120,
            pinkNoiseWatts: 60,
        },
    },
    {
        // PS-C63RTLP - 6.5" Low Profile In-Ceiling Speaker (CSV values)
        id: "ps-c63rtlp",
        name: "PS-C63RTLP 6.5\" Low Profile",
        description: "Low profile 6.5\" coaxial in-ceiling speaker for shallow ceiling cavities.",
        sensitivityDb: 88,           // CSV: 88 dB
        ratedMaxSplDb: 109,
        peakSplDb: 115,
        maxTapWatts: 120,            // CSV: Max Power 120W
        tapsWatts: [7.5, 15, 30, 60, 120],
        imageUrl: "",
        dispersionAngleDeg: 123,     // CSV: 123°
        directivityQ: 6.5,
        directivityDI: 8.1,
        frequencyRange: {
            low3dB: 65,
            high3dB: 20000,
            low10dB: 49,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 120,
            pinkNoiseWatts: 60,
        },
    },
    {
        // PS-C83RT - 8" In-Ceiling Speaker (CSV values)
        id: "ps-c83rt",
        name: "PS-C83RT 8\" In-Ceiling",
        description: "High output 8\" coaxial in-ceiling speaker. Maximum bass extension and SPL capability.",
        sensitivityDb: 88,           // CSV: 88 dB
        ratedMaxSplDb: 110,          // Average SPL @ 1m
        peakSplDb: 116,              // Peak SPL @ 1m
        maxTapWatts: 160,            // CSV: Max Power 160W
        tapsWatts: [10, 20, 40, 80, 160],
        imageUrl: "",
        dispersionAngleDeg: 100,     // CSV: 100°
        directivityQ: 7.6,
        directivityDI: 8.8,
        frequencyRange: {
            low3dB: 55,
            high3dB: 20000,
            low10dB: 41,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 160,
            pinkNoiseWatts: 80,
        },
    },

    // -------------------------------------------------------------------------
    // PENDANT SPEAKERS
    // -------------------------------------------------------------------------
    {
        // PS-P43T - 4" Pendant Speaker (CSV values)
        id: "ps-p43t",
        name: "PS-P43T 4\" Pendant",
        type: "pendant",
        description: "4\" pendant speaker for open ceiling applications.",
        sensitivityDb: 84,           // CSV: 84 dB
        ratedMaxSplDb: 102,
        peakSplDb: 108,
        maxTapWatts: 60,             // CSV: Max Power 60W
        tapsWatts: [3.75, 7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 120,     // CSV: 120°
        directivityQ: 6.5,
        directivityDI: 8.1,
        frequencyRange: {
            low3dB: 80,
            high3dB: 20000,
            low10dB: 60,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 60,
            pinkNoiseWatts: 30,
        },
    },
    {
        // PS-P63T - 6.5" Pendant Speaker (CSV values)
        id: "ps-p63t",
        name: "PS-P63T 6.5\" Pendant",
        type: "pendant",
        description: "6.5\" pendant speaker with extended bass for open ceiling applications.",
        sensitivityDb: 85,           // CSV: 85 dB
        ratedMaxSplDb: 106,
        peakSplDb: 112,
        maxTapWatts: 120,            // CSV: Max Power 120W
        tapsWatts: [7.5, 15, 30, 60, 120],
        imageUrl: "",
        dispersionAngleDeg: 115,     // CSV: 115°
        directivityQ: 6.5,
        directivityDI: 8.1,
        frequencyRange: {
            low3dB: 70,
            high3dB: 20000,
            low10dB: 52,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 120,
            pinkNoiseWatts: 60,
        },
    },
    {
        // PS-P83T - 8" Pendant Speaker (CSV values)
        id: "ps-p83t",
        name: "PS-P83T 8\" Pendant",
        type: "pendant",
        description: "8\" pendant speaker with maximum output for open ceiling applications.",
        sensitivityDb: 87,           // CSV: 87 dB
        ratedMaxSplDb: 109,
        peakSplDb: 115,
        maxTapWatts: 160,            // CSV: Max Power 160W
        tapsWatts: [10, 20, 40, 80, 160],
        imageUrl: "",
        dispersionAngleDeg: 107,     // CSV: 107°
        directivityQ: 7.0,
        directivityDI: 8.5,
        frequencyRange: {
            low3dB: 60,
            high3dB: 20000,
            low10dB: 45,
            high10dB: 25000,
        },
        powerCapacity: {
            programWatts: 160,
            pinkNoiseWatts: 80,
        },
    },

    // -------------------------------------------------------------------------
    // WOOFERS (for bass augmentation - not coverage-capable)
    // -------------------------------------------------------------------------
    {
        // PS-C83RWT - 8" In-Ceiling Woofer (CSV values)
        id: "ps-c83rwt",
        name: "PS-C83RWT 8\" In-Ceiling Woofer",
        type: "woofer",
        description: "8\" in-ceiling woofer for distributed bass augmentation. Omnidirectional low-frequency coverage.",
        sensitivityDb: 93,           // CSV: 93 dB
        ratedMaxSplDb: 116,
        peakSplDb: 122,
        maxTapWatts: 200,            // CSV: Max Power 200W
        tapsWatts: [12.5, 25, 50, 100, 200],
        imageUrl: "",
        dispersionAngleDeg: 180,     // CSV: 180° (omnidirectional for LF)
        directivityQ: 2.0,           // Nearly omnidirectional
        directivityDI: 3.0,
        frequencyRange: {
            low3dB: 45,
            high3dB: 200,
            low10dB: 35,
            high10dB: 250,
        },
        powerCapacity: {
            programWatts: 200,
            pinkNoiseWatts: 100,
        },
    },
    {
        // PS-P83WT - 8" Pendant Woofer (CSV values)
        id: "ps-p83wt",
        name: "PS-P83WT 8\" Pendant Woofer",
        type: "woofer",
        description: "8\" pendant woofer for distributed bass augmentation in open ceiling spaces.",
        sensitivityDb: 87,           // CSV: 87 dB
        ratedMaxSplDb: 110,
        peakSplDb: 116,
        maxTapWatts: 200,            // CSV: Max Power 200W
        tapsWatts: [12.5, 25, 50, 100, 200],
        imageUrl: "",
        dispersionAngleDeg: 180,     // CSV: 180° (omnidirectional for LF)
        directivityQ: 2.0,
        directivityDI: 3.0,
        frequencyRange: {
            low3dB: 40,
            high3dB: 200,
            low10dB: 30,
            high10dB: 250,
        },
        powerCapacity: {
            programWatts: 200,
            pinkNoiseWatts: 100,
        },
    },
];

export const getSpeakerById = (id: string): ProInCeilingSpeaker | undefined =>
    speakers.find((s) => s.id === id);

/**
 * Get speakers that are coverage-capable (ceiling + pendant types, not woofers)
 */
export const getCoverageSpeakers = (): ProInCeilingSpeaker[] =>
    speakers.filter((s) => s.type !== "woofer");

/**
 * Get only woofer speakers
 */
export const getWooferSpeakers = (): ProInCeilingSpeaker[] =>
    speakers.filter((s) => s.type === "woofer");

/**
 * Check if a speaker is a pendant type
 */
export const isPendantSpeaker = (speaker: ProInCeilingSpeaker): boolean =>
    speaker.type === "pendant";
