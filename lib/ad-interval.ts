let clientAdSeed: number | null = null;

export function getClientAdSeed(): number {
  if (clientAdSeed === null) {
    clientAdSeed = Math.floor(Math.random() * 1_000_000) + 1;
  }
  return clientAdSeed;
}

export function pickRandomAdInterval(seed: number, stepIndex: number): number {
  // Deterministic 3 to 7 interval derived from session random seed + slot index
  const mixed = Math.imul(seed ^ (stepIndex + 1), 2654435761) >>> 0;
  return (mixed % 5) + 3;
}
