"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  recovering: boolean;
}

/** New deploys rename hashed chunk files; a tab left open from before the
 * deploy still references the old names, which now 404. A reload fetches
 * the current build and fixes it — the in-place "Try again" cannot, since
 * it only resets component state, not the stale chunk reference. */
const CHUNK_LOAD_ERROR_PATTERN = /Loading (chunk|CSS chunk) [\w.-]+ failed/i;
const CHUNK_RELOAD_FLAG = "mtm_chunk_reload_attempted";

function isChunkLoadError(error: Error): boolean {
  return error.name === "ChunkLoadError" || CHUNK_LOAD_ERROR_PATTERN.test(error.message);
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, recovering: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, recovering: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
      console.error("ErrorBoundary caught:", error, info.componentStack);
    }
    if (typeof window === "undefined" || !isChunkLoadError(error)) return;
    // Only auto-reload once per session — a chunk error that persists after
    // a reload is a real outage, not a stale build, and should surface normally.
    if (window.sessionStorage.getItem(CHUNK_RELOAD_FLAG)) return;
    window.sessionStorage.setItem(CHUNK_RELOAD_FLAG, "1");
    this.setState({ recovering: true });
    window.location.reload();
  }

  render() {
    if (this.state.recovering) {
      return (
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground">
          Updating to the latest version…
        </div>
      );
    }
    if (this.state.hasError && this.state.error) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <Card className="mx-auto max-w-md border-destructive/50">
          <CardHeader>
            <CardTitle>Something went wrong</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">{this.state.error.message}</p>
            <Button
              variant="outline"
              onClick={() => this.setState({ hasError: false, error: null })}
            >
              Try again
            </Button>
          </CardContent>
        </Card>
      );
    }
    return this.props.children;
  }
}
