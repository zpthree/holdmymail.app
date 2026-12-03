import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { Scene1Hook } from "./scenes/Scene1Hook";
import { Scene2Claim } from "./scenes/Scene2Claim";
import { Scene3Schedule } from "./scenes/Scene3Schedule";
import { Scene4Digests } from "./scenes/Scene4Digests";
import { Scene5SaveLinks } from "./scenes/Scene5SaveLinks";
import { Scene6ShareLinks } from "./scenes/Scene6ShareLinks";
import { Scene6Outro } from "./scenes/Scene6Outro";

export const TRANSITION_FRAMES = 18;
export const TOTAL_DURATION_FRAMES =
  345 + 240 + 360 + 375 + 360 + 285 + 165 - 6 * TRANSITION_FRAMES; // 2022 frames = 67.4s @ 30fps

export const PromoVideo: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const musicVolume = interpolate(
    frame,
    [0, 36, durationInFrames - 72, durationInFrames],
    [0, 0.55, 0.55, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <AbsoluteFill style={{ background: "#f6f5f0" }}>
      <Audio src={staticFile("assets/bg-track.wav")} volume={musicVolume} />

      <TransitionSeries>
        <TransitionSeries.Sequence durationInFrames={345}>
          <Scene1Hook />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={240}>
          <Scene2Claim />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={360}>
          <Scene3Schedule />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={375}>
          <Scene4Digests />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={360}>
          <Scene5SaveLinks />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={285}>
          <Scene6ShareLinks />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={linearTiming({ durationInFrames: TRANSITION_FRAMES })}
        />

        <TransitionSeries.Sequence durationInFrames={165}>
          <Scene6Outro />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
