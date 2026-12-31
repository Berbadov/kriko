import { useEffect, useState } from 'react';

import { visualsToPlainText } from '@engine/visuals';
import { deleteThread, listThreads, type ThreadRecord } from '../storage/threads';
import { Icon } from './Icon';

export function HistoryView(props: {
  language: 'en' | 'tr';
  as?: 'main' | 'div';
  onOpen: (thread: ThreadRecord) => void;
  onAsk: () => void;
}) {
  const [threads, setThreads] = useState<ThreadRecord[]>([]);
  const tr = props.language === 'tr';
  const Wrapper = props.as ?? 'main';
  const load = () => void listThreads().then(setThreads);
  useEffect(load, []);
  return (
    <Wrapper className="screen">
      <div className="spread">
        <h1 className="screen-title">{tr ? 'Geçmiş' : 'History'}</h1>
        <button type="button" className="button small" onClick={props.onAsk}>{tr ? 'Yeni sohbet' : 'New chat'}</button>
      </div>
      {!threads.length ? (
        <div className="empty">{tr ? 'Henüz bir sohbet yok.' : 'No conversations yet.'}</div>
      ) : (
        <div className="card list">
          {threads.map((thread) => {
            const last = thread.messages.at(-1);
            const snippet = last?.text ? visualsToPlainText(last.text).replace(/\s+/g, ' ').trim().slice(0, 70) : '';
            return (
              <div className="list-row" key={thread.id}>
                <button
                  type="button"
                  className="grow stack"
                  style={{ background: 'transparent', border: 0, textAlign: 'left', padding: 0, gap: 3 }}
                  onClick={() => props.onOpen(thread)}
                >
                  <span className="title">{thread.title}</span>
                  <span className="sub">
                    {new Date(thread.updatedAt).toLocaleString(props.language === 'tr' ? 'tr-TR' : 'en-GB')}
                    {snippet ? ` · ${snippet}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-button tip"
                  data-tip={tr ? 'Sil' : 'Delete'}
                  aria-label={tr ? 'Sohbeti sil' : 'Delete conversation'}
                  onClick={() => void deleteThread(thread.id).then(load)}
                >
                  <Icon name="close" size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </Wrapper>
  );
}
