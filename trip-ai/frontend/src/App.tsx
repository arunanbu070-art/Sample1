import React from 'react';
import { Dashboard } from './components/Dashboard';
import './styles/global.css';

function App() {
  return (
    <div className="app-wrapper">
      {/* Hero Header */}
      <header className="hero-header">
        <div className="hero-icon">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="#3b82f6"/>
            <circle cx="18" cy="18" r="4" fill="#10b981" opacity="0.9"/>
            <path d="M17 18l1 1 2-2" stroke="white" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <h1>Traffic &amp; Route Optimization System</h1>
        <p className="hero-subtitle">Choose your preferences and let us find the fastest, most efficient route for you.</p>
      </header>

      {/* Main Two-Column Layout */}
      <main className="main-layout">
        <Dashboard />
      </main>

      {/* Footer */}
      <footer className="app-footer">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" fill="#64748b"/>
        </svg>
        <span>Your data is secure and used only for route optimization</span>
      </footer>
    </div>
  );
}

export default App;
