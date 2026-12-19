import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { LazyMount } from "../../../components/lazy-mount";
import type { GraphView } from "./graph-view";

// Sigma needs WebGL, which the server does not have.
const View = dynamic(() => import("./graph-view").then((module) => module.GraphView), {
  ssr: false,
});

export function LazyGraphView(props: ComponentProps<typeof GraphView>) {
  return (
    <LazyMount>
      <View {...props} />
    </LazyMount>
  );
}
