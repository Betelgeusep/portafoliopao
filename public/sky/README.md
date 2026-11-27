# NASA sky texture

`milkyway-nasa.webp` / `milkyway-nasa-mobile.webp` are derived from a public-domain
NASA image and are used as a faint real-sky layer inside the procedural Milky Way
of `src/React/SkyCanvas.tsx`.

## Source

- **Title:** _Mapping the Infrared Universe: The Entire WISE Sky — Rectangular Format_
- **NASA ID:** `PIA15482`
- **Credit:** NASA/JPL-Caltech/UCLA
- **Original:** <https://images-assets.nasa.gov/image/PIA15482/PIA15482~orig.jpg>
  (10000 × 5000, equirectangular WISE all-sky mosaic)
- **Library record:** <https://images.nasa.gov/details/PIA15482>
- **License:** public domain (NASA/JPL image; NASA media usage guidelines apply)

## Processing

Extracted an 8000 × 2000 strip centred on the galactic plane (the galactic centre
falls at ~42 % of the strip width), desaturated, warm-graded, contrast-stretched and
lightly sharpened. The result was resampled to **2000 × 500**; the mobile copy is
1000 × 250. The alpha channel is generated separately from the colour: the vertical
envelope and the horizontal end fades are multiplied by a smoothstep window, then
blurred by 0.9 px, so alpha reaches exactly 0 on all four borders with no 8-bit
stair-steps. That way the strip has no rectangular edge at any magnification.
Both files are well under their size budgets (`milkyway-nasa.webp` ≈ 127 KB,
mobile ≈ 32 KB).

The strip itself is horizontal. The sky's −32° diagonal is applied once, at draw
time, by drawing the texture inside the Milky Way's own rotated canvas frame
(`globalCompositeOperation = "screen"`, `globalAlpha = 0.38`, a ~1 px blur on this
layer only, under the procedural dust masks). This avoids a second
rotation/resample and keeps the strip aligned with the rest of the band.
