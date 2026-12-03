import React from 'react';
import ReactDOM from 'react-dom/client';
import * as d3 from 'd3';
import App from './App.jsx';
import './styles.css';

// Prevent Rollup from tree-shaking d3-transition's Selection.prototype.transition side effect
if (typeof window !== 'undefined') {
  window.__d3Transition = d3.transition;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
