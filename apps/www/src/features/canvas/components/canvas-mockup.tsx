import dynamic from "next/dynamic";
import { LazyMount } from "../../../components/lazy-mount";
import { MockupFrame } from "../../../components/mockup-frame";

const Board = dynamic(() => import("./board").then((module) => module.Board), {
  ssr: false,
});

export function CanvasMockup() {
  return (
    <MockupFrame className="h-[30rem] grow">
      <LazyMount>
        <Board />
      </LazyMount>
    </MockupFrame>
  );
}
