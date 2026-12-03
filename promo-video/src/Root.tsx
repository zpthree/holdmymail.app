import React, { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, staticFile } from "remotion";
import { PromoVideo, TOTAL_DURATION_FRAMES } from "./PromoVideo";
import "./styles.css";

const loadFonts = async () => {
  const normal = new FontFace(
    "EB Garamond",
    `url(${staticFile("fonts/eb-garamond-normal.woff2")}) format("woff2")`,
    { style: "normal", weight: "400 800" }
  );
  const italic = new FontFace(
    "EB Garamond",
    `url(${staticFile("fonts/eb-garamond-italic.woff2")}) format("woff2")`,
    { style: "italic", weight: "400 800" }
  );
  const loaded = await Promise.all([normal.load(), italic.load()]);
  loaded.forEach((f) => document.fonts.add(f));
};

export const RemotionRoot: React.FC = () => {
  const [handle] = useState(() => delayRender("Loading EB Garamond fonts"));

  useEffect(() => {
    loadFonts()
      .then(() => continueRender(handle))
      .catch(() => continueRender(handle));
  }, [handle]);

  return (
    <Composition
      id="HoldMyMailPromo"
      component={PromoVideo}
      durationInFrames={TOTAL_DURATION_FRAMES}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
