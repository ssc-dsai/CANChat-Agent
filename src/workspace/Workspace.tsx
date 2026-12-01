import { useEffect, useState } from 'preact/hooks';
import type { BackgroundEvent } from '../shared/messages';
import type { AgentStatus, ChatMessageView, DataExport, FileArtifact, PlanView } from '../shared/types';
import { CapabilitiesSection } from '../sidebar/CapabilitiesSection';
import { SkillsSection } from '../sidebar/SkillsSection';
import { useT } from '../sidebar/i18n';
import { AutomationsPage } from './AutomationsPage';
import { ConsoleSettingsPage } from './ConsoleSettingsPage';
import { ModelProfilesSection } from './ModelProfilesSection';
import { ModelSection } from './ModelSection';
import { ProvidersSection } from './ProvidersSection';
import { VaultSection } from './VaultSection';
import { AdvancedSettingsSection } from './AdvancedSettingsSection';
import { DataViewer } from './DataViewer';
import { ImageViewer } from './ImageViewer';
import { MemoryPage } from './MemoryPage';
import { MemorySection } from '../sidebar/MemorySection';
import { ProductsPage } from './ProductsPage';
import { ProjectsPage } from './ProjectsPage';
import { AuditPage } from './AuditPage';
import { JobsPage } from './JobsPage';

type WorkspaceView = 'chat' | 'projects' | 'tools' | 'skills' | 'models' | 'memory' | 'automations' | 'jobs' | 'products' | 'audit' | 'data' | 'image' | 'settings';
const VALID_VIEWS: WorkspaceView[] = ['chat', 'projects', 'tools', 'skills', 'models', 'memory', 'automations', 'jobs', 'products', 'audit', 'data', 'image', 'settings'];

function initialView(): WorkspaceView {
  const fromHash = location.hash.slice(1) as WorkspaceView;
  return VALID_VIEWS.includes(fromHash) ? fromHash : 'chat';
}

export function Workspace() {
  const t = useT();
  const [status, setStatus] = useState<AgentStatus>('idle');
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [view, setView] = useState<WorkspaceView>(initialView);
  const [exports, setExports] = useState<DataExport[]>([]);
  const [focusedExport, setFocusedExport] = useState<DataExport | null>(null);
  const [focusedImage, setFocusedImage] = useState<string | null>(null);
  const [focusedFileArtifact, setFocusedFileArtifact] = useState<FileArtifact | null>(null);
  const [port, setPort] = useState<chrome.runtime.Port | null>(null);
  const [memoryToReview, setMemoryToReview] = useState(0);

  // Facts waiting in the memory review queue, shown as a count on the nav.
  useEffect(() => {
    const count = (graph: unknown) => {
      const nodes = (graph as { nodes?: Array<{ status?: string }> } | undefined)?.nodes;
      setMemoryToReview(Array.isArray(nodes) ? nodes.filter((n) => n?.status === 'pending').length : 0);
    };
    void chrome.storage.local.get('ba_memory_graph').then((r) => count(r.ba_memory_graph));
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes.ba_memory_graph) count(changes.ba_memory_graph.newValue);
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);
  const [input, setInput] = useState('');

  useEffect(() => {
    const p = chrome.runtime.connect({ name: 'sidebar' });
    p.postMessage({ type: 'get_state' });
    p.onMessage.addListener((event: BackgroundEvent) => {
      switch (event.type) {
        case 'full_state':
          setStatus(event.status);
          setMessages(event.messages);
          setPlan(event.plan);
          break;
        case 'chat_message': {
          setMessages((m) => [...m, event.message]);
          const exp = event.message.dataExport;
          if (exp) {
            setExports((prev) => {
              const next = prev.find((d) => d === exp) ? prev : [...prev, exp];
              if (next.length > 0) setFocusedExport(next[next.length - 1]);
              return next;
            });
          }
          if (event.message.fileArtifact) {
            setFocusedFileArtifact(event.message.fileArtifact);
          }
          if (event.message.images && event.message.images.length > 0) {
            setFocusedImage(event.message.images[0]);
          }
          break;
        }
        case 'status':
          setStatus(event.status);
          break;
        case 'plan_update':
          setPlan(event.plan);
          break;
      }
    });
    p.onDisconnect.addListener(() => {
      setPort(null);
    });
    setPort(p);
    return () => p.disconnect();
  }, []);

  const busy = status !== 'idle';
  const send = () => {
    const text = input.trim();
    if (!text || !port || busy) return;
    port.postMessage({ type: 'user_message', text });
    setInput('');
  };

  const latestExport = exports.length > 0 ? exports[exports.length - 1] : null;
  const displayExport = focusedExport ?? latestExport;

  const rightPane = () => {
    switch (view) {
      case 'projects':
        return <ProjectsPage />;
      case 'tools':
        return <CapabilitiesSection defaultOpen />;
      case 'skills':
        return (
          <div class="ws-skills-page">
            <SkillsSection />
          </div>
        );
      case 'models':
        return (
          <div class="ws-models-page">
            <ModelSection />
            <VaultSection />
            <AdvancedSettingsSection />
            <ModelProfilesSection />
            <ProvidersSection />
          </div>
        );
      case 'memory':
        return (
          <div class="ws-memory-view">
            <MemorySection />
            <MemoryPage />
          </div>
        );
      case 'automations':
        return <AutomationsPage />;
      case 'jobs':
        return <JobsPage />;
      case 'products':
        return <ProductsPage />;
      case 'audit':
        return <AuditPage />;
      case 'settings':
        return <ConsoleSettingsPage />;
      case 'data':
        return displayExport
          ? <DataViewer data={displayExport} allExports={exports} onSelectExport={setFocusedExport} />
          : <div class="ws-placeholder">No data export to view.</div>;
      case 'image':
        return focusedImage ? <ImageViewer imageUrl={focusedImage} /> : <div class="ws-placeholder">No image to view.</div>;
      default:
        if (!latestExport && !focusedImage && !focusedFileArtifact) {
          return (
            <div class="ws-chat-empty">
              <strong>{t('workspace.chat.emptyTitle')}</strong>
              <p>{t('workspace.chat.empty')}</p>
            </div>
          );
        }
        return (
          <div class="ws-detail-panes">
            {latestExport && (
              <div class="ws-detail-card" onClick={() => setView('data')}>
                <strong>Latest data</strong>
                <p>{latestExport.title} ({latestExport.rows.length} rows{exports.length > 1 ? `, ${exports.length} exports` : ''})</p>
              </div>
            )}
            {focusedImage && (
              <div class="ws-detail-card" onClick={() => setView('image')}>
                <strong>Latest image</strong>
                <img src={focusedImage} alt="captured snapshot" class="ws-thumb" />
              </div>
            )}
            {focusedFileArtifact && (
              <div class="ws-detail-card">
                <strong>Latest file</strong>
                <p>{focusedFileArtifact.filename}</p>
              </div>
            )}
          </div>
        );
    }
  };

  const navBtn = (v: WorkspaceView, label: string) => (
    <button
      class={`ws-nav-btn ${view === v ? 'is-active' : ''}`}
      aria-current={view === v ? 'page' : undefined}
      onClick={() => setView(v)}
    >
      {label}
    </button>
  );
  // Approvals and sign-in prompts are answered in the side panel (it shows the
  // full action); here we only make sure the user knows one is waiting.
  const attention =
    status === 'awaiting_approval' ? t('workspace.attention.approval')
    : status === 'auth_required' ? t('workspace.attention.auth')
    : null;
  const openSidePanel = () => {
    chrome.windows.getCurrent((w) => {
      if (w.id !== undefined) void chrome.sidePanel.open({ windowId: w.id }).catch(() => {});
    });
  };

  return (
    <div class="ws-root">
      <header class="ws-header glass-surface">
        <span class="ws-title">CANChat Agent</span>
        <nav class="ws-nav" aria-label="CANChat Agent">
          <div class="ws-nav-group" role="group" aria-label={t('workspace.nav.group.work')}>
            {navBtn('chat', t('workspace.nav.chat'))}
            {navBtn('projects', t('workspace.nav.projects'))}
            {navBtn('products', t('workspace.nav.products'))}
            {displayExport && navBtn('data', `${t('workspace.nav.data')}${exports.length > 1 ? ` (${exports.length})` : ''}`)}
            {focusedImage && navBtn('image', t('workspace.nav.image'))}
          </div>
          <div class="ws-nav-group" role="group" aria-label={t('workspace.nav.group.agent')}>
            {navBtn('memory', memoryToReview > 0 ? `${t('workspace.nav.memory')} (${memoryToReview})` : t('workspace.nav.memory'))}
            {navBtn('skills', t('workspace.nav.skills'))}
            {navBtn('tools', t('workspace.nav.tools'))}
            {navBtn('automations', t('workspace.nav.automations'))}
            {navBtn('jobs', t('workspace.nav.jobs'))}
          </div>
          <div class="ws-nav-group" role="group" aria-label={t('workspace.nav.group.admin')}>
            {navBtn('models', t('workspace.nav.models'))}
            {navBtn('audit', t('workspace.nav.audit'))}
            {navBtn('settings', t('workspace.nav.settings'))}
          </div>
        </nav>
        <span class={`ws-status ws-status-${status}`} role="status">
          <span class="ws-dot" />
          {t(`status.${status}`)}
        </span>
      </header>
      {attention && (
        <div class="ws-attention" role="alert">
          <span>{attention}</span>
          <button class="ws-btn ws-btn-primary" onClick={openSidePanel}>{t('workspace.attention.open')}</button>
        </div>
      )}
      <div class="ws-body">
        {/* The sidebar is chat context for every view and isn't useful on dedicated pages. */}
        {view !== 'data' && view !== 'image' && (
          <aside class="ws-sidebar">
            <div class="ws-message-list">
              {messages.length === 0 && <p class="ws-message-empty">{t('workspace.chat.noMessages')}</p>}
              {messages.map((m, i) => (
                <div key={i} class={`ws-msg ws-msg-${m.role}`}>
                  <span class="ws-msg-role">{t(`workspace.role.${m.role === 'user' ? 'user' : m.role === 'assistant' ? 'assistant' : 'notice'}`)}</span>
                  {m.text && <p>{m.text.length > 200 ? `${m.text.slice(0, 200)}…` : m.text}</p>}
                  {m.dataExport && <span class="ws-tag">Table: {m.dataExport.title}</span>}
                  {m.fileArtifact && <span class="ws-tag">File: {m.fileArtifact.filename}</span>}
                  {m.images && <span class="ws-tag">{m.images.length} image(s)</span>}
                </div>
              ))}
            </div>
            {plan && (
              <div class="ws-plan">
                <strong>Plan</strong>
                {plan.steps.map((s, i) => (
                  <div key={i} class={`ws-plan-step ws-plan-${s.status}`}>{s.text}</div>
                ))}
              </div>
            )}
            <div class="ws-composer">
              <textarea
                class="ws-composer-input"
                value={input}
                aria-label={t('workspace.composer.placeholder')}
                placeholder={busy ? t('workspace.composer.working') : t('workspace.composer.placeholder')}
                disabled={!port}
                onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button class="ws-btn ws-btn-primary" disabled={!input.trim() || busy || !port} onClick={send}>{t('chat.send')}</button>
            </div>
          </aside>
        )}
        <main class="ws-main">
          {rightPane()}
        </main>
      </div>
    </div>
  );
}
