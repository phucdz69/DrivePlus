import React, { Component, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Chi tiết lỗi giao diện Admin:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
          <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-2xl text-slate-800">
            <div className="flex items-center gap-3 border-b border-red-100 pb-4 text-red-600">
              <span className="text-3xl">⚠️</span>
              <div>
                <h2 className="text-lg font-bold">Đã xảy ra sự cố hiển thị</h2>
                <p className="text-xs text-slate-500">Giao diện gặp lỗi trong quá trình khởi tạo một thành phần.</p>
              </div>
            </div>

            <div className="mt-4 max-h-48 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-xs text-red-300">
              {this.state.error?.message || 'Lỗi không xác định'}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  window.location.href = '/dispatch'
                }}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition"
              >
                Tải lại trang
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
