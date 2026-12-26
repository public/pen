/** A rubber. It lifts graphite and leaves ink alone, as that is in the paper and not on it. */
export const eraser = {
  id: "eraser",
  label: "Eraser",
  isWet: true,

  footprint(settings) {
    const across = Math.max(0.5, settings.wetRadius ?? 5);

    return { across, along: across, dwell: 1, angle: 0 };
  },

  delivery(settings) {
    return {
      inkAbsorbance: [0, 0, 0],
      dose: 1,
      fluorescence: 0,
      streaks: 0,
      fullFilm: 0,
      feedRate: 0,
      pressureFlow: 0,
      liquidShare: 1,
      layering: 1,
      skipping: 0,
      rubsOut: Math.max(0.1, settings.wetStrength ?? 1),
      cover: null,
    };
  },
};
