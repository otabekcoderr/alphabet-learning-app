import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportClientError } from '../services/errorMonitoring';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, _errorInfo: ErrorInfo): void {
    try {
      reportClientError({
        errorCode: error?.name || 'REACT_ERROR_BOUNDARY',
        message: error?.message || 'Unexpected render error',
      });
    } catch {
      // Never throw while reporting an error boundary crash
    }
  }

  private handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      // Ignore reload failures in restricted contexts
    }
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: '#FFFBF2',
          color: '#134E4A',
          fontFamily: "'Nunito', system-ui, -apple-system, sans-serif",
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '420px',
            background: '#FFFFFF',
            borderRadius: '24px',
            padding: '28px 22px',
            border: '2px solid #FDE68A',
            boxShadow: '0 10px 28px rgba(19, 78, 74, 0.08)',
          }}
        >
          <div style={{ fontSize: '44px', marginBottom: '12px' }} aria-hidden="true">
            🦊
          </div>
          <h1
            style={{
              fontFamily: "'Fredoka', 'Nunito', system-ui, sans-serif",
              fontSize: '24px',
              fontWeight: 700,
              margin: '0 0 10px',
              color: '#134E4A',
            }}
          >
            Kichik texnik uzilish bo‘ldi
          </h1>
          <p
            style={{
              fontSize: '15px',
              lineHeight: 1.5,
              margin: '0 0 22px',
              color: '#0F766E',
            }}
          >
            Xavotir olmang, natijalaringiz saqlangan. Sahifani yangilab davom etishingiz mumkin.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              width: '100%',
              border: 'none',
              borderRadius: '16px',
              padding: '14px 20px',
              fontSize: '16px',
              fontWeight: 800,
              color: '#FFFFFF',
              background: '#F97316',
              cursor: 'pointer',
              boxShadow: '0 4px 0 #C2410C',
            }}
          >
            Sahifani yangilash
          </button>
        </div>
      </div>
    );
  }
}
