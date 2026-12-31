import { Component, type ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button, EmptyState } from "./ui";

/** Keeps a screen that can't load (usually no connection) from taking the whole app down with it. */
export class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert">
        <EmptyState
          icon={TriangleAlert}
          title="This page didn’t open"
          action={
            <Button icon={RotateCw} onClick={() => window.location.reload()}>
              Try again
            </Button>
          }
        >
          Check your connection, then try again. The rest of the app still works.
        </EmptyState>
      </div>
    );
  }
}
