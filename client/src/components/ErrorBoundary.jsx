import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected display error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F6F7] text-[#1A1D21] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white p-6 space-y-3">
            <h1 className="text-lg font-bold">Something went wrong</h1>
            <p className="text-sm text-[#6B7280]">
              We hit an unexpected issue rendering this view. Reload to recover the live feed.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-lg bg-[#0B6E4F] px-4 py-2 text-sm font-semibold text-white hover:opacity-95"
            >
              Reload Match Centre
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
