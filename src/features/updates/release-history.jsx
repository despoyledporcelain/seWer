import React, { useState } from 'react';
import archive from '../../../release-notes/archive.json';
import { Disclosure, DisclosureLayout } from '../../shared/ui/disclosure.jsx';

const releaseFiles = import.meta.glob('../../../release-notes/v*.txt', { eager:true, query:'?raw', import:'default' });
const releases = { ...archive };

for (const [path, notes] of Object.entries(releaseFiles)) {
  const tag = path.split('/').pop().slice(0, -4);
  if (/^v\d+\.\d+\.\d+$/.test(tag)) releases[tag] = { ...releases[tag], RU:notes };
}

const versionOrder = new Intl.Collator('en', { numeric:true });
const history = Object.entries(releases).sort(([a], [b]) => versionOrder.compare(b, a));

function formatNotes(notes) {
  const blocks = [];
  for (const rawLine of notes.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^(Что нового в|Хотфикс) seWer \d+\.\d+\.\d+$/.test(line)) continue;
    const bullet = line.match(/^[-•]\s+(.+)$/);
    if (bullet) {
      const last = blocks.at(-1);
      if (last?.kind === 'list') last.items.push(bullet[1]);
      else blocks.push({ kind:'list', items:[bullet[1]] });
    } else if (line.startsWith('### ')) {
      blocks.push({ kind:'heading', text:line.slice(4) });
    } else {
      blocks.push({ kind:'paragraph', text:line });
    }
  }
  return blocks;
}

export function ReleaseHistory({ currentVersion, language, title, installedLabel, reduced }) {
  const [expanded, setExpanded] = useState(false);
  const [selectedTag, setSelectedTag] = useState(null);
  const installed = currentVersion?.replace(/^v/, '');
  return (
    <DisclosureLayout reduced={reduced} motionKey={expanded ? selectedTag : false}>
      <h2 className="settings-release-heading">
        <button type="button" className="settings-release-toggle" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {title}
          <span className="settings-release-chevron" aria-hidden="true"/>
        </button>
      </h2>
      <Disclosure open={expanded}>
        <div className="settings-release-history">
          {history.map(([tag, notes]) => {
            const isCurrent = tag.slice(1) === installed;
            const selected = tag === selectedTag;
            return (
              <div className="settings-release-entry" key={tag} data-selected={selected}>
                <button type="button" className="settings-release-toggle" aria-expanded={selected}
                  onClick={() => setSelectedTag(selected ? null : tag)}>
                  <span className="settings-release-version">{tag}</span>
                  {isCurrent && <span className="settings-release-installed">{installedLabel}</span>}
                  <span className="settings-release-chevron" aria-hidden="true"/>
                </button>
                <Disclosure open={selected}>
                  <div className="settings-release-body">
                    {formatNotes(notes[language] || notes.RU).map((block, index) => {
                      if (block.kind === 'heading') return <h3 key={index}>{block.text}</h3>;
                      if (block.kind === 'list') return <ul key={index}>
                        {block.items.map((item, position) => <li key={position}>{item}</li>)}
                      </ul>;
                      return <p key={index}>{block.text}</p>;
                    })}
                  </div>
                </Disclosure>
              </div>
            );
          })}
        </div>
      </Disclosure>
    </DisclosureLayout>
  );
}
