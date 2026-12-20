import dynamic from "next/dynamic";
import { LazyMount } from "../../../components/lazy-mount";
import { MockupFrame } from "../../../components/mockup-frame";

const FeatureBoard = dynamic(
  () => import("./feature-board").then((module) => module.FeatureBoard),
  {
    ssr: false,
  },
);

export function CanvasMockup() {
  return (
    <MockupFrame className="h-[30rem] grow">
      <LazyMount>
        <FeatureBoard />
      </LazyMount>
    </MockupFrame>
  );
}
