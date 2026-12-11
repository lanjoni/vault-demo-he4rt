import {
  Folder,
  FolderLock,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { t } from "../i18n";
import { secretTypes } from "../secret-types";
import type { Entry } from "../vault/tree";

type Tree = { folders: Map<string, Tree>; leaves: Entry[] };
const node = (): Tree => ({ folders: new Map(), leaves: [] });

function buildTree(root: string, entries: Entry[]) {
  const tree = node();
  for (const entry of entries) {
    let branch = tree;
    const folders = entry.path
      .slice(root.length + 1)
      .split("/")
      .slice(0, -1);
    for (const folder of folders) {
      let next = branch.folders.get(folder);
      if (!next) {
        next = node();
        branch.folders.set(folder, next);
      }
      branch = next;
    }
    branch.leaves.push(entry);
  }
  return tree;
}

function Entries({
  tree,
  selected,
  onSelect,
}: {
  tree: Tree;
  selected?: string;
  onSelect: (entry: Entry) => void;
}) {
  return (
    <ul className="tree">
      {Array.from(tree.folders, ([folder, branch]) => (
        <li key={`folder:${folder}`}>
          <details open>
            <summary>
              <Folder className="closed-folder" size={16} />
              <FolderOpen className="open-folder" size={16} />
              {folder}
            </summary>
            <Entries tree={branch} selected={selected} onSelect={onSelect} />
          </details>
        </li>
      ))}
      {tree.leaves.map((entry) => {
        const Icon = secretTypes[entry.type].icon;
        return (
          <li key={entry.path}>
            <button
              type="button"
              className="tree-leaf"
              aria-current={entry.path === selected ? "true" : undefined}
              onClick={() => onSelect(entry)}
            >
              <Icon size={16} />
              <span>{entry.title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export type Group = { root: string; entries: Entry[]; error?: unknown };
const normalized = (text: string) =>
  text.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");

export function Sidebar({
  groups,
  selected,
  busy,
  onNew,
  onSelect,
  onRefresh,
}: {
  groups: Group[];
  selected?: string;
  busy: boolean;
  onNew: () => void;
  onSelect: (entry: Entry) => void;
  onRefresh: () => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(
    () =>
      groups.map((group) => {
        const needle = normalized(search.trim());
        const entries = group.entries.filter(({ name, title, type }) =>
          normalized(
            [name, title, type, secretTypes[type].label].join(" "),
          ).includes(needle),
        );
        return { ...group, entries };
      }),
    [groups, search],
  );
  const icons: Record<string, ReactNode> = { shared: <Users size={16} /> };

  return (
    <nav className="sidebar" aria-label={t.navigation}>
      <div className="split">
        <h2>{t.secrets}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t.refresh}
          onClick={onRefresh}
          disabled={busy}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      <button type="button" className="primary new-button" onClick={onNew}>
        <Plus size={18} />
        {t.newSecret}
      </button>
      <label className="search">
        <Search size={17} />
        <input
          aria-label={t.search}
          placeholder={t.searchHint}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
      </label>
      {busy && (
        <p className="muted" role="status">
          {t.loading}
        </p>
      )}
      {filtered.map(({ root, entries, error }) => (
        <section className="tree-group" key={root}>
          <h3>
            {icons[root] ?? <FolderLock size={16} />}
            {root === "shared" ? t.shared : t.personal}
          </h3>
          {root !== "shared" && error === t.readOnly ? (
            <p className="muted">{t.readOnly}</p>
          ) : entries.length > 0 ? (
            <Entries
              tree={buildTree(root, entries)}
              selected={selected}
              onSelect={onSelect}
            />
          ) : (
            !busy && <p className="muted">{t.emptyList}</p>
          )}
        </section>
      ))}
    </nav>
  );
}
