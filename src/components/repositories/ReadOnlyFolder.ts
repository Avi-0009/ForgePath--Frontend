type SelectedFile = {
  kind: "file";
  name: string;
  getFile: () => Promise<File>;
};

export type ReadOnlyFolder = {
  kind: "directory";
  name: string;
  readOnly: true;
  values: () => AsyncIterable<FolderEntry>;
};

export type LocalFolder = FileSystemDirectoryHandle | ReadOnlyFolder;
export type FolderEntry = LocalFolder | FileSystemFileHandle | SelectedFile;

export const folderEntries = (folder: LocalFolder) =>
  "readOnly" in folder ? folder.values() :
    (folder as FileSystemDirectoryHandle & { values: () => AsyncIterable<FolderEntry> }).values();

export const supportsDirectoryInput = () =>
  typeof document !== "undefined" && window.isSecureContext &&
  "webkitdirectory" in document.createElement("input");

export const getNativeDirectoryPicker = () => {
  const picker = (window as Window & {
    showDirectoryPicker?: (options: { id: string; mode: "read" }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  return window.isSecureContext && typeof picker === "function" ? picker : undefined;
};

type DirectoryNode = { folder: ReadOnlyFolder; entries: Map<string, DirectoryNode | SelectedFile> };
const directory = (name: string): DirectoryNode => {
  const entries: DirectoryNode["entries"] = new Map();
  return {
    entries,
    folder: {
      kind: "directory", name, readOnly: true,
      values: async function* () {
        for (const child of entries.values()) yield "folder" in child ? child.folder : child;
      },
    },
  };
};

const unsafeSegment = (part: string) =>
  !part || part === "." || part === ".." || /[\\:]/.test(part) ||
  [...part].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);

export const readOnlyFolderFromFiles = (files: ArrayLike<File>): ReadOnlyFolder => {
  const maxEntries = 50_000;
  if (!files.length || files.length > maxEntries) {
    throw new Error("Select a folder with between 1 and 50,000 entries. Exclude generated dependencies if needed.");
  }
  let root: DirectoryNode | undefined;
  let entryCount = 0;
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const relativePath = file.webkitRelativePath;
    const parts = relativePath.length <= 4096 ? relativePath.split("/") : [];
    if (parts.length < 2 || parts.length > 64 ||
        parts.at(-1) !== file.name ||
        parts.some(unsafeSegment)) {
      throw new Error("The browser returned an invalid folder path. Select the project root again.");
    }
    const [rootName, ...path] = parts;
    root ??= directory(rootName);
    if (root.folder.name !== rootName) throw new Error("Select one project folder at a time.");

    let parent = root;
    for (const part of path.slice(0, -1)) {
      const current = parent.entries.get(part);
      if (current && !("folder" in current)) throw new Error("The selected folder contains conflicting paths.");
      const next = current ?? directory(part);
      if (!current) {
        parent.entries.set(part, next);
        entryCount += 1;
      }
      parent = next;
    }
    if (parent.entries.has(file.name)) throw new Error("The selected folder contains duplicate or conflicting paths.");
    parent.entries.set(file.name, { kind: "file", name: file.name, getFile: async () => file });
    entryCount += 1;
    if (entryCount > maxEntries) throw new Error("The selected folder exceeds the 50,000-entry browser import limit.");
  }
  if (!root) throw new Error("Select a project folder.");
  return root.folder;
};
