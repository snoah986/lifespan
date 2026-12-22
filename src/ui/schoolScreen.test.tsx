import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ActionRow } from './SchoolPanel';

// B-PT-06: the school tabs do not float over content and look clickable, and option pickers are buttons.
describe('school screen (B-PT-06)', () => {
  const css = readFileSync(join(__dirname, 'styles.css'), 'utf8');

  it('does not make the school tab bar sticky and gives its buttons a visible clickable style', () => {
    const rule = css.match(/\.school-tabs \{[^}]*\}/)?.[0] ?? '';
    expect(rule).toMatch(/position: static/);
    expect(css).toMatch(/\.school-tabs button \{[^}]*cursor: pointer/);
    expect(css).toMatch(/\.school-tabs button \{[^}]*border: 1px solid/);
    expect(css).toMatch(/\.school-tabs button\.active \{[^}]*var\(--accent\)/);
  });

  it('renders club and sport options as labelled buttons, not a browser dropdown', () => {
    const action = {
      id: 'sport',
      label: 'School sport',
      hint: 'Pick one.',
      available: true,
      options: [
        { id: 'football', label: 'Football' },
        { id: 'athletics', label: 'Athletics', reason: 'Closed this term.' },
      ],
    } as unknown as Parameters<typeof ActionRow>[0]['action'];
    const html = renderToStaticMarkup(createElement(ActionRow, { action, onTake: () => {} }));
    expect(html).not.toContain('<select');
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Football');
    expect(html).toContain('Athletics');
  });
});
