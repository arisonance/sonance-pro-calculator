/**
 * Unit Tests for CSV-based Calculator Functions
 * 
 * These tests verify that the calculator outputs match the expected values
 * from the Sonance_Spacing_Calculator_Consolidated.csv spreadsheet.
 * 
 * Test Scenario from CSV:
 * - Room: 250 ft × 120 ft
 * - Ceiling Height: 15 ft
 * - Listener Position: Seated (3.5 ft ear height)
 * - Speaker: PS-C63RT (88 dB sensitivity, 123° coverage, 120W max)
 * - Use Case: Foreground Music (85 dB target)
 * - Ambient Noise: 55 dB
 * 
 * Expected CSV Outputs:
 * - Listener Distance: 11.5 ft
 * - Coverage Diameter: 42.36 ft
 * - Coverage Area: 1409.29 sq ft
 * - Speaker Rows: 4
 * - Speaker Columns: 7
 * - Speaker Count: 28
 * - Speaker Spacing: 33.89 ft
 * - Required Tap: 0.01 W (exact)
 * - Recommended Tap: 3.75 W
 * - SPL Single Speaker: 83 dB
 * - Max SPL Total: 96 dB
 * - SNR: 41 dB
 * - SPL Headroom: 26 dB (if target was 70 as in CSV)
 */

import {
  calculateCsvLayout,
  calculateListenerDistanceFt,
  calculateCoverageDiameterFt,
  calculateCoverageAreaSqFt,
  calculateRows,
  calculateColumns,
  calculateSpacingFt,
} from "../csvSpacing";

import {
  calculateRequiredTapWatts,
  calculateRecommendedTapWatts,
  calculateSplSingleSpeaker,
  calculateMaxSplTotal,
  calculateSnrDb,
  calculateSplHeadroomDb,
  calculateCsvFullAnalysis,
} from "../csvPower";

// =============================================================================
// TEST HELPERS
// =============================================================================

function assertApproxEqual(actual: number, expected: number, tolerance: number, message: string) {
  const diff = Math.abs(actual - expected);
  if (diff > tolerance) {
    throw new Error(`${message}: expected ${expected}, got ${actual} (diff: ${diff.toFixed(4)}, tolerance: ${tolerance})`);
  }
  console.log(`✓ ${message}: ${actual.toFixed(4)} ≈ ${expected} (within ${tolerance})`);
}

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
  console.log(`✓ ${message}: ${actual} === ${expected}`);
}

// =============================================================================
// CSV TEST SCENARIO CONSTANTS
// =============================================================================

const CSV_SCENARIO = {
  // Room inputs
  zoneLengthFt: 250,
  zoneWidthFt: 120,
  speakerHeightFt: 15,
  listenerPosture: "seated" as const,
  pendantOffsetFt: 0,
  
  // Speaker specs (PS-C63RT from CSV)
  dispersionAngleDeg: 123,
  sensitivityDb: 88,
  maxPowerWatts: 120,
  availableTaps: [3.75, 7.5, 15, 30, 60, 120],
  
  // Environment
  targetSplDb: 70, // CSV sample used 70 dB target
  ambientNoiseDb: 55,
  
  // Expected outputs from CSV
  expected: {
    listenerDistanceFt: 11.5,
    coverageDiameterFt: 42.36,
    coverageAreaSqFt: 1409.29,
    rows: 4,
    columns: 7,
    speakerCount: 28,
    spacingFt: 33.89,
    requiredTapWatts: 0.01, // Very small
    recommendedTapWatts: 3.75,
    splSingleSpeakerDb: 83,
    maxSplTotalDb: 96,
    snrDb: 41,
    splHeadroomDb: 26,
  },
};

// =============================================================================
// COVERAGE CALCULATION TESTS
// =============================================================================

function testListenerDistance() {
  console.log("\n--- Testing Listener Distance ---");
  
  // Seated: 15 - 3.5 - 0 = 11.5
  const seated = calculateListenerDistanceFt(15, "seated", 0);
  assertApproxEqual(seated, 11.5, 0.01, "Seated listener distance");
  
  // Standing: 15 - 5.5 - 0 = 9.5
  const standing = calculateListenerDistanceFt(15, "standing", 0);
  assertApproxEqual(standing, 9.5, 0.01, "Standing listener distance");
  
  // With pendant offset: 15 - 3.5 - 2 = 9.5
  const withPendant = calculateListenerDistanceFt(15, "seated", 2);
  assertApproxEqual(withPendant, 9.5, 0.01, "Seated with 2ft pendant drop");
}

function testCoverageDiameter() {
  console.log("\n--- Testing Coverage Diameter ---");
  
  // CSV: 2 × tan(123/2) × 11.5 = 42.36
  const diameter = calculateCoverageDiameterFt(123, 11.5);
  assertApproxEqual(diameter, 42.36, 0.5, "Coverage diameter at 123° and 11.5ft");
  
  // Different angle: 90° at 10ft = 2 × tan(45°) × 10 = 20ft
  const diam90 = calculateCoverageDiameterFt(90, 10);
  assertApproxEqual(diam90, 20, 0.1, "Coverage diameter at 90° and 10ft");
}

function testCoverageArea() {
  console.log("\n--- Testing Coverage Area ---");
  
  // π × (42.36/2)² = 1409.29
  const area = calculateCoverageAreaSqFt(42.36);
  assertApproxEqual(area, 1409.29, 5, "Coverage area for 42.36ft diameter");
}

function testGridLayout() {
  console.log("\n--- Testing Grid Layout ---");
  
  // Rows = CEILING(120 / (42.36 × 0.9)) = CEILING(3.15) = 4
  const rows = calculateRows(120, 42.36);
  assertEqual(rows, 4, "Speaker rows for 120ft width");
  
  // Columns = CEILING(250 / (42.36 × 0.9)) = CEILING(6.56) = 7
  const columns = calculateColumns(250, 42.36);
  assertEqual(columns, 7, "Speaker columns for 250ft length");
  
  // Display spacing = 42.36 × 0.8 = 33.89
  const spacing = calculateSpacingFt(42.36);
  assertApproxEqual(spacing, 33.89, 0.1, "Speaker spacing");
}

function testFullCsvLayout() {
  console.log("\n--- Testing Full CSV Layout ---");
  
  const layout = calculateCsvLayout({
    zoneLengthFt: CSV_SCENARIO.zoneLengthFt,
    zoneWidthFt: CSV_SCENARIO.zoneWidthFt,
    speakerHeightFt: CSV_SCENARIO.speakerHeightFt,
    listenerPosture: CSV_SCENARIO.listenerPosture,
    pendantOffsetFt: CSV_SCENARIO.pendantOffsetFt,
    dispersionAngleDeg: CSV_SCENARIO.dispersionAngleDeg,
  });
  
  assertApproxEqual(layout.listenerDistanceFt, CSV_SCENARIO.expected.listenerDistanceFt, 0.01, "Layout listener distance");
  assertApproxEqual(layout.coverageDiameterFt, CSV_SCENARIO.expected.coverageDiameterFt, 0.5, "Layout coverage diameter");
  assertApproxEqual(layout.coverageAreaSqFt, CSV_SCENARIO.expected.coverageAreaSqFt, 10, "Layout coverage area");
  assertEqual(layout.rows, CSV_SCENARIO.expected.rows, "Layout rows");
  assertEqual(layout.columns, CSV_SCENARIO.expected.columns, "Layout columns");
  assertEqual(layout.speakerCount, CSV_SCENARIO.expected.speakerCount, "Layout speaker count");
  assertApproxEqual(layout.spacingFt, CSV_SCENARIO.expected.spacingFt, 0.2, "Layout spacing");
  assertEqual(layout.layoutValid, true, "Layout should be valid");
}

// =============================================================================
// POWER CALCULATION TESTS
// =============================================================================

function testRequiredTap() {
  console.log("\n--- Testing Required Tap ---");
  
  // CSV formula: 10^((Target - Sens + 20×LOG10(Dist/3.28084) - 10×LOG10(Count))/10)
  // With Target=70, Sens=88, Dist=11.5, Count=28
  const required = calculateRequiredTapWatts(70, 88, 11.5, 28);
  
  // The CSV shows 0.01W, but let's verify the math
  // Expected to be very small due to many speakers and high sensitivity
  assertApproxEqual(required, 0.01, 0.02, "Required tap watts (should be very small)");
}

function testRecommendedTap() {
  console.log("\n--- Testing Recommended Tap ---");
  
  // Required × 1.25 = 0.01 × 1.25 = 0.0125
  // Rounded to next available tap: 3.75W (lowest available)
  // Cap at 50% of max: 120 × 0.5 = 60W (not limiting here)
  const result = calculateRecommendedTapWatts(
    0.01,
    CSV_SCENARIO.availableTaps,
    CSV_SCENARIO.maxPowerWatts
  );
  
  assertEqual(result.recommendedTap, 3.75, "Recommended tap should be lowest available (3.75W)");
  assertEqual(result.atMaxLimit, false, "Should not be at max limit");
}

function testRecommendedTapWithCap() {
  console.log("\n--- Testing Recommended Tap with 50% Cap ---");
  
  // If required is very high, cap should kick in
  // e.g., required = 100W, with headroom = 125W
  // But 50% of 120W max = 60W, so cap to 60W
  const result = calculateRecommendedTapWatts(
    100,
    CSV_SCENARIO.availableTaps,
    CSV_SCENARIO.maxPowerWatts
  );
  
  assertEqual(result.recommendedTap, 60, "High required should cap at 60W (50% of 120W)");
  assertEqual(result.atMaxLimit, true, "Should be at max limit");
}

function testSplCalculations() {
  console.log("\n--- Testing SPL Calculations ---");
  
  // SPL Single = Sens + 10×log10(Tap) - 20×log10(Dist/3.28084)
  // With Sens=88, Tap=3.75, Dist=11.5
  const splSingle = calculateSplSingleSpeaker(88, 3.75, 11.5);
  assertApproxEqual(splSingle, 83, 2, "SPL single speaker");
  
  // Max SPL Total = SPL_Single + 10×log10(Count)
  // With 28 speakers
  const maxSpl = calculateMaxSplTotal(88, 3.75, 11.5, 28);
  assertApproxEqual(maxSpl, 96, 2, "Max SPL total (28 speakers)");
}

function testSnrAndHeadroom() {
  console.log("\n--- Testing SNR and Headroom ---");
  
  // SNR = Max_SPL_Total - Ambient_Noise
  const snr = calculateSnrDb(96, 55);
  assertEqual(snr, 41, "Signal-to-noise ratio");
  
  // Headroom = Max_SPL_Total - Target_SPL
  const headroom = calculateSplHeadroomDb(96, 70);
  assertEqual(headroom, 26, "SPL headroom");
}

function testFullAnalysis() {
  console.log("\n--- Testing Full Analysis ---");
  
  const analysis = calculateCsvFullAnalysis({
    targetSplDb: CSV_SCENARIO.targetSplDb,
    sensitivityDb: CSV_SCENARIO.sensitivityDb,
    listenerDistanceFt: CSV_SCENARIO.expected.listenerDistanceFt,
    speakerCount: CSV_SCENARIO.expected.speakerCount,
    availableTaps: CSV_SCENARIO.availableTaps,
    maxPowerWatts: CSV_SCENARIO.maxPowerWatts,
    ambientNoiseDb: CSV_SCENARIO.ambientNoiseDb,
  });
  
  assertEqual(analysis.recommendedTapWatts, CSV_SCENARIO.expected.recommendedTapWatts, "Full analysis recommended tap");
  assertApproxEqual(analysis.splSingleSpeakerDb, CSV_SCENARIO.expected.splSingleSpeakerDb, 2, "Full analysis single SPL");
  assertApproxEqual(analysis.maxSplTotalDb, CSV_SCENARIO.expected.maxSplTotalDb, 2, "Full analysis max SPL");
  // SNR and headroom may differ by 1 dB due to rounding in max SPL calculation
  assertApproxEqual(analysis.snrDb, CSV_SCENARIO.expected.snrDb, 2, "Full analysis SNR");
  assertApproxEqual(analysis.splHeadroomDb, CSV_SCENARIO.expected.splHeadroomDb, 2, "Full analysis headroom");
}

// =============================================================================
// EDGE CASE TESTS
// =============================================================================

function testEdgeCases() {
  console.log("\n--- Testing Edge Cases ---");
  
  // Zero/negative distance
  const zeroDistLayout = calculateCsvLayout({
    zoneLengthFt: 20,
    zoneWidthFt: 20,
    speakerHeightFt: 3, // Below seated ear height (3.5ft)
    listenerPosture: "seated",
    pendantOffsetFt: 0,
    dispersionAngleDeg: 90,
  });
  assertEqual(zeroDistLayout.layoutValid, false, "Layout with speaker below ear level should be invalid");
  
  // Single speaker zone
  const smallLayout = calculateCsvLayout({
    zoneLengthFt: 10,
    zoneWidthFt: 10,
    speakerHeightFt: 10,
    listenerPosture: "standing",
    pendantOffsetFt: 0,
    dispersionAngleDeg: 120,
  });
  assertEqual(smallLayout.speakerCount >= 1, true, "Small zone should have at least 1 speaker");
  
  // Very high tap requirement
  const highTapAnalysis = calculateCsvFullAnalysis({
    targetSplDb: 100,
    sensitivityDb: 75,
    listenerDistanceFt: 20,
    speakerCount: 1,
    availableTaps: [7.5, 15, 30, 60],
    maxPowerWatts: 60,
    ambientNoiseDb: 40,
  });
  assertEqual(highTapAnalysis.atMaxLimit, true, "Very high tap requirement should hit 50% cap");
  assertEqual(highTapAnalysis.recommendedTapWatts, 30, "Should cap at 30W (50% of 60W)");
}

// =============================================================================
// RUN ALL TESTS
// =============================================================================

export function runAllTests() {
  console.log("=".repeat(60));
  console.log("CSV Calculator Tests");
  console.log("=".repeat(60));
  
  let passed = 0;
  let failed = 0;
  
  const tests = [
    testListenerDistance,
    testCoverageDiameter,
    testCoverageArea,
    testGridLayout,
    testFullCsvLayout,
    testRequiredTap,
    testRecommendedTap,
    testRecommendedTapWithCap,
    testSplCalculations,
    testSnrAndHeadroom,
    testFullAnalysis,
    testEdgeCases,
  ];
  
  for (const test of tests) {
    try {
      test();
      passed++;
    } catch (error) {
      failed++;
      console.error(`\n✗ FAILED: ${test.name}`);
      console.error(`  ${error instanceof Error ? error.message : error}`);
    }
  }
  
  console.log("\n" + "=".repeat(60));
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log("=".repeat(60));
  
  return { passed, failed };
}

// If running directly
if (typeof require !== "undefined" && require.main === module) {
  runAllTests();
}

