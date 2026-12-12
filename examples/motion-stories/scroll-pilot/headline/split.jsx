import React from 'react';
import { createRoot } from 'react-dom/client';
import SplitText from '../node_modules/.cache/react-bits/SplitText.jsx';

export function renderHeadline(element, title, onComplete) {
  const root = createRoot(element);
  root.render(<SplitText text={title} tag="h1" splitType="chars" trigger="load" effect="rise"
    textAlign="left" duration={0.65} delay={45} onLetterAnimationComplete={onComplete} />);
  return root;
}
