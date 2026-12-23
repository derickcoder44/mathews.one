import * as fs from 'node:fs';
import * as path from 'node:path';

/** One folder under sites/: served, exactly as it is, at <name>.<zone>. */
export interface GuestSite {
  /** The folder's name and the first label of the address, e.g. `yourname`. */
  name: string;
  /** Absolute path of the folder to upload. */
  dir: string;
}

export const SITES_DIR = path.join(__dirname, '..', '..', 'sites');

// Names that are in use elsewhere in the zone, or that would be confusing to hand out.
// Names that are never handed out. Whether a name is already in use by something
// that is live is checked separately, against the web itself: tools/taken.sh.
const RESERVED = new Set(['derick', 'www', 'mail', 'api', 'admin']);
const MAX_FILES = 300;
const MAX_BYTES = 30 * 1024 * 1024;

/** The owner's site: a project that is built, deployed by its own stack. Not a guest. */
export const OWN_SITE = 'derick';

/**
 * The guest sites in the repository. Every folder in sites/ whose name does not
 * start with `_` or `.` is one. Throws, with a message written for the person
 * adding a site, if a folder cannot be published as it stands.
 */
export function listGuestSites(root = SITES_DIR): GuestSite[] {
  if (!fs.existsSync(root)) return [];
  const sites: GuestSite[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const name = entry.name;
    if (name.startsWith('_') || name.startsWith('.')) continue;
    if (name === OWN_SITE) continue;
    if (!entry.isDirectory()) {
      if (name === 'README.md') continue;
      throw new Error(`sites/${name}: only folders belong in sites/. Put your files in a folder named after your site.`);
    }
    const dir = path.join(root, name);
    if (!/^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(name)) {
      throw new Error(`sites/${name}: the folder name becomes the web address, so use only lowercase letters, digits and hyphens (at most 32 characters, not starting or ending with a hyphen).`);
    }
    if (RESERVED.has(name)) throw new Error(`sites/${name}: "${name}" is already taken. Please pick another name.`);
    if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`sites/${name}: needs an index.html, the page people see first.`);
    let files = 0;
    let bytes = 0;
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        const shown = path.relative(path.join(root, '..'), p);
        if (e.isSymbolicLink()) throw new Error(`${shown}: links to other files are not allowed. Add the file itself.`);
        if (e.isDirectory()) walk(p);
        else if (e.isFile()) {
          files++;
          bytes += fs.statSync(p).size;
        } else throw new Error(`${shown}: not an ordinary file.`);
      }
    };
    walk(dir);
    if (files > MAX_FILES) throw new Error(`sites/${name}: ${files} files, and the limit is ${MAX_FILES}.`);
    if (bytes > MAX_BYTES) throw new Error(`sites/${name}: ${(bytes / 1048576).toFixed(1)} MB, and the limit is ${MAX_BYTES / 1048576} MB. Smaller images usually fix this.`);
    sites.push({ name, dir });
  }
  return sites.sort((a, b) => a.name.localeCompare(b.name));
}
