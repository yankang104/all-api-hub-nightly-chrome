import { isRouterHostname } from './checkin-presets.js';

function collectBookmarkRoots(bookmarkRoots) {
  let collector = createBookmarkCollector();
  for (let rootNode of bookmarkRoots)
    for (let bookmarkNode of rootNode.children ?? []) {
      let folderName = (bookmarkNode.title ?? ``).trim() || `未命名`;
      if (bookmarkNode.url) collector.addLink([], bookmarkNode.title ?? ``, bookmarkNode.url);
      else {
        collector.rememberFolder([folderName]);
        for (let childNode of bookmarkNode.children ?? [])
          visitBookmarkNode(childNode, [folderName], collector);
      }
    }
  if (collector.links.length === 0) throw Error(`浏览器书签里还没有任何网址书签`);
  return { source: `browser`, folders: collector.folders(), links: collector.links };
}

function visitBookmarkNode(bookmarkNode, folderPath, collector) {
  let bookmarkName = (bookmarkNode.name ?? bookmarkNode.title ?? ``).trim();
  if (bookmarkNode.url) {
    collector.addLink(folderPath, bookmarkName, bookmarkNode.url);
    return;
  }
  let childFolderPath = bookmarkName ? [...folderPath, bookmarkName] : folderPath;
  collector.rememberFolder(childFolderPath);
  for (let childNode of bookmarkNode.children ?? [])
    visitBookmarkNode(childNode, childFolderPath, collector);
}

function parseBookmarkHtml(bookmarkHtml) {
  let collector = createBookmarkCollector(),
    folderPath = [],
    pendingFolderName = null,
    hasLinks = false;
  for (let tagMatch of bookmarkHtml.matchAll(
    /<(\/?DL)\b[^>]*>|<H3\b[^>]*>([\s\S]*?)<\/H3>|<A\b([^>]*)>([\s\S]*?)<\/A>/gi,
  )) {
    let listTag = tagMatch[1]?.toUpperCase();
    if (listTag === `DL`) {
      pendingFolderName &&=
        (folderPath.push(pendingFolderName), collector.rememberFolder(folderPath), null);
      continue;
    }
    if (listTag === `/DL`) {
      (folderPath.length > 0 && folderPath.pop(), (pendingFolderName = null));
      continue;
    }
    if (tagMatch[2] != null) {
      pendingFolderName = readHtmlText(tagMatch[2]);
      continue;
    }
    let linkAttributes = tagMatch[3],
      linkHtml = tagMatch[4],
      linkUrl = linkAttributes ? readHtmlAttribute(linkAttributes, `href`) : ``;
    linkUrl &&
      (collector.addLink(folderPath, readHtmlText(linkHtml ?? ``), decodeHtmlEntities(linkUrl)),
      (hasLinks = true));
  }
  if (!hasLinks) throw Error(`没有找到 Google/Chrome 书签链接`);
  return { source: `chrome-html`, folders: collector.folders(), links: collector.links };
}

function createBookmarkCollector() {
  let foldersByPath = new Map(),
    links = [];
  function addFolder(folderPath) {
    if (folderPath.length === 0) return;
    let folderId = folderPath.join(` / `);
    foldersByPath.has(folderId) ||
      foldersByPath.set(folderId, {
        id: folderId,
        name: folderPath[folderPath.length - 1] ?? folderId,
        path: folderId,
        depth: folderPath.length,
        count: 0,
      });
  }
  function addBookmark(folderPath, bookmarkName, bookmarkUrl) {
    let normalizedUrl = normalizeBookmarkUrl(bookmarkUrl);
    if (!normalizedUrl) return;
    for (let folderDepth = 1; folderDepth <= folderPath.length; folderDepth += 1) {
      let parentFolderPath = folderPath.slice(0, folderDepth);
      addFolder(parentFolderPath);
      let folder = foldersByPath.get(parentFolderPath.join(` / `));
      folder && (folder.count += 1);
    }
    let folderId = folderPath.join(` / `);
    links.push({
      id: `bookmark-${links.length + 1}`,
      name: bookmarkName.trim() || normalizedUrl,
      url: normalizedUrl,
      folderId: folderId || `__all_bookmarks__`,
      folderPath: folderId,
      depth: folderPath.length,
    });
  }
  return {
    rememberFolder: addFolder,
    addLink: addBookmark,
    get links() {
      return links;
    },
    folders() {
      return Array.from(foldersByPath.values());
    },
  };
}

function readHtmlAttribute(attributes, attributeName) {
  let attributeMatch = attributes.match(
    RegExp(`\\s${attributeName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, `i`),
  );
  return decodeHtmlEntities(
    attributeMatch?.[1] || attributeMatch?.[2] || attributeMatch?.[3] || ``,
  );
}

function readHtmlText(html) {
  return decodeHtmlEntities(
    html
      .replace(/<[^>]+>/g, ` `)
      .replace(/\s+/g, ` `)
      .trim(),
  );
}

function decodeHtmlEntities(text) {
  let namedEntities = {
    amp: `&`,
    lt: `<`,
    gt: `>`,
    quot: `"`,
    apos: `'`,
    '#39': `'`,
    nbsp: ` `,
  };
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entityMatch, entityName) => {
    let normalizedEntityName = entityName.toLowerCase();
    return normalizedEntityName.startsWith(`#x`)
      ? String.fromCodePoint(Number.parseInt(normalizedEntityName.slice(2), 16))
      : normalizedEntityName.startsWith(`#`)
        ? String.fromCodePoint(Number.parseInt(normalizedEntityName.slice(1), 10))
        : (namedEntities[normalizedEntityName] ?? entityMatch);
  });
}

function normalizeBookmarkUrl(bookmarkUrl) {
  try {
    let url = new URL(bookmarkUrl);
    if (url.protocol !== `http:` && url.protocol !== `https:`) return ``;
    if (!isRouterHostname(url.hostname)) url.hash = ``;
    return url.toString();
  } catch {
    return ``;
  }
}

function readSiteAddress(siteUrl) {
  try {
    let url = new URL(siteUrl);
    if (url.protocol !== `http:` && url.protocol !== `https:`) return null;
    let port = url.port || (url.protocol === `https:` ? `443` : `80`);
    return `${url.hostname.toLowerCase()}:${port}`;
  } catch {
    return null;
  }
}

function matchBookmarkSite(loginUrl, sites) {
  let siteAddress = readSiteAddress(loginUrl);
  if (siteAddress === null) return { kind: `none` };
  let matchingSites = sites.filter((site) => readSiteAddress(site.loginUrl) === siteAddress);
  return matchingSites.length === 1
    ? matchingSites[0].loginUrl === loginUrl
      ? { kind: `exact`, site: matchingSites[0] }
      : { kind: `normalized`, site: matchingSites[0] }
    : matchingSites.length > 1
      ? {
          kind: `ambiguous`,
          matchKind: matchingSites.every((site) => site.loginUrl === loginUrl)
            ? `exact`
            : `normalized`,
          sites: matchingSites,
        }
      : { kind: `none` };
}

function prepareBookmarkImport(siteInputs, sites, options = {}) {
  let importPlan = {
      additions: [],
      updates: [],
      ambiguous: 0,
      duplicates: 0,
      invalid: 0,
      alreadyExists: 0,
    },
    seenAddresses = new Set(),
    updatesBySiteId = new Map();
  for (let siteInput of siteInputs) {
    let siteAddress = readSiteAddress(siteInput.loginUrl);
    if (!siteAddress) {
      importPlan.invalid += 1;
      continue;
    }
    if (seenAddresses.has(siteAddress)) {
      importPlan.duplicates += 1;
      continue;
    }
    seenAddresses.add(siteAddress);
    let siteMatch = matchBookmarkSite(siteInput.loginUrl, sites);
    siteMatch.kind === `ambiguous`
      ? (importPlan.ambiguous += 1)
      : siteMatch.kind === `none`
        ? importPlan.additions.push(siteInput)
        : options.overwriteExisting
          ? updatesBySiteId.set(siteMatch.site.id, {
              name: siteInput.name,
              loginUrl: siteInput.loginUrl,
            })
          : (importPlan.alreadyExists += 1);
  }
  return (
    (importPlan.updates = [...updatesBySiteId].map(([siteId, patch]) => ({
      siteId,
      patch,
    }))),
    importPlan
  );
}

export function registerBookmarkImport(scope) {
  function parseBookmarkText(bookmarkText) {
    let trimmedText = bookmarkText.trim();
    if (!trimmedText) throw Error(`书签文件是空的`);
    return trimmedText.startsWith(`{`)
      ? parseChromeBookmarkJson(trimmedText)
      : parseBookmarkHtml(bookmarkText);
  }

  function parseChromeBookmarkJson(bookmarkJson) {
    let bookmarkTree;
    try {
      bookmarkTree = JSON.parse(bookmarkJson);
    } catch {
      throw Error(`无法解析 Chrome Bookmarks JSON`);
    }
    if (!bookmarkTree.roots) throw Error(`没有找到 Chrome 书签根节点`);
    let collector = createBookmarkCollector(),
      rootEntries = Object.entries(bookmarkTree.roots);
    for (let [rootId, rootNode] of rootEntries) {
      let folderPath = [scope.po[rootId] || rootNode.name?.trim() || rootId];
      collector.rememberFolder(folderPath);
      for (let bookmarkNode of rootNode.children ?? [])
        visitBookmarkNode(bookmarkNode, folderPath, collector);
    }
    return { source: `chrome-json`, folders: collector.folders(), links: collector.links };
  }

  function bookmarkToSiteInput(bookmark) {
    let loginUrl = (0, scope.Zn)(bookmark.url);
    if (!loginUrl) return null;
    let defaultSite = (0, scope.Sn)(),
      siteTemplate = (0, scope.vn)(loginUrl) ?? (0, scope.vn)(bookmark.name);
    return siteTemplate
      ? {
          ...defaultSite,
          ...siteTemplate.preset,
          name: bookmark.name.trim() || (0, scope.Lt)(loginUrl),
          loginUrl: (0, scope._n)(loginUrl, siteTemplate),
        }
      : {
          ...defaultSite,
          name: bookmark.name.trim() || (0, scope.Lt)(loginUrl),
          loginUrl,
        };
  }

  function BookmarkImportPanel({ sites, disabled, onImport }) {
    let fileInputRef = (0, scope.G.useRef)(null),
      [bookmarkData, setBookmarkData] = (0, scope.G.useState)(null),
      [loading, setLoading] = (0, scope.G.useState)(true),
      [errorMessage, setErrorMessage] = (0, scope.G.useState)(``),
      [currentFolderPath, setCurrentFolderPath] = (0, scope.G.useState)(``),
      [searchText, setSearchText] = (0, scope.G.useState)(``),
      [selectedBookmarkIds, setSelectedBookmarkIds] = (0, scope.G.useState)(new Set()),
      [duplicateMode, setDuplicateMode] = (0, scope.G.useState)(`skip`),
      [folderDirection, setFolderDirection] = (0, scope.G.useState)(1),
      [importing, setImporting] = (0, scope.G.useState)(false);
    function loadBookmarkData(nextBookmarkData) {
      (setBookmarkData(nextBookmarkData),
        setCurrentFolderPath(``),
        setSearchText(``),
        setSelectedBookmarkIds(new Set()),
        setFolderDirection(1),
        setErrorMessage(``));
    }
    async function readBrowserBookmarks() {
      (setLoading(true), setErrorMessage(``));
      try {
        if (typeof chrome > `u` || !chrome.bookmarks?.getTree)
          throw Error(`当前环境读不到浏览器书签，请改用书签文件导入`);
        loadBookmarkData({
          ...collectBookmarkRoots(await chrome.bookmarks.getTree()),
          label: `浏览器书签`,
        });
      } catch (error) {
        (setBookmarkData(null),
          setErrorMessage(error instanceof Error ? error.message : `读取浏览器书签失败`));
      } finally {
        setLoading(false);
      }
    }
    (0, scope.G.useEffect)(() => {
      readBrowserBookmarks();
    }, []);
    async function readBookmarkFile(bookmarkFile) {
      if (bookmarkFile) {
        setLoading(true);
        try {
          loadBookmarkData({
            ...parseBookmarkText(await bookmarkFile.text()),
            label: bookmarkFile.name,
          });
        } catch (error) {
          (setBookmarkData(null),
            setErrorMessage(error instanceof Error ? error.message : `无法读取书签文件`));
        } finally {
          setLoading(false);
        }
      }
    }
    let folderSegments = currentFolderPath ? currentFolderPath.split(` / `) : [],
      folderDepth = folderSegments.length,
      searchActive = searchText.trim().length > 0,
      visibleFolders = (0, scope.G.useMemo)(
        () =>
          bookmarkData
            ? bookmarkData.folders.filter(
                (folder) =>
                  folder.depth === folderDepth + 1 &&
                  (!currentFolderPath || folder.path.startsWith(`${currentFolderPath} / `)),
              )
            : [],
        [bookmarkData, folderDepth, currentFolderPath],
      ),
      visibleLinks = (0, scope.G.useMemo)(() => {
        if (!bookmarkData) return [];
        let normalizedSearchText = searchText.trim().toLowerCase();
        return normalizedSearchText
          ? bookmarkData.links.filter(
              (bookmark) =>
                bookmark.name.toLowerCase().includes(normalizedSearchText) ||
                bookmark.url.toLowerCase().includes(normalizedSearchText) ||
                bookmark.folderPath.toLowerCase().includes(normalizedSearchText),
            )
          : bookmarkData.links.filter((bookmark) => bookmark.folderPath === currentFolderPath);
      }, [bookmarkData, searchText, currentFolderPath]),
      validLinks = (0, scope.G.useMemo)(
        () => bookmarkData?.links.filter((bookmark) => (0, scope.Qn)(bookmark.url)) ?? [],
        [bookmarkData],
      ),
      siteMatchesByBookmarkId = (0, scope.G.useMemo)(
        () =>
          new Map(
            validLinks.map((bookmark) => [bookmark.id, matchBookmarkSite(bookmark.url, sites)]),
          ),
        [validLinks, sites],
      ),
      selectableLinks = (0, scope.G.useMemo)(
        () =>
          validLinks.filter((bookmark) => {
            let siteMatch = siteMatchesByBookmarkId.get(bookmark.id);
            return !siteMatch || siteMatch.kind === `ambiguous`
              ? false
              : duplicateMode === `overwrite` || siteMatch.kind === `none`;
          }),
        [validLinks, siteMatchesByBookmarkId, duplicateMode],
      ),
      selectableBookmarkIds = (0, scope.G.useMemo)(
        () => new Set(selectableLinks.map((bookmark) => bookmark.id)),
        [selectableLinks],
      ),
      visibleSelectableLinks = (0, scope.G.useMemo)(
        () => visibleLinks.filter((bookmark) => selectableBookmarkIds.has(bookmark.id)),
        [visibleLinks, selectableBookmarkIds],
      ),
      selectedLinks = (0, scope.G.useMemo)(
        () => selectableLinks.filter((bookmark) => selectedBookmarkIds.has(bookmark.id)),
        [selectableLinks, selectedBookmarkIds],
      ),
      visibleSelectedCount = visibleSelectableLinks.filter((bookmark) =>
        selectedBookmarkIds.has(bookmark.id),
      ).length,
      allVisibleSelected =
        visibleSelectableLinks.length > 0 && visibleSelectedCount === visibleSelectableLinks.length,
      allSelectableSelected =
        selectableLinks.length > 0 && selectedLinks.length === selectableLinks.length,
      invalidLinkCount = (bookmarkData?.links.length ?? 0) - validLinks.length,
      existingSiteCount = validLinks.filter((bookmark) => {
        let siteMatch = siteMatchesByBookmarkId.get(bookmark.id);
        return siteMatch && siteMatch.kind !== `none` && siteMatch.kind !== `ambiguous`;
      }).length,
      ambiguousLinkCount = validLinks.filter(
        (bookmark) => siteMatchesByBookmarkId.get(bookmark.id)?.kind === `ambiguous`,
      ).length;
    function navigateFolder(folderPath, direction) {
      (setFolderDirection(direction), setCurrentFolderPath(folderPath), setSearchText(``));
    }
    function toggleBookmark(bookmarkId) {
      selectableBookmarkIds.has(bookmarkId) &&
        setSelectedBookmarkIds((previousSelection) => {
          let nextSelection = new Set(previousSelection);
          return (
            nextSelection.has(bookmarkId)
              ? nextSelection.delete(bookmarkId)
              : nextSelection.add(bookmarkId),
            nextSelection
          );
        });
    }
    function toggleVisibleBookmarks() {
      setSelectedBookmarkIds((previousSelection) => {
        let nextSelection = new Set(previousSelection);
        for (let bookmark of visibleSelectableLinks)
          allVisibleSelected ? nextSelection.delete(bookmark.id) : nextSelection.add(bookmark.id);
        return nextSelection;
      });
    }
    function toggleAllBookmarks() {
      setSelectedBookmarkIds((previousSelection) =>
        selectableLinks.length > 0 &&
        selectableLinks.every((bookmark) => previousSelection.has(bookmark.id))
          ? new Set()
          : new Set(selectableLinks.map((bookmark) => bookmark.id)),
      );
    }
    async function importSelectedBookmarks() {
      if (!(selectedLinks.length === 0 || importing || disabled)) {
        (setImporting(true), setErrorMessage(``));
        try {
          let siteInputs = [];
          for (let bookmark of selectedLinks) {
            let siteInput = bookmarkToSiteInput(bookmark);
            siteInput && siteInputs.push(siteInput);
          }
          if (siteInputs.length === 0)
            throw Error(`所选书签没有可导入的 HTTPS 或本机 localhost HTTP 地址`);
          await onImport(siteInputs, { overwriteExisting: duplicateMode === `overwrite` });
        } catch (error) {
          setErrorMessage(error instanceof Error ? error.message : `书签导入失败`);
        } finally {
          setImporting(false);
        }
      }
    }
    let listKey = searchActive ? `q:${searchText.trim()}` : currentFolderPath || `__root__`;
    return (0, scope.W.jsxs)(`section`, {
      className: `overflow-hidden rounded-xl bg-ink-50 ring-1 ring-black/5 dark:bg-ink-900/60 dark:ring-white/10`,
      children: [
        (0, scope.W.jsxs)(`div`, {
          className: `flex items-center justify-between gap-2 px-3 pt-3`,
          children: [
            (0, scope.W.jsxs)(`div`, {
              className: `flex min-w-0 items-center gap-2`,
              children: [
                (0, scope.W.jsx)(scope.w.span, {
                  initial: { rotate: -12, scale: 0.8 },
                  animate: { rotate: 0, scale: 1 },
                  transition: { type: `spring`, stiffness: 300, damping: 18 },
                  className: `flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400`,
                  children: (0, scope.W.jsx)(scope.we, { className: `size-4` }),
                }),
                (0, scope.W.jsxs)(`div`, {
                  className: `min-w-0`,
                  children: [
                    (0, scope.W.jsx)(`h4`, {
                      className: `text-xs font-semibold text-ink-900 dark:text-ink-50`,
                      children: `从书签导入`,
                    }),
                    (0, scope.W.jsx)(`p`, {
                      className: `truncate text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                      children: bookmarkData
                        ? `${bookmarkData.label} · ${bookmarkData.links.length} 个链接`
                        : `与 Chrome 书签管理器结构一致`,
                    }),
                  ],
                }),
              ],
            }),
            (0, scope.W.jsxs)(`div`, {
              className: `flex shrink-0 items-center gap-1`,
              children: [
                (0, scope.W.jsx)(`input`, {
                  ref: fileInputRef,
                  type: `file`,
                  accept: `.html,.htm,.json`,
                  className: `hidden`,
                  onChange: (event) => {
                    (readBookmarkFile(event.target.files?.[0]), (event.target.value = ``));
                  },
                }),
                (0, scope.W.jsx)(scope.w.button, {
                  whileTap: { scale: 0.9, rotate: -30 },
                  type: `button`,
                  title: `重新读取浏览器书签`,
                  disabled: disabled || importing || loading,
                  onClick: () => void readBrowserBookmarks(),
                  className: `rounded-lg p-2 text-ink-800/55 hover:bg-black/5 disabled:opacity-40 dark:text-ink-100/55 dark:hover:bg-white/10`,
                  children: (0, scope.W.jsx)(scope.dt, {
                    className: (0, scope.R)(`size-4`, loading && `animate-spin`),
                  }),
                }),
                (0, scope.W.jsx)(scope.w.button, {
                  whileTap: { scale: 0.9 },
                  type: `button`,
                  title: `从导出的书签文件导入（HTML / JSON）`,
                  disabled: disabled || importing,
                  onClick: () => fileInputRef.current?.click(),
                  className: `rounded-lg p-2 text-ink-800/55 hover:bg-black/5 disabled:opacity-40 dark:text-ink-100/55 dark:hover:bg-white/10`,
                  children: (0, scope.W.jsx)(scope.B, { className: `size-4` }),
                }),
              ],
            }),
          ],
        }),
        (0, scope.W.jsxs)(`div`, {
          className: `space-y-2.5 p-3`,
          children: [
            errorMessage &&
              (0, scope.W.jsxs)(scope.w.div, {
                initial: { opacity: 0, y: -6 },
                animate: { opacity: 1, y: 0 },
                className: `flex items-center justify-between gap-2 rounded-lg bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-700 dark:text-rose-300`,
                children: [
                  (0, scope.W.jsx)(`span`, { children: errorMessage }),
                  (0, scope.W.jsx)(`button`, {
                    type: `button`,
                    onClick: () => void readBrowserBookmarks(),
                    className: `shrink-0 font-medium hover:underline`,
                    children: `重试`,
                  }),
                ],
              }),
            loading &&
              !bookmarkData &&
              (0, scope.W.jsxs)(`div`, {
                className: `flex items-center justify-center gap-2 py-10 text-xs text-ink-800/45 dark:text-ink-100/35`,
                children: [
                  (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` }),
                  `正在读取浏览器书签...`,
                ],
              }),
            bookmarkData &&
              (0, scope.W.jsxs)(scope.W.Fragment, {
                children: [
                  invalidLinkCount > 0 &&
                    (0, scope.W.jsxs)(`p`, {
                      className: `rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300`,
                      children: [
                        invalidLinkCount,
                        ` 个地址不符合导入安全规则，已从选择中排除（HTTPS 和本机 localhost HTTP 可导入）。`,
                      ],
                    }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-black/5 dark:bg-ink-950/40 dark:ring-white/10`,
                    children: [
                      (0, scope.W.jsxs)(`div`, {
                        className: `flex items-center gap-2 text-[11px]`,
                        children: [
                          (0, scope.W.jsx)(`span`, {
                            className: `font-medium text-ink-800/65 dark:text-ink-100/55`,
                            children: `重复站点`,
                          }),
                          (0, scope.W.jsx)(`button`, {
                            type: `button`,
                            'aria-pressed': duplicateMode === `skip`,
                            onClick: () => setDuplicateMode(`skip`),
                            className: (0, scope.R)(
                              `rounded-md px-2 py-1 transition-colors`,
                              duplicateMode === `skip`
                                ? `bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300`
                                : `text-ink-800/50 hover:bg-ink-50 dark:text-ink-100/40 dark:hover:bg-white/5`,
                            ),
                            children: `跳过已有`,
                          }),
                          (0, scope.W.jsx)(`button`, {
                            type: `button`,
                            'aria-pressed': duplicateMode === `overwrite`,
                            onClick: () => setDuplicateMode(`overwrite`),
                            className: (0, scope.R)(
                              `rounded-md px-2 py-1 transition-colors`,
                              duplicateMode === `overwrite`
                                ? `bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300`
                                : `text-ink-800/50 hover:bg-ink-50 dark:text-ink-100/40 dark:hover:bg-white/5`,
                            ),
                            children: `更新已有站点`,
                          }),
                        ],
                      }),
                      (0, scope.W.jsxs)(`span`, {
                        className: `text-[10px] text-ink-800/40 dark:text-ink-100/30`,
                        children: [
                          `更新只替换名称和登录地址，保留原配置 · 已匹配 `,
                          existingSiteCount,
                          ` · 歧义 `,
                          ambiguousLinkCount,
                        ],
                      }),
                    ],
                  }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `relative`,
                    children: [
                      (0, scope.W.jsx)(scope.l, {
                        className: `pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-800/30 dark:text-ink-100/25`,
                      }),
                      (0, scope.W.jsx)(`input`, {
                        className: `h-9 w-full rounded-lg bg-white pl-8 pr-2.5 text-xs text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/45 dark:bg-ink-950/40 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                        value: searchText,
                        onChange: (event) => setSearchText(event.target.value),
                        placeholder: `搜索全部书签：站点名 / 域名 / 文件夹`,
                      }),
                    ],
                  }),
                  !searchActive &&
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex items-center gap-1 overflow-x-auto whitespace-nowrap text-[11px]`,
                      children: [
                        (0, scope.W.jsxs)(`button`, {
                          type: `button`,
                          onClick: () => navigateFolder(``, -1),
                          className: (0, scope.R)(
                            `flex items-center gap-1 rounded-md px-1.5 py-1 font-medium transition-colors`,
                            folderSegments.length === 0
                              ? `text-ink-900 dark:text-ink-50`
                              : `text-brand-600 hover:bg-brand-500/10 dark:text-brand-400`,
                          ),
                          children: [
                            (0, scope.W.jsx)(scope.Ve, { className: `size-3` }),
                            `全部书签`,
                          ],
                        }),
                        folderSegments.map((folderName, segmentIndex) =>
                          (0, scope.W.jsxs)(
                            scope.G.Fragment,
                            {
                              children: [
                                (0, scope.W.jsx)(scope.ke, {
                                  className: `size-3 shrink-0 text-ink-800/25 dark:text-ink-100/20`,
                                }),
                                segmentIndex === folderSegments.length - 1
                                  ? (0, scope.W.jsx)(`span`, {
                                      className: `px-1.5 py-1 font-medium text-ink-900 dark:text-ink-50`,
                                      children: folderName,
                                    })
                                  : (0, scope.W.jsx)(`button`, {
                                      type: `button`,
                                      onClick: () =>
                                        navigateFolder(
                                          folderSegments.slice(0, segmentIndex + 1).join(` / `),
                                          -1,
                                        ),
                                      className: `rounded-md px-1.5 py-1 font-medium text-brand-600 transition-colors hover:bg-brand-500/10 dark:text-brand-400`,
                                      children: folderName,
                                    }),
                              ],
                            },
                            segmentIndex,
                          ),
                        ),
                      ],
                    }),
                  (0, scope.W.jsx)(`div`, {
                    className: `overflow-hidden rounded-lg bg-white ring-1 ring-black/5 dark:bg-ink-950/40 dark:ring-white/10`,
                    children: (0, scope.W.jsx)(scope.O, {
                      mode: `wait`,
                      initial: false,
                      children: (0, scope.W.jsxs)(
                        scope.w.div,
                        {
                          initial: { opacity: 0, x: 26 * folderDirection },
                          animate: { opacity: 1, x: 0 },
                          exit: { opacity: 0, x: -26 * folderDirection },
                          transition: { duration: 0.16, ease: `easeOut` },
                          className: `max-h-56 overflow-y-auto`,
                          children: [
                            !searchActive &&
                              visibleFolders.map((folder, folderIndex) =>
                                (0, scope.W.jsxs)(
                                  scope.w.button,
                                  {
                                    type: `button`,
                                    initial: { opacity: 0, y: 6 },
                                    animate: { opacity: 1, y: 0 },
                                    transition: { delay: Math.min(folderIndex * 0.03, 0.24) },
                                    onClick: () => navigateFolder(folder.path, 1),
                                    className: `flex w-full items-center gap-2.5 border-b border-black/5 px-3 py-2 text-left transition-colors hover:bg-ink-50 dark:border-white/5 dark:hover:bg-white/[0.04]`,
                                    children: [
                                      (0, scope.W.jsx)(`span`, {
                                        className: `flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400`,
                                        children: (0, scope.W.jsx)(scope.Le, {
                                          className: `size-3.5`,
                                        }),
                                      }),
                                      (0, scope.W.jsx)(`span`, {
                                        className: `min-w-0 flex-1 truncate text-xs font-medium text-ink-900 dark:text-ink-50`,
                                        children: folder.name,
                                      }),
                                      (0, scope.W.jsxs)(`span`, {
                                        className: `shrink-0 text-[10px] text-ink-800/35 dark:text-ink-100/25`,
                                        children: [folder.count, ` 个链接`],
                                      }),
                                      (0, scope.W.jsx)(scope.ke, {
                                        className: `size-3.5 shrink-0 text-ink-800/25 dark:text-ink-100/20`,
                                      }),
                                    ],
                                  },
                                  folder.id,
                                ),
                              ),
                            visibleLinks.map((bookmark, bookmarkIndex) => {
                              let siteMatch = siteMatchesByBookmarkId.get(bookmark.id),
                                isValidUrl = (0, scope.Qn)(bookmark.url),
                                isAmbiguous = siteMatch?.kind === `ambiguous`,
                                siteExists =
                                  !!siteMatch && siteMatch.kind !== `none` && !isAmbiguous,
                                selectable =
                                  isValidUrl &&
                                  !isAmbiguous &&
                                  (duplicateMode === `overwrite` || !siteExists),
                                detail = isValidUrl
                                  ? isAmbiguous
                                    ? `匹配到 ${siteMatch.sites.length} 个相同地址的站点，请先整理重复项`
                                    : siteExists
                                      ? duplicateMode === `overwrite`
                                        ? `将更新「${siteMatch.site.name}」的名称和登录地址`
                                        : `站点已存在；选择“更新已有站点”可覆盖名称和登录地址`
                                      : `将新建站点`
                                  : `请使用 HTTPS（本机 localhost 可使用 HTTP）`;
                              return (0, scope.W.jsx)(
                                scope.w.div,
                                {
                                  initial: { opacity: 0, y: 6 },
                                  animate: { opacity: 1, y: 0 },
                                  transition: {
                                    delay: Math.min(
                                      (visibleFolders.length + bookmarkIndex) * 0.03,
                                      0.3,
                                    ),
                                  },
                                  children: (0, scope.W.jsx)(scope.ko, {
                                    link: bookmark,
                                    checked: selectedBookmarkIds.has(bookmark.id),
                                    selectable,
                                    detail,
                                    onToggle: () => toggleBookmark(bookmark.id),
                                  }),
                                },
                                bookmark.id,
                              );
                            }),
                            !searchActive &&
                              visibleFolders.length === 0 &&
                              visibleLinks.length === 0 &&
                              (0, scope.W.jsx)(`div`, {
                                className: `px-3 py-8 text-center text-xs text-ink-800/40 dark:text-ink-100/30`,
                                children: `这个文件夹是空的`,
                              }),
                            searchActive &&
                              visibleLinks.length === 0 &&
                              (0, scope.W.jsx)(`div`, {
                                className: `px-3 py-8 text-center text-xs text-ink-800/40 dark:text-ink-100/30`,
                                children: `没有匹配的书签`,
                              }),
                          ],
                        },
                        listKey,
                      ),
                    }),
                  }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5`,
                    children: [
                      (0, scope.W.jsxs)(`div`, {
                        className: `flex flex-wrap items-center gap-x-3 gap-y-1`,
                        children: [
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: toggleAllBookmarks,
                            disabled: !selectableLinks.length || importing || disabled,
                            className: `inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400`,
                            children: [
                              allSelectableSelected
                                ? (0, scope.W.jsx)(scope.o, { className: `size-3.5` })
                                : (0, scope.W.jsx)(scope.ve, { className: `size-3.5` }),
                              allSelectableSelected ? `取消全选` : `全选全部书签`,
                            ],
                          }),
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: toggleVisibleBookmarks,
                            disabled: visibleSelectableLinks.length === 0 || importing || disabled,
                            className: `inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-600 hover:underline disabled:opacity-40 dark:text-brand-400`,
                            children: [
                              allVisibleSelected
                                ? (0, scope.W.jsx)(scope.o, { className: `size-3.5` })
                                : (0, scope.W.jsx)(scope.ve, { className: `size-3.5` }),
                              allVisibleSelected ? `取消当前列表` : `选择当前列表`,
                            ],
                          }),
                        ],
                      }),
                      (0, scope.W.jsxs)(`span`, {
                        className: `text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                        children: [
                          `已选 `,
                          selectedLinks.length,
                          ` / 可选择 `,
                          selectableLinks.length,
                          ` · 共 `,
                          bookmarkData.links.length,
                        ],
                      }),
                    ],
                  }),
                  (0, scope.W.jsxs)(scope.w.button, {
                    whileTap: { scale: 0.98 },
                    type: `button`,
                    disabled: selectedLinks.length === 0 || importing || disabled,
                    onClick: importSelectedBookmarks,
                    className: `inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-brand-500/20 transition-colors hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`,
                    children: [
                      (0, scope.W.jsx)(scope.B, { className: `size-4` }),
                      importing ? `导入中...` : `导入选中站点 (${selectedLinks.length})`,
                    ],
                  }),
                ],
              }),
          ],
        }),
      ],
    });
  }

  Object.assign(scope, {
    mo: parseBookmarkText,
    ho: parseChromeBookmarkJson,
    go: collectBookmarkRoots,
    _o: visitBookmarkNode,
    vo: parseBookmarkHtml,
    yo: createBookmarkCollector,
    bo: readHtmlAttribute,
    xo: readHtmlText,
    So: decodeHtmlEntities,
    Co: normalizeBookmarkUrl,
    wo: readSiteAddress,
    To: matchBookmarkSite,
    Eo: bookmarkToSiteInput,
    Do: prepareBookmarkImport,
    Oo: BookmarkImportPanel,
  });
}
