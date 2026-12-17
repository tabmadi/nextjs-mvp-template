import { LoadingBar } from "@/components/loading-bar";

// The root loading boundary: the bar shows while a page streams. A route can override it with its own version.
export default function Loading() {
  return <LoadingBar />;
}
