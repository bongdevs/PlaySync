import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  Button,
  Input,
  MobileBottomNavigation,
  ObsOverlayShell,
  PublicMarketingShell,
} from './index.js';

describe('PlaySync UI accessibility contracts', () => {
  it('connects field labels, descriptions, and invalid state', () => {
    const markup = renderToStaticMarkup(
      createElement(Input, {
        id: 'email',
        label: 'Email address',
        error: 'Enter a valid email.',
        defaultValue: 'invalid',
      }),
    );

    expect(markup).toContain('for="email"');
    expect(markup).toContain('aria-describedby="email-description"');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('id="email-description"');
  });

  it('exposes loading state and prevents duplicate button actions', () => {
    const markup = renderToStaticMarkup(createElement(Button, { loading: true }, 'Save'));

    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('disabled=""');
    expect(markup).toContain('Save');
  });

  it('marks the active mobile navigation destination', () => {
    const markup = renderToStaticMarkup(
      createElement(MobileBottomNavigation, {
        items: [
          { label: 'Score', href: '#score', active: true },
          { label: 'Timeline', href: '#timeline' },
        ],
      }),
    );

    expect(markup).toContain('aria-label="Primary mobile navigation"');
    expect(markup).toContain('aria-current="page"');
  });

  it('keeps the OBS shell limited to a transparent overlay landmark', () => {
    const markup = renderToStaticMarkup(
      createElement(ObsOverlayShell, null, createElement('span', null, 'Score')),
    );

    expect(markup).toBe('<main class="ps-obs-shell"><span>Score</span></main>');
  });

  it('provides the marketing shell with named navigation', () => {
    const markup = renderToStaticMarkup(
      createElement(PublicMarketingShell, null, createElement('p', null, 'Product content')),
    );

    expect(markup).toContain('aria-label="Main navigation"');
    expect(markup).toContain('<main><p>Product content</p></main>');
  });
});
