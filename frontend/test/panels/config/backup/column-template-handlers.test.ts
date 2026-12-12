import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// A data table renders each column's template itself, so lit calls an event
// listener in that template with the table element as `this`. A listener
// declared as a class method then loses the page it belongs to and fails
// silently. The Host this backup buttons in the backups list did exactly that:
// pressing them opened nothing. Every listener a column template binds must be
// an arrow function property, which keeps the page as `this`.

const dir = resolve(process.cwd(), "src/panels/config/backup");

const columnsBlock = (source: string): string | undefined => {
  const start = source.indexOf("_columns = memoizeOne(");
  if (start === -1) return undefined;
  const rest = source.slice(start);
  const end = rest.search(/\n {2}(private|protected|public|static) /);
  return end === -1 ? rest : rest.slice(0, end);
};

const pages = readdirSync(dir)
  .filter((name) => name.endsWith(".ts"))
  .map((name) => ({
    name,
    source: readFileSync(resolve(dir, name), "utf8"),
  }))
  .filter(({ source }) => columnsBlock(source) !== undefined);

describe("backup list column templates", () => {
  it("finds the backups list", () => {
    expect(pages.map(({ name }) => name)).toContain(
      "ha-config-backup-backups.ts"
    );
  });

  it.each(pages)(
    "$name binds only arrow function listeners in its columns",
    ({ source }) => {
      const block = columnsBlock(source)!;
      const handlers = [...block.matchAll(/@[\w-]+=\$\{this\.(_\w+)\}/g)].map(
        (match) => match[1]
      );
      const unbound = [...new Set(handlers)].filter(
        (name) =>
          !new RegExp(`\\n\\s+(private |protected |public )?${name} = `).test(
            source
          )
      );
      expect(unbound).toEqual([]);
    }
  );

  it("keeps the Host this backup buttons in the list bound to the page", () => {
    const source = readFileSync(
      resolve(dir, "ha-config-backup-backups.ts"),
      "utf8"
    );
    expect(columnsBlock(source)).toMatch(
      /@click=\$\{this\._hostBackupClicked\}/
    );
    expect(source).toMatch(/private _hostBackupClicked = \(ev: Event\) =>/);
  });
});
