import React from 'react';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { clearProjectFromIndexedDB } from '../utils/storage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected editor error',
    };
  }

  componentDidCatch(error: Error) {
    console.error('MiniCut UI crash recovered by ErrorBoundary:', error);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  handleResetStorage = async () => {
    await clearProjectFromIndexedDB();
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] w-full bg-[#0A0D11] text-[#EEF2F6] flex items-center justify-center p-5">
        <div className="max-w-md w-full rounded-2xl bg-[#0E141B] border border-[#1E2A38] p-6 space-y-4 shadow-2xl">
          <div className="flex items-center gap-3 text-amber-300">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="text-base font-bold">
              មានបញ្ហាបណ្ដោះអាសន្ន — Recovery Mode
            </h1>
          </div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            កម្មវិធីបានរក្សាទុកគម្រោងចុងក្រោយរបស់អ្នកដោយស្វ័យប្រវត្តិ។ អ្នកអាចព្យាយាមបន្តឡើងវិញ ឬផ្ទុកទំព័រសាជាថ្មី។
          </p>
          <p className="text-[11px] font-mono-tabular text-rose-300 bg-rose-950/40 border border-rose-900/50 rounded-xl p-2.5 break-words">
            {this.state.message}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="flex-1 min-h-[40px] px-4 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-[#042F2E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>ស្ដារឡើងវិញ / Retry</span>
            </button>
            <button
              type="button"
              onClick={this.handleResetStorage}
              className="min-h-[40px] px-3 rounded-xl bg-[#16202B] hover:bg-rose-950/60 text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>គម្រោងថ្មី / Reset</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
