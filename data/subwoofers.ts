// ============================================================
// SUBWOOFER DATA
// ============================================================

export type SubwooferType = 'bandpass' | 'in-ceiling' | 'in-wall';
export type SubwooferSeries = 'professional' | 'invisible';
export type AmplifierType = '70v-100v' | 'low-impedance';

export interface SubwooferSpecs {
  id: string;
  name: string;
  series: SubwooferSeries;
  type: SubwooferType;
  description?: string;
  
  // Acoustic specs
  sensitivityDb: number;      // 1W/1m or 2.83V/1m
  ratedMaxSplDb: number;      // max SPL at 1m
  frequencyResponseHz: {
    low: number;              // -3dB or -10dB low frequency
    high: number;             // -3dB high frequency
  };
  
  // Amplifier configuration
  amplifierType: AmplifierType;
  
  // For 70V/100V (professional series)
  tapsWatts?: number[];       // Available tap settings
  maxTapWatts?: number;       // Highest tap
  
  // For low-impedance (residential)
  impedanceOhms?: number;     // Nominal impedance
  powerHandlingWatts?: number; // RMS power handling
  
  // Physical
  dimensions?: {
    widthIn: number;
    heightIn: number;
    depthIn: number;
  };
  weightLbs?: number;
}

export const subwoofers: SubwooferSpecs[] = [
  // ============================================================
  // PROFESSIONAL SERIES (70V/100V)
  // ============================================================
  {
    id: "ps-s210subt",
    name: "PS-S210SUBT Dual 10\" Bandpass",
    series: "professional",
    type: "bandpass",
    description: "Dual 10\" bandpass subwoofer with ultra-shallow design for commercial applications. Mounts under booths, banquettes, stages, rafters, walls, or ceilings.",
    sensitivityDb: 94,
    ratedMaxSplDb: 121,
    frequencyResponseHz: {
      low: 34,
      high: 155,
    },
    amplifierType: "70v-100v",
    tapsWatts: [75, 150, 300],
    maxTapWatts: 300,
    dimensions: {
      widthIn: 33.0,
      heightIn: 8.98,
      depthIn: 13.78,
    },
    weightLbs: 61,
  },
  {
    id: "ps-c83rwt",
    name: "PS-C83RWT 8\" In-Ceiling Woofer",
    series: "professional",
    type: "in-ceiling",
    description: "8\" in-ceiling woofer for distributed bass augmentation in commercial spaces.",
    sensitivityDb: 91,
    ratedMaxSplDb: 110,
    frequencyResponseHz: {
      low: 45,
      high: 200,
    },
    amplifierType: "70v-100v",
    tapsWatts: [7.5, 15, 30, 60],
    maxTapWatts: 60,
    dimensions: {
      widthIn: 10.5,
      heightIn: 10.5,
      depthIn: 5.5,
    },
    weightLbs: 8,
  },
  {
    id: "ps-p83wt",
    name: "PS-P83WT 8\" Pendant Woofer",
    series: "professional",
    type: "bandpass",
    description: "8\" pendant-mount woofer for open ceiling or exposed structure applications.",
    sensitivityDb: 91,
    ratedMaxSplDb: 110,
    frequencyResponseHz: {
      low: 45,
      high: 200,
    },
    amplifierType: "70v-100v",
    tapsWatts: [7.5, 15, 30, 60],
    maxTapWatts: 60,
    dimensions: {
      widthIn: 12.0,
      heightIn: 12.0,
      depthIn: 12.0,
    },
    weightLbs: 12,
  },
  {
    id: "ps-s83wt-mkii",
    name: "PS-S83WT MKII 8\" Surface Woofer",
    series: "professional",
    type: "bandpass",
    description: "8\" surface-mount woofer for wall or ceiling mounting in commercial spaces.",
    sensitivityDb: 91,
    ratedMaxSplDb: 110,
    frequencyResponseHz: {
      low: 45,
      high: 200,
    },
    amplifierType: "70v-100v",
    tapsWatts: [7.5, 15, 30, 60],
    maxTapWatts: 60,
    dimensions: {
      widthIn: 11.0,
      heightIn: 11.0,
      depthIn: 6.0,
    },
    weightLbs: 10,
  },
  
  // ============================================================
  // INVISIBLE SERIES (Low Impedance - Residential)
  // ============================================================
  {
    id: "is10-2w",
    name: "IS10-2W Dual 10\" In-Wall",
    series: "invisible",
    type: "in-wall",
    description: "Dual 10\" invisible in-wall woofer with carbon fiber drivers. Mounts behind drywall for completely hidden bass.",
    sensitivityDb: 92,
    ratedMaxSplDb: 115, // Estimated based on sensitivity and power handling
    frequencyResponseHz: {
      low: 32,
      high: 250,
    },
    amplifierType: "low-impedance",
    impedanceOhms: 6,
    powerHandlingWatts: 300,
    dimensions: {
      widthIn: 16.1,
      heightIn: 42.8,
      depthIn: 3.86,
    },
    weightLbs: 37.59,
  },
  {
    id: "is10w",
    name: "IS10W 10\" In-Wall",
    series: "invisible",
    type: "in-wall",
    description: "Single 10\" invisible in-wall woofer. Compact option for smaller spaces.",
    sensitivityDb: 90,
    ratedMaxSplDb: 112,
    frequencyResponseHz: {
      low: 35,
      high: 250,
    },
    amplifierType: "low-impedance",
    impedanceOhms: 6,
    powerHandlingWatts: 200,
    dimensions: {
      widthIn: 16.1,
      heightIn: 24.0,
      depthIn: 3.86,
    },
    weightLbs: 22,
  },
];

// ============================================================
// HELPER FUNCTIONS
// ============================================================

export const getSubwooferById = (id: string): SubwooferSpecs | undefined =>
  subwoofers.find((s) => s.id === id);

export const getSubwoofersBySeries = (series: SubwooferSeries): SubwooferSpecs[] =>
  subwoofers.filter((s) => s.series === series);

export const getProfessionalSubwoofers = (): SubwooferSpecs[] =>
  getSubwoofersBySeries("professional");

export const getResidentialSubwoofers = (): SubwooferSpecs[] =>
  getSubwoofersBySeries("invisible");

/**
 * Check if a subwoofer uses 70V/100V transformer taps
 */
export const is70V100V = (sub: SubwooferSpecs): boolean =>
  sub.amplifierType === "70v-100v";

/**
 * Check if a subwoofer is low-impedance (residential)
 */
export const isLowImpedance = (sub: SubwooferSpecs): boolean =>
  sub.amplifierType === "low-impedance";

