import type React from "react";

export interface WallpaperPreset {
  id: string;
  name: string;
  description: string;
  swatchLight: string;
  swatchDark: string;
  tileSize?: string;
}

export const DEFAULT_WALLPAPER_ID = "botanical-ivory";

function toSvgDataUri(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.trim())}")`;
}

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: "botanical-ivory",
    name: "Botanical Sprigs",
    description: "Delicate olive and sage leaf sketches on warm ivory",
    swatchLight: "#F5F1E9",
    swatchDark: "#1C1A17",
  },
  {
    id: "doodles-ivory",
    name: "Hand-Drawn Doodles",
    description: "Warm charcoal line drawings of notes, stars, and teacups",
    swatchLight: "#F7F3EB",
    swatchDark: "#1E1C19",
  },
  {
    id: "sage-landscape",
    name: "Sage Meadow",
    description: "Layered muted sage hills with a quiet sunlit horizon",
    swatchLight: "#EDF2EA",
    swatchDark: "#1B221D",
  },
  {
    id: "paper-texture",
    name: "Handmade Cotton",
    description: "Soft handmade paper grain with natural linen fibers",
    swatchLight: "#F7F3EA",
    swatchDark: "#1E1B18",
  },
  {
    id: "geometric-minimal",
    name: "Woven Lattice",
    description: "Fine sand-toned geometric lattice work",
    swatchLight: "#F4EFE6",
    swatchDark: "#1D1B18",
  },
  {
    id: "mountain-forest",
    name: "Misty Pines",
    description: "Calm olive ridge lines and evergreen silhouettes",
    swatchLight: "#ECEFE7",
    swatchDark: "#191E1A",
  },
  {
    id: "plain",
    name: "Quiet Canvas",
    description: "Unpatterned solid background for pure focus",
    swatchLight: "#F5F1E9",
    swatchDark: "#1C1A17",
  },
];

function getPresetSvg(id: string, isDark: boolean): { uri: string; size: string; cover?: boolean } | null {
  const stroke = isDark ? "#7F9986" : "#6F8371";
  const strokeSoft = isDark ? "#5A5347" : "#C5BBA9";
  const accentFill = isDark ? "#29342C" : "#DCE5D8";
  const hill1 = isDark ? "#232C25" : "#DEE6D9";
  const hill2 = isDark ? "#1E2620" : "#CEDBC8";
  const hill3 = isDark ? "#19201B" : "#BFCFB9";

  switch (id) {
    case "botanical-ivory": {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220" fill="none">
        <path d="M42 74 C44 50, 58 32, 74 24 C66 44, 58 60, 42 74 Z" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.28" fill="${accentFill}" fill-opacity="0.22"/>
        <path d="M42 74 C52 60, 62 42, 74 24" stroke="${stroke}" stroke-width="1" stroke-opacity="0.24"/>
        <path d="M42 74 C28 60, 20 48, 18 35 C30 42, 38 56, 42 74 Z" stroke="${stroke}" stroke-width="1.1" stroke-opacity="0.22"/>
        <path d="M148 168 C154 142, 174 128, 194 126 C182 146, 168 160, 148 168 Z" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.26" fill="${accentFill}" fill-opacity="0.2"/>
        <path d="M148 168 C134 150, 130 132, 134 114 C146 130, 150 148, 148 168 Z" stroke="${strokeSoft}" stroke-width="1.1" stroke-opacity="0.24"/>
        <circle cx="152" cy="54" r="3" fill="${stroke}" fill-opacity="0.18"/>
        <circle cx="164" cy="44" r="2" fill="${strokeSoft}" fill-opacity="0.26"/>
        <circle cx="58" cy="166" r="2.5" fill="${stroke}" fill-opacity="0.18"/>
        <path d="M96 116 Q110 102 122 114" stroke="${strokeSoft}" stroke-width="1.1" stroke-opacity="0.26" stroke-linecap="round"/>
      </svg>`;
      return { uri: toSvgDataUri(svg), size: "220px 220px" };
    }

    case "doodles-ivory": {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240" fill="none">
        <rect x="26" y="28" width="34" height="24" rx="7" stroke="${strokeSoft}" stroke-width="1.2" stroke-opacity="0.34"/>
        <path d="M26 35 L43 45 L60 35" stroke="${strokeSoft}" stroke-width="1.1" stroke-opacity="0.34"/>
        <path d="M144 38 L168 28 L156 52 L152 42 Z" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.28"/>
        <path d="M88 94 C88 86, 96 82, 106 82 C116 82, 124 86, 124 94 C124 102, 116 106, 108 106 L97 113 L99 105 C92 103, 88 99, 88 94 Z" stroke="${stroke}" stroke-width="1.2" stroke-opacity="0.28"/>
        <path d="M38 158 H64 V172 C64 179, 58 184, 51 184 C44 184, 38 179, 38 172 Z" stroke="${strokeSoft}" stroke-width="1.2" stroke-opacity="0.32"/>
        <path d="M64 162 C69 162, 71 168, 64 171" stroke="${strokeSoft}" stroke-width="1.2" stroke-opacity="0.32"/>
        <path d="M180 124 L183 132 L191 135 L183 138 L180 146 L177 138 L169 135 L177 132 Z" stroke="${stroke}" stroke-width="1.1" stroke-opacity="0.28"/>
        <path d="M148 186 C158 176, 174 176, 184 186" stroke="${strokeSoft}" stroke-width="1.1" stroke-opacity="0.3" stroke-linecap="round"/>
        <circle cx="94" cy="188" r="2.2" fill="${strokeSoft}" fill-opacity="0.32"/>
        <circle cx="196" cy="72" r="2.5" fill="${stroke}" fill-opacity="0.25"/>
      </svg>`;
      return { uri: toSvgDataUri(svg), size: "240px 240px" };
    }

    case "sage-landscape": {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMax slice">
        <circle cx="920" cy="175" r="56" fill="${isDark ? "#2F382F" : "#EDE4CE"}" fill-opacity="0.65"/>
        <path d="M0 490 Q260 410 580 475 T1200 445 L1200 720 L0 720 Z" fill="${hill1}" fill-opacity="0.72"/>
        <path d="M0 555 Q340 495 720 550 T1200 520 L1200 720 L0 720 Z" fill="${hill2}" fill-opacity="0.78"/>
        <path d="M0 620 Q420 580 840 625 T1200 605 L1200 720 L0 720 Z" fill="${hill3}" fill-opacity="0.85"/>
      </svg>`;
      return { uri: toSvgDataUri(svg), size: "cover", cover: true };
    }

    case "paper-texture": {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160" fill="none">
        <path d="M12 24 Q24 22 36 25" stroke="${strokeSoft}" stroke-width="0.8" stroke-opacity="0.22"/>
        <path d="M98 18 Q112 21 124 17" stroke="${strokeSoft}" stroke-width="0.8" stroke-opacity="0.2"/>
        <path d="M48 76 Q64 74 78 78" stroke="${strokeSoft}" stroke-width="0.7" stroke-opacity="0.22"/>
        <path d="M116 108 Q132 104 146 110" stroke="${strokeSoft}" stroke-width="0.8" stroke-opacity="0.2"/>
        <path d="M18 134 Q36 131 52 135" stroke="${strokeSoft}" stroke-width="0.7" stroke-opacity="0.22"/>
        <circle cx="72" cy="36" r="1" fill="${strokeSoft}" fill-opacity="0.24"/>
        <circle cx="28" cy="96" r="1" fill="${strokeSoft}" fill-opacity="0.22"/>
        <circle cx="134" cy="64" r="1" fill="${strokeSoft}" fill-opacity="0.22"/>
        <circle cx="96" cy="142" r="1" fill="${strokeSoft}" fill-opacity="0.24"/>
      </svg>`;
      return { uri: toSvgDataUri(svg), size: "160px 160px" };
    }

    case "geometric-minimal": {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80" fill="none">
        <path d="M0 40 L40 0 L80 40 L40 80 Z" stroke="${strokeSoft}" stroke-width="0.9" stroke-opacity="0.25"/>
        <circle cx="40" cy="40" r="2.2" fill="${stroke}" fill-opacity="0.2"/>
      </svg>`;
      return { uri: toSvgDataUri(svg), size: "80px 80px" };
    }

    case "mountain-forest": {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMax slice">
        <path d="M0 510 L210 355 L420 475 L690 315 L950 465 L1200 365 L1200 720 L0 720 Z" fill="${hill1}" fill-opacity="0.68"/>
        <path d="M0 570 L160 490 L330 560 L540 445 L790 565 L1020 470 L1200 545 L1200 720 L0 720 Z" fill="${hill2}" fill-opacity="0.8"/>
        <path d="M140 635 L155 580 L170 635 Z M175 640 L194 565 L213 640 Z M970 635 L988 565 L1006 635 Z M1010 640 L1024 588 L1038 640 Z" fill="${hill3}" fill-opacity="0.88"/>
        <path d="M0 635 Q400 605 800 635 T1200 625 L1200 720 L0 720 Z" fill="${hill3}" fill-opacity="0.88"/>
      </svg>`;
      return { uri: toSvgDataUri(svg), size: "cover", cover: true };
    }

    case "plain":
    default:
      return null;
  }
}

export function getWallpaperLayerStyle(
  wallpaperId: string,
  customUrl: string | null | undefined,
  opacityPercent: number,
  isDark: boolean,
): React.CSSProperties {
  const clampedOpacity = Math.max(0.1, Math.min(1, (opacityPercent ?? 85) / 100));

  if (wallpaperId === "custom" && customUrl) {
    return {
      backgroundImage: `url("${customUrl}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundRepeat: "no-repeat",
      opacity: clampedOpacity,
    };
  }

  const preset = getPresetSvg(wallpaperId, isDark);
  if (!preset) {
    return { opacity: 0 };
  }

  return {
    backgroundImage: preset.uri,
    backgroundSize: preset.size,
    backgroundPosition: preset.cover ? "bottom center" : "top left",
    backgroundRepeat: preset.cover ? "no-repeat" : "repeat",
    opacity: clampedOpacity,
  };
}
