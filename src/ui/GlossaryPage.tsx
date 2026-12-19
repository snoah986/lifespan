/** Help and glossary page (B-S-03): searchable plain-words explanation of every term the UI uses. */
import { useState } from 'react';
import { PanelHead } from './kit';
import { searchGlossary } from './frame/glossary';

export function GlossaryPage() {
  const [q, setQ] = useState('');
  const results = searchGlossary(q);
  const groups = [...new Set(results.map((r) => r.group))];
  return (
    <div className="glossary-page">
      <PanelHead kicker="Help" title="What the words mean">
        <p className="meta">Every term the screens use, in plain words. Type to search, or scroll the list.</p>
      </PanelHead>
      <label className="glossary-search">
        <span>Search terms</span>
        <input data-nav data-autofocus type="search" value={q} placeholder="Try “estate”, “heat” or “paranoia”" onChange={(e) => setQ(e.target.value)} />
      </label>
      {results.length === 0 ? (
        <p className="empty">No term matches “{q}”. Try a shorter word, or clear the search to see every term.</p>
      ) : (
        groups.map((group) => (
          <section key={group} className="glossary-group">
            <h2>{group}</h2>
            <dl className="glossary-list">
              {results.filter((r) => r.group === group).map((entry) => (
                <div key={entry.term}>
                  <dt>{entry.term}</dt>
                  <dd>{entry.text}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))
      )}
    </div>
  );
}
