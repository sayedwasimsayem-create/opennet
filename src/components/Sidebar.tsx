import React, { useState } from 'react';
import {
  Check,
  Compass,
  FileSearch,
  Home,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import type { AppView, Conversation } from '../types/opennet';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'home', label: 'Dashboard', icon: Home },
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'research', label: 'Research', icon: FileSearch },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'maps', label: 'Maps & Places', icon: Compass },
  { id: 'video', label: 'Video Intel', icon: Video },
  { id: 'cyber', label: 'Cyber Defense', icon: Shield },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  mobileOpen,
  onCloseMobile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const filtered = searchQuery.trim()
    ? conversations.filter(
        (c) =>
          c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.messages.some((m) =>
            m.content.toLowerCase().includes(searchQuery.toLowerCase())
          )
      )
    : conversations;

  const commitRename = (id: string) => {
    if (editValue.trim()) {
      onRenameConversation(id, editValue.trim());
    }
    setEditingId(null);
  };

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[var(--bg-secondary)] border-r border-[var(--border-subtle)] text-[var(--text-primary)]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => {
            onSelectView('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none"
        >
          <img
            src="/src/assets/images/opennet_emblem_1796034411027.jpg"
            alt="OPENNET emblem"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover border border-[#292929] bg-[#050505]"
          />
          <div>
            <span className="font-display text-base font-bold tracking-wider block leading-tight">
              OPENNET
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] block">
              Intelligence Platform
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation drawer"
          className="lg:hidden inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary New Chat CTA */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C90020] px-4 py-2.5 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New Conversation</span>
        </button>
      </div>

      {/* Navigation Workspaces */}
      <nav aria-label="Main workspaces" className="px-2.5 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#C90020]/15 text-[#FF303D] border border-[#C90020]/40'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)] border border-transparent'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#FF303D]' : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Conversation History */}
      <div className="mt-4 flex flex-1 flex-col min-h-0 border-t border-[var(--border-subtle)] pt-3">
        <div className="px-3 pb-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Conversations
            </span>
            <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
              {conversations.length}
            </span>
          </div>
          <label className="relative block">
            <span className="sr-only">Search conversations</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search history..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="px-2 py-4 text-xs text-[var(--text-secondary)]">
              {searchQuery ? 'No matching conversations.' : 'No saved conversations yet.'}
            </p>
          ) : (
            filtered.map((conv) => {
              const isSelected = activeView === 'chat' && conv.id === activeConversationId;
              const isEditing = editingId === conv.id;

              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? 'bg-[var(--bg-panel)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)] border border-transparent'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(conv.id);
                      }}
                      className="flex flex-1 items-center gap-1"
                    >
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        aria-label={`Rename conversation ${conv.title}`}
                        autoFocus
                        className="w-full rounded border border-[#C90020] bg-[var(--bg-primary)] px-1.5 py-0.5 text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Save conversation name"
                        className="p-1 text-[#FF303D] hover:bg-[#292929] rounded"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          onCloseMobile();
                        }}
                        className="flex-1 truncate text-left py-1"
                      >
                        {conv.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(conv.id);
                          setEditValue(conv.title);
                        }}
                        aria-label={`Rename '${conv.title}'`}
                        className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded hover:bg-[#292929] hover:text-[var(--text-primary)] transition-opacity"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv.id)}
                        aria-label={`Delete '${conv.title}'`}
                        className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 p-1 rounded hover:bg-[#C90020]/20 hover:text-[#FF303D] transition-opacity"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer Attribution */}
      <div className="border-t border-[var(--border-subtle)] px-4 py-3 text-[11px] text-[var(--text-secondary)]">
        <p className="font-medium text-[var(--text-primary)]">OPENNET Ecosystem</p>
        <p>Created by Mohammad Saeed Wasim</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-full">
        {sidebarBody}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            aria-hidden="true"
          />
          <div className="relative z-10 w-[280px] max-w-[85vw] h-full">
            {sidebarBody}
          </div>
        </div>
      )}
    </>
  );
};
