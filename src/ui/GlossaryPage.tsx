/** Help and glossary page (B-S-03): searchable plain-words explanation of every term the UI uses. */
import { useState } from 'react';
import { searchGlossary } from './frame/glossary';

export function GlossaryPage() {
  const [q, setQ] = useState('');
  const results = searchGlossary(q);
  const groups = [...new Set(results.map((r) => r.group))];
  return (
    <div className="glossary-page">
      <h1>What the words mean</h1>
      <ul className="glossary-keys">
        <li><kbd>Enter</kbd> let time pass</li>
        <li><kbd>Space</kbd> or <kbd>Ctrl K</kbd> jump to a page</li>
        <li><kbd>1</kbd> to <kbd>9</kbd> pick an answer</li>
        <li><kbd>Esc</kbd> close</li>
      </ul>
      <label className="glossary-search">
        <span className="sr-only">Search the words</span>
        <input data-nav data-autofocus type="search" value={q} placeholder="Find a word" onChange={(e) => setQ(e.target.value)} />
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
