import { useEffect, useId, useRef, useState } from 'react';
import { browser } from 'wxt/browser';

import { HOST_SOURCE_URL, installCommand, UNINSTALL_COMMAND } from '../agents/install';
import { AGENTS_CHANNEL, type AgentsPortEvent, type AgentInfo } from '../lib/agents-protocol';
import { AGENT_IDS, AGENT_LABEL, WEB_SITES, WEB_SITE_ORIGIN, type WebSite } from '../providers/agent';
import { agentHostApis, askWebSite, detectAgents, isInstalled, type RuntimePort } from '../providers/agents';
import { requestOrigins } from '../providers/permissions';
import type { Settings } from '../providers/types';
import { Icon } from './Icon';

const WEB_SITE_LABEL: Record<WebSite, string> = {
  gemini: 'Gemini',
  claude: 'claude.ai',
  chatgpt: 'ChatGPT',
};

const POLL_MS = 1500;
const POLL_LIMIT = 80;
const CONNECTING_KEY = 'kriko.agents.connecting.v1';

function versionOf(version: string): string {
  return version.replace(/\s*\(.*\)$/, '').trim();
}

export function AgentsSettings(props: { settings: Settings; onSave: (patch: Partial<Settings>) => Promise<Settings> }) {
  const tr = props.settings.language === 'tr';
  const agent = props.settings.agent;
  const modelId = useId();
  const [agents, setAgents] = useState<AgentInfo[] | null>(null);
  const [missing, setMissing] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [modelDraft, setModelDraft] = useState(agent.model);
  const alive = useRef(true);
  const pollTimer = useRef(0);

  useEffect(() => setModelDraft(agent.model), [agent.model]);

  const save = (patch: Partial<Settings['agent']>) => props.onSave({ agent: { ...agent, ...patch } });

  useEffect(() => {
    alive.current = true;
    const check = async () => {
      const reply = await detectAgents(agentHostApis());
      if (!alive.current) return false;
      if (reply.state === 'not-installed') {
        setAgents([]);
        setMissing(reply.error);
        return false;
      }
      setAgents(reply.agents);
      setMissing('');
      const found = reply.agents.filter((item) => item.found);
      if (found.length === 1 && found[0].agent !== props.settings.agent.id) void save({ id: found[0].agent as Settings['agent']['id'] });
      return true;
    };
    const stop = () => {
      alive.current = false;
      window.clearInterval(pollTimer.current);
    };
    window.addEventListener('pagehide', stop);
    const startPolling = () => {
      setWaiting(true);
      const started = Date.now();
      window.clearInterval(pollTimer.current);
      pollTimer.current = window.setInterval(() => {
        void check().then((ok) => {
          if (!alive.current) return;
          if (ok) {
            window.clearInterval(pollTimer.current);
            sessionStorage.removeItem(CONNECTING_KEY);
            setWaiting(false);
            setNote(tr ? 'Bağlandı. Kriko artık bu ajanı çağırabiliyor.' : 'Connected. Kriko can call this agent now.');
          } else if (Date.now() - started > POLL_MS * POLL_LIMIT) {
            window.clearInterval(pollTimer.current);
            sessionStorage.removeItem(CONNECTING_KEY);
            setWaiting(false);
            setNote(tr ? 'Kuruluma rastlanmadı. Dosyayı çalıştırdıysan tarayıcıyı yeniden yükle.' : 'The install was not picked up. If you ran the file, reload the browser.');
          }
        });
      }, POLL_MS);
    };
    void check().then((ok) => {
      if (!ok && alive.current && sessionStorage.getItem(CONNECTING_KEY) === '1') startPolling();
    });
    return () => {
      stop();
      window.removeEventListener('pagehide', stop);
    };
  }, []);

  const command = installCommand(browser.runtime.id);

  const copy = async (text: string) => {
    setBusy('copy');
    setNote('');
    try {
      await navigator.clipboard.writeText(text);
      setNote(tr ? 'Komut kopyalandı.' : 'Command copied.');
    } catch {
      setNote(tr ? 'Kopyalanamadı; komutu seçip kopyala.' : 'Could not copy; select the command and copy it.');
    } finally {
      setBusy('');
    }
  };

  const connect = async () => {
    await copy(command);
    try {
      sessionStorage.setItem(CONNECTING_KEY, '1');
      setWaiting(true);
      const started = Date.now();
      window.clearInterval(pollTimer.current);
      pollTimer.current = window.setInterval(() => {
        void detectAgents(agentHostApis()).then((reply) => {
          if (!alive.current) return;
          if (reply.state === 'ok') {
            window.clearInterval(pollTimer.current);
            sessionStorage.removeItem(CONNECTING_KEY);
            setAgents(reply.agents);
            setMissing('');
            setWaiting(false);
            setNote(tr ? 'Bağlandı.' : 'Connected.');
          } else if (Date.now() - started > POLL_MS * POLL_LIMIT) {
            window.clearInterval(pollTimer.current);
            sessionStorage.removeItem(CONNECTING_KEY);
            setWaiting(false);
          }
        });
      }, POLL_MS);
    } catch {
      setWaiting(false);
    }
  };

  const test = async () => {
    setBusy('test');
    setNote('');
    let port: RuntimePort | undefined;
    try {
      const apis = agentHostApis();
      const runtimeConnect = (apis.runtime as { connect?: (info?: { name?: string }) => RuntimePort } | undefined)?.connect;
      const openPort = runtimeConnect?.bind(apis.runtime) ?? apis.connect?.bind(apis);
      port = openPort?.({ name: AGENTS_CHANNEL });
      if (!port) throw new Error(tr ? 'Kriko arka planına ulaşılamadı.' : 'The Kriko background is not reachable.');
      const text = await new Promise<string>((resolve) => {
        const id = crypto.randomUUID();
        let reply = '';
        port!.onMessage.addListener((raw) => {
          const event = raw as AgentsPortEvent;
          if (event.id !== id) return;
          if (event.kind === 'text' && event.text) reply += event.text;
          if (event.kind === 'result') resolve(reply);
        });
        port!.onDisconnect.addListener(() => resolve(reply));
        port!.postMessage({ type: 'agents:run', id, agent: agent.id, prompt: 'Reply with exactly: OK', system: '', model: modelDraft, timeoutMs: 90_000 });
      });
      setNote(`${tr ? 'Yanıt' : 'Answer'}: ${text.slice(0, 200) || (tr ? 'boş' : 'empty')}`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : (tr ? 'Test başarısız oldu.' : 'The test failed.'));
    } finally {
      try { port?.disconnect(); } catch { /* port may already be closed */ }
      setBusy('');
    }
  };

  const tryWeb = async () => {
    setBusy('web');
    setNote('');
    try {
      const granted = await requestOrigins([`${WEB_SITE_ORIGIN[agent.webSite]}/*`]);
      if (!granted) {
        setNote(tr ? 'Sitedeki sohbet için izin verilmedi.' : 'Permission for the chat site was not granted.');
        return;
      }
      const outcome = await askWebSite(agentHostApis(), agent.webSite, tr ? 'Yalnızca "merhaba" yaz.' : 'Reply with exactly: hello', { timeoutMs: 60_000 });
      setNote(outcome.ok ? `${WEB_SITE_LABEL[agent.webSite]}: ${outcome.text.slice(0, 200)}` : outcome.error);
    } finally {
      setBusy('');
    }
  };

  const connected = Boolean(agents && isInstalled(agents));

  return (
    <section className="card stack agent-settings">
      <div className="spread">
        <span className="label">{tr ? 'Bilgisayarındaki AI ajanları' : 'AI agents on this computer'}</span>
        {agents && <span className={`chip${connected ? ' is-on' : ''}`}>{connected ? (tr ? 'bağlı' : 'connected') : (tr ? 'kurulu değil' : 'not installed')}</span>}
      </div>

      {!connected && (
        <div className="stack">
          <p className="hint">
            {tr
              ? 'Kriko, bu bilgisayarda kurulu bir AI ajanını (Claude Code, Codex, Vibe) yanıt için kullanabilir. Bu komutu bir terminalde bir kez çalıştır: açık kaynaklı küçük bir yardımcı kurar. Yardımcı, yalnızca Kriko’ya bir soru sorduğunda ajanı başlatır. Node.js 20 veya üzeri gerekir.'
              : 'Kriko can let an AI agent you already have (Claude Code, Codex, Vibe) answer. Run this command once in a terminal: it installs a small open-source helper that starts the agent only when you ask Kriko something. Needs Node.js 20 or newer.'}
          </p>
          <code className="setup-code">{command}</code>
          <div className="row wrap">
            <button type="button" className="button small" disabled={busy !== ''} onClick={() => void connect()}>
              {busy === 'copy' ? '…' : (tr ? 'Komutu kopyala' : 'Copy command')}
            </button>
            <a className="button ghost small" href={HOST_SOURCE_URL} target="_blank" rel="noopener noreferrer">
              {tr ? 'Kodu oku' : 'Read the code'}
            </a>
          </div>
          {waiting && <span className="hint">{tr ? 'Yardımcı bekleniyor… komutu çalıştır, sonra bu pencereye dön.' : 'Waiting for the helper… run the command, then come back here.'}</span>}
          {!waiting && missing && <span className="hint">{missing}</span>}
        </div>
      )}

      {agents && agents.length > 0 && (
        <div className="list flush">
          {AGENT_IDS.map((id) => {
            const info = agents.find((item) => item.agent === id);
            const found = info?.found === true;
            return (
              <button key={id} type="button" className="list-link agent-row" aria-pressed={agent.id === id} disabled={!found} onClick={() => void save({ id })} title={info?.version ?? ''}>
                <span className="lead" aria-hidden="true">{AGENT_LABEL[id][0]}</span>
                <span className="grow stack" style={{ gap: 3 }}>
                  <span className="title">{AGENT_LABEL[id]}</span>
                  <span className="sub">{found ? versionOf(info!.version) : (tr ? 'kurulu değil' : 'not found')}</span>
                </span>
                {agent.id === id && found && <Icon name="check" size={18} />}
              </button>
            );
          })}
        </div>
      )}
      {note && <span className="hint">{note}</span>}
      {connected && (
        <div className="row wrap">
          <button type="button" className="button ghost small" disabled={busy !== ''} onClick={() => void test()}>
            {busy === 'test' ? '…' : (tr ? 'Ajanı test et' : 'Test the agent')}
          </button>
        </div>
      )}
      {connected && (
        <details className="setup-details">
          <summary>{tr ? 'Yardımcıyı kaldır' : 'Remove the helper'}</summary>
          <div className="setup-guide">
            <code className="setup-code">{UNINSTALL_COMMAND}</code>
            <button type="button" className="button ghost small" disabled={busy !== ''} onClick={() => void copy(UNINSTALL_COMMAND)}>
              {tr ? 'Komutu kopyala' : 'Copy command'}
            </button>
          </div>
        </details>
      )}

      <div className="field">
        <label htmlFor={modelId} className="label">{tr ? 'Model (isteğe bağlı)' : 'Model (optional)'}</label>
        <input
          id={modelId}
          className="input"
          value={modelDraft}
          placeholder={tr ? 'Ajanın varsayılanı' : 'The agent’s default'}
          onChange={(event) => setModelDraft(event.target.value)}
          onBlur={() => { if (modelDraft !== agent.model) void save({ model: modelDraft }); }}
        />
      </div>

      <details className="setup-details">
        <summary>{tr ? 'Deneysel · Web sohbeti (DOM) yolu' : 'Experimental · web chat (DOM) route'}</summary>
        <div className="setup-guide">
          <p className="hint">
            {tr
              ? 'Açık bir sohbet sekmesine soruyu yazar ve yanıtı okur. Yalnızca sen tıkladığında ve site iznini verdiğinde çalışır; giriş otomatik yapılmaz, arka planda hiçbir şey okunmaz. Sitenin arayüzü değişirse kırılabilir.'
              : 'Types the question into an open chat tab and reads the reply. Only when you click and grant the site permission; never signs in and never reads the page in the background. It can break when a site changes its layout.'}
          </p>
          <div className="row wrap">
            {WEB_SITES.map((site) => (
              <button key={site} type="button" className="chip" aria-pressed={agent.webSite === site} onClick={() => void save({ webSite: site })}>
                {WEB_SITE_LABEL[site]}
              </button>
            ))}
          </div>
          <button type="button" className="button ghost small" disabled={busy !== ''} onClick={() => void tryWeb()}>
            {busy === 'web' ? '…' : (tr ? 'Sekmede dene' : 'Try in the tab')}
          </button>
        </div>
      </details>
      <span className="hint">
        {tr
          ? 'Claude Desktop, ChatGPT masaüstü ve benzeri uygulamaların eklentiden çağrılabilecek bir API’si yok; bu yüzden listelenmez.'
          : 'Claude Desktop, the ChatGPT desktop app and similar have no API the extension can call, so they are not offered here.'}
      </span>
    </section>
  );
}
