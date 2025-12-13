export type TapOption = {
    watts: number;
};

export interface ProInCeilingSpeaker {
    id: string;
    name: string;
    description?: string;
    imageUrl?: string;
    sensitivityDb: number;   // 1W/1m
    ratedMaxSplDb: number;   // max SPL at 1m
    maxTapWatts: number;     // highest 70V/100V tap
    tapsWatts: number[];     // available tap settings (W)
    dispersionAngleDeg: number; // Total conical dispersion angle in degrees
    type?: 'coaxial' | 'woofer';
}

export const speakers: ProInCeilingSpeaker[] = [
    {
        id: "ps-c43rt",
        name: "PS-C43RT 4\" In-Ceiling",
        description: "Compact 4\" coaxial in-ceiling loudspeaker for limited depth applications.",
        sensitivityDb: 87,
        ratedMaxSplDb: 103,
        maxTapWatts: 30,
        tapsWatts: [3.8, 7.5, 15, 30],
        imageUrl: "",
        dispersionAngleDeg: 100,
    },
    {
        id: "ps-c63rt",
        name: "PS-C63RT 6.5\" In-Ceiling",
        description: "6.5\" coaxial in-ceiling loudspeaker with balanced frequency response.",
        sensitivityDb: 91,
        ratedMaxSplDb: 108,
        maxTapWatts: 60,
        tapsWatts: [7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 90,
    },
    {
        id: "ps-c83rt",
        name: "PS-C83RT 8\" In-Ceiling",
        description: "High output 8\" in-ceiling loudspeaker.",
        // TODO: replace with real spec values
        sensitivityDb: 91,
        ratedMaxSplDb: 110,
        maxTapWatts: 60,
        tapsWatts: [7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 90,
    },
    {
        id: "ps-c43rtlp",
        name: "PS-C43RTLP 4\" Low Profile",
        description: "Low profile 4\" coaxial in-ceiling loudspeaker.",
        sensitivityDb: 87,
        ratedMaxSplDb: 105,
        maxTapWatts: 30,
        tapsWatts: [3.8, 7.5, 15, 30],
        imageUrl: "",
        dispersionAngleDeg: 90,
    },
    {
        id: "ps-c63rtlp",
        name: "PS-C63RTLP 6.5\" Low Profile",
        description: "Low profile 6.5\" coaxial in-ceiling loudspeaker.",
        sensitivityDb: 91,
        ratedMaxSplDb: 108,
        maxTapWatts: 60,
        tapsWatts: [7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 90,
    },
    {
        id: "ps-c83rwt",
        name: "PS-C83RWT 8\" In-Ceiling Woofer",
        type: "woofer",
        description: "8\" in-ceiling subwoofer.",
        sensitivityDb: 91,
        ratedMaxSplDb: 110,
        maxTapWatts: 60,
        tapsWatts: [7.5, 15, 30, 60],
        imageUrl: "",
        dispersionAngleDeg: 180,
    },
];

export const getSpeakerById = (id: string): ProInCeilingSpeaker | undefined =>
    speakers.find((s) => s.id === id);
