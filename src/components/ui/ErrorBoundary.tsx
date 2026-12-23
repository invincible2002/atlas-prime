"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  label?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage?: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || "Unexpected rendering error" };
  }

  componentDidCatch(error: Error) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[ATLAS PRIME ErrorBoundary]", error);
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div
          role="alert"
          className="glass-panel rounded-xl p-6 flex flex-col items-center justify-center text-center gap-3 min-h-[180px]"
        >
          <AlertTriangle className="h-6 w-6 text-amber-400" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-white">
              {this.props.label ?? "Module unavailable"}
            </p>
            <p className="mt-1 text-xs text-slate-400 max-w-md">
              {this.state.errorMessage ?? "Unable to render this visualization in your current browser context."}
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
